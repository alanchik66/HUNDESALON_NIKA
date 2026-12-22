import { ok } from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { CLOUD_WIND_TILE_DEGREES, cloudWindTileKey } from '../../functions/_lib/weather-cloud-wind.js';

const GRID = { latMin: 47, lonMin: 5.5, step: 0.25, width: 41, height: 35 };
const POINTS = GRID.width * GRID.height;
const PRESSURES = [925, 850, 700, 500, 450, 400, 350, 300, 250, 200, 150];
const HOUR_MS = 3600000;
const FIELDS = new Map([
  ['3:5', 'geopotentialHeight'],
  ['2:2', 'u'],
  ['2:3', 'v'],
  ['6:1', 'cloudCover'],
]);
// Minimum, maximum and rounding factor for the existing JSON format.
const RANGES = {
  surfaceHeight: [-500, 9000, 100],
  geopotentialHeight: [-1000, 22000, 100],
  u: [-200, 200, 100],
  v: [-200, 200, 100],
  cloudCover: [0, 100, 10],
  highCloudCover: [0, 100, 10],
};

// Only single-field, regular latitude/longitude GFS subsets from the NOAA filter.
function* messages(bytes) {
  ok(bytes.length > 0 && bytes.length <= 2 * 1024 * 1024, 'Invalid GRIB2 input size');
  let offset = 0;
  while (offset < bytes.length) {
    ok(offset + 16 <= bytes.length && bytes.toString('latin1', offset, offset + 4) === 'GRIB', 'Invalid GRIB header');
    ok(bytes[offset + 6] === 0 && bytes[offset + 7] === 2, 'Expected GRIB2 meteorological products');
    const end = offset + Number(bytes.readBigUInt64BE(offset + 8));
    ok(end >= offset + 20 && end <= bytes.length, 'Truncated GRIB2 message');
    ok(bytes.toString('latin1', end - 4, end) === '7777', 'Invalid GRIB2 end marker');
    offset += 16;
    const sections = [];
    for (const id of [1, 3, 4, 5, 6, 7]) {
      ok(offset + 5 <= end - 4 && bytes[offset + 4] === id, 'Invalid GRIB2 section order');
      const length = bytes.readUInt32BE(offset);
      ok(length >= 5 && offset + length <= end - 4, 'Invalid GRIB2 section size');
      sections[id] = bytes.subarray(offset, offset + length);
      offset += length;
    }
    ok(offset === end - 4, 'Unexpected GRIB2 sections');
    offset = end;
    yield sections;
  }
}

function checkGrid(grid) {
  // Template 3.0, microdegrees, earth-relative vectors, east then north.
  ok(
    grid.length === 72 && grid[5] === 0 && grid.readUInt16BE(10) === 0 && grid.readUInt16BE(12) === 0 && grid[14] === 6,
    'Unsupported GRIB2 grid template'
  );
  ok(
    grid.readUInt32BE(6) === POINTS && grid.readUInt32BE(30) === GRID.width && grid.readUInt32BE(34) === GRID.height,
    'Invalid GFS grid dimensions'
  );
  ok(
    grid.readUInt32BE(38) === 0 &&
      grid.readUInt32BE(46) === GRID.latMin * 1e6 &&
      grid.readUInt32BE(50) === GRID.lonMin * 1e6 &&
      grid.readUInt32BE(55) === 55500000 &&
      grid.readUInt32BE(59) === 15500000,
    'Invalid GFS grid bounds'
  );
  ok(
    grid.readUInt32BE(63) === GRID.step * 1e6 &&
      grid.readUInt32BE(67) === GRID.step * 1e6 &&
      grid[54] === 0x30 &&
      grid[71] === 0x40,
    'Unexpected GFS grid spacing or orientation'
  );
}

function signedScale(word) {
  return word & 0x8000 ? -(word & 0x7fff) : word;
}

function unpack(packing, bitmap, data, field) {
  // Template 5.0 stores unsigned integers most significant bit first, without row padding.
  ok(
    packing.length === 21 &&
      packing.readUInt32BE(5) === POINTS &&
      packing.readUInt16BE(9) === 0 &&
      packing[20] === 0 &&
      bitmap.length === 6 &&
      bitmap[5] === 255,
    'Unsupported GRIB2 packing or bitmap'
  );
  const reference = packing.readFloatBE(11);
  const binary = 2 ** signedScale(packing.readUInt16BE(15));
  const decimal = 10 ** signedScale(packing.readUInt16BE(17));
  const width = packing[19];
  ok(width <= 24 && data.length === 5 + Math.ceil((POINTS * width) / 8), 'Invalid packed GFS field size');
  ok(Number.isFinite(binary) && binary > 0 && Number.isFinite(decimal) && decimal > 0, 'Invalid GRIB2 scales');
  const [min, max, precision] = RANGES[field];
  // GRIB2 template 5.0 stores the reference in float32. At a cloud-cover
  // boundary its last bit can survive the decimal scaling (NOAA f081, 2026-12-20 18Z).
  const tolerance = field === 'cloudCover' || field === 'highCloudCover'
    ? Math.min(1e-5, Math.max(1, Math.abs(reference)) * 2 ** -23 / decimal)
    : 0;
  const values = [];
  let offset = 5,
    bits = 0,
    pending = 0;
  for (let point = 0; point < POINTS; point++) {
    while (bits < width) {
      pending = (pending << 8) | data[offset++];
      bits += 8;
    }
    bits -= width;
    const value = (reference + (pending >>> bits) * binary) / decimal;
    pending &= (1 << bits) - 1;
    ok(value >= min - tolerance && value <= max + tolerance, 'Out of range GFS ' + field);
    const bounded = Math.min(max, Math.max(min, value));
    values.push(Math.round(bounded * precision) / precision);
  }
  return values;
}

function checkRun(runEpochMs) {
  ok(Number.isSafeInteger(runEpochMs) && runEpochMs > 0 && runEpochMs % (6 * HOUR_MS) === 0, 'Invalid GFS cycle');
}

export function decodeCloudWindSlice(buffer, runEpochMs, hour) {
  checkRun(runEpochMs);
  ok(Number.isInteger(hour) && hour >= 0 && hour <= 120 && hour % 3 === 0, 'Invalid GFS forecast hour');
  ok(buffer instanceof Uint8Array || buffer instanceof ArrayBuffer, 'Expected binary GRIB2 data');
  const bytes =
    buffer instanceof Uint8Array
      ? Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      : Buffer.from(buffer);
  const run = new Date(runEpochMs);
  const levels = PRESSURES.map(pressureHpa => ({ pressureHpa }));
  const slice = { validEpochMs: runEpochMs + hour * HOUR_MS, levels };
  const result = { surfaceHeight: undefined, slice };
  for (const [, origin, , grid, product, packing, bitmap, data] of messages(bytes)) {
    ok(
      origin.length === 21 &&
        origin.readUInt16BE(5) === 7 &&
        origin.readUInt16BE(12) === run.getUTCFullYear() &&
        origin[14] === run.getUTCMonth() + 1 &&
        origin[15] === run.getUTCDate() &&
        origin[16] === run.getUTCHours() &&
        origin.readUInt16BE(17) === 0,
      'Unexpected NOAA run'
    );
    checkGrid(grid);
    ok(product.length >= 34 && product[23] === 0 && product[28] === 255, 'Invalid GFS level definition');
    const template = product.readUInt16BE(7);
    const parameter = product[9] + ':' + product[10];
    const layer = product[22];
    const level = product.readUInt32BE(24);
    const high = parameter === '6:5' && layer === 234 && level === 0;
    // Forecasts can also include a time-averaged HCDC (4.8). Never use it as instantaneous cover.
    if (high && template === 8 && product.length === 58) continue;
    ok(
      template === 0 && product.length === 34 && product[17] === 1 && product.readUInt32BE(18) === hour,
      'Unexpected GFS product or forecast time'
    );
    const surface = parameter === '3:5' && layer === 1 && level === 0 && hour === 0;
    const target = surface
      ? result
      : high
        ? slice
        : levels.find(entry => layer === 100 && entry.pressureHpa * 100 === level);
    const field = surface ? 'surfaceHeight' : high ? 'highCloudCover' : FIELDS.get(parameter);
    ok(target && field, 'Unexpected GFS parameter or pressure level');
    ok(target[field] === undefined, 'Duplicate GFS field');
    target[field] = unpack(packing, bitmap, data, field);
  }
  ok(hour !== 0 || result.surfaceHeight, 'Missing GFS surface height');
  ok(
    slice.highCloudCover && levels.every(level => [...FIELDS.values()].every(key => level[key])),
    'Incomplete GFS profile'
  );
  return result;
}

// Adjacent tiles share one row/column for bilinear interpolation at their edges.
function tileRanges(min, count) {
  const ranges = [];
  for (let start = 0; start < count - 1;) {
    const coordinate = min + start * GRID.step;
    const next = (Math.floor(coordinate / CLOUD_WIND_TILE_DEGREES) + 1) * CLOUD_WIND_TILE_DEGREES;
    const end = Math.min(count - 1, (next - min) / GRID.step);
    ranges.push({ coordinate, start, size: end - start + 1 });
    start = end;
  }
  return ranges;
}

export function buildCloudWindTiles(runEpochMs, surfaceHeight, slices) {
  checkRun(runEpochMs);
  ok(Array.isArray(slices) && slices.length >= 1 && slices.length <= 41, 'Invalid GFS timeline length');
  const validEpochs = Array.from(slices, (slice, index) => {
    ok(slice.validEpochMs === runEpochMs + index * 3 * HOUR_MS, 'Unexpected GFS time step');
    ok(
      slice.levels.length === PRESSURES.length &&
        PRESSURES.every((pressure, i) => slice.levels[i]?.pressureHpa === pressure),
      'Unexpected GFS pressure profile'
    );
    return slice.validEpochMs;
  });
  const base = { version: 1, source: 'noaa-ncep-gfs-0p25', runEpochMs };
  const index = { ...base, grid: { ...GRID }, validEpochs, highCloudProfile: true };
  const tiles = {};
  for (const y of tileRanges(GRID.latMin, GRID.height)) {
    for (const x of tileRanges(GRID.lonMin, GRID.width)) {
      const grid = { latMin: y.coordinate, lonMin: x.coordinate, step: GRID.step, width: x.size, height: y.size };
      const positions = Array.from(
        { length: x.size * y.size },
        (_, i) => (y.start + Math.floor(i / x.size)) * GRID.width + x.start + (i % x.size)
      );
      const crop = values => {
        ok(values?.length === POINTS, 'Incomplete GFS grid');
        return positions.map(i => {
          ok(Number.isFinite(values[i]), 'Missing GFS grid point');
          return values[i];
        });
      };
      tiles[cloudWindTileKey(y.coordinate, x.coordinate)] = {
        ...base,
        grid,
        surfaceHeight: crop(surfaceHeight),
        slices: slices.map(({ validEpochMs, levels, highCloudCover }) => ({
          validEpochMs,
          levels: levels.map(({ pressureHpa, geopotentialHeight, u, v, cloudCover }) => ({
            pressureHpa,
            geopotentialHeight: crop(geopotentialHeight),
            u: crop(u),
            v: crop(v),
            cloudCover: crop(cloudCover),
          })),
          highCloudCover: crop(highCloudCover),
        })),
      };
    }
  }
  return { index, tiles };
}
