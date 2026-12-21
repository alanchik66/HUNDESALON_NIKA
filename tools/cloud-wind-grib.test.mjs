import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { cloudWindTimeline, loadCloudWindTimeline } from '../functions/_lib/weather-cloud-wind.js';
import { buildCloudWindTiles, decodeCloudWindSlice } from './lib/cloud-wind-grib.mjs';

const RUN = Date.UTC(2026, 11, 16, 12);
const POINTS = 41 * 35;

test('regional cloud winds use only the opted-in, fixed host and a coarse numeric tile', async () => {
  const { surfaceHeight, slice } = decodeCloudWindSlice(Buffer.concat(profile()), RUN, 0);
  const tile = buildCloudWindTiles(RUN, surfaceHeight, [slice]).tiles['25_6'];
  tile.slices = Array.from({length:41}, (_, i) => ({...tile.slices[0], validEpochMs:RUN+i*10800000}));
  const location = { latitude:51.34, longitude:12.37 };
  const origin = 'https://nika-gfs-wind.pages.dev';
  const ctx = { request:new Request('https://example.test/api/weather?name=Leipzig'), env:{
    ASSETS:{ fetch:async () => new Response(null,{status:404}) }
  }};
  let calls = 0;
  const fetchTile = async (url, init) => {
    calls++;
    assert.equal(url, origin+'/config/noaa-cloud-wind/25_6.json');
    assert.deepEqual(Object.keys(init).sort(), ['redirect','signal']);
    assert.equal(init.redirect,'manual');
    return Response.json(tile);
  };
  const load = () => loadCloudWindTimeline(ctx,location,RUN,fetchTile);
  assert.equal(await load(), null);
  ctx.env.CLOUD_WIND_ORIGIN = origin+'.other.example';
  assert.equal(await load(), null);
  ctx.env.CLOUD_WIND_ORIGIN = origin;
  assert.equal(await loadCloudWindTimeline(ctx,{latitude:57,longitude:10},RUN,fetchTile), null);
  assert.equal(calls,0);
  assert.equal((await load()).at(RUN).filter(Boolean).length,3);
  delete ctx.env.CLOUD_WIND_ORIGIN;
  ctx.request = new Request('https://hundesalon-nika.com/api/weather?latitude=51.34&longitude=12.37');
  assert.ok(await load());
  ctx.request = new Request('https://hundesalon-nika.pages.dev/api/weather');
  assert.ok(await load(), 'Pages rewrites the custom domain to its production project hostname');
  ctx.request = new Request('https://other.pages.dev/api/weather');
  assert.equal(await load(), null);
  ctx.request = new Request('https://hundesalon-nika.pages.dev/api/weather');
  ctx.env.ASSETS.fetch = async () => Response.json(tile);
  assert.ok(await load());
  assert.equal(calls,3);
  ctx.env.ASSETS.fetch = async () => { throw Error('unavailable'); };
  assert.equal(await loadCloudWindTimeline(ctx,location,RUN+19*3600000,fetchTile),null);
  assert.equal(await loadCloudWindTimeline(ctx,location,RUN,async () => Response.redirect('https://example.test')),null);
  tile.slices.pop();
  assert.equal(await load(), null);
  assert.equal(await loadCloudWindTimeline(ctx,location,RUN,async () => { throw Error('timeout'); }),null);
});
const PRESSURES = [150, 200, 250, 300, 350, 400, 450, 500, 700, 850, 925];

// Fixed NOAA identification and grid headers. All meteorological values below are synthetic.
const ORIGIN = Buffer.from('00000015010007000002010107ea0c100c00000001', 'hex');
const GRID = Buffer.from(
  '0000004803000000059b00000000060000000000000000000000000000000000002900000023' +
    '00000000ffffffff02cd29c00053ec6030034edce000ec82e00003d0900003d09040',
  'hex'
);

function message(category, number, layer, level, hour, reference, { packed = false, average = false } = {}) {
  const product = Buffer.alloc(average ? 58 : 34);
  product.writeUInt32BE(product.length);
  product[4] = 4;
  product[8] = average ? 8 : 0;
  product[9] = category;
  product[10] = number;
  product[17] = 1;
  product.writeUInt32BE(hour, 18);
  product[22] = layer;
  product.writeUInt32BE(level, 24);
  product[28] = 255;
  const packing = Buffer.alloc(21);
  packing.writeUInt32BE(21);
  packing[4] = 5;
  packing.writeUInt32BE(POINTS, 5);
  packing.writeFloatBE(reference, 11);
  const data = Buffer.alloc(5 + (packed ? Math.ceil((POINTS * 3) / 8) : 0));
  data.writeUInt32BE(data.length);
  data[4] = 7;
  if (packed) {
    packing.writeUInt16BE(0x8001, 15); // sign-magnitude -1
    packing.writeUInt16BE(1, 17);
    packing[19] = 3;
    data.fill(Buffer.from('053977', 'hex'), 5); // repeated 0,1,...,7, crossing byte boundaries
    data[data.length - 1] &= 0xfe;
  }
  const header = Buffer.from('47524942000000020000000000000000', 'hex');
  const bytes = Buffer.concat([
    header,
    ORIGIN,
    GRID,
    product,
    packing,
    Buffer.from('0000000606ff', 'hex'),
    data,
    Buffer.from('7777'),
  ]);
  bytes.writeBigUInt64BE(BigInt(bytes.length), 8);
  return bytes;
}

function profile(hour = 0) {
  const fields = PRESSURES.flatMap(p => [
    message(3, 5, 100, p * 100, hour, 10000 - p * 10),
    message(6, 1, 100, p * 100, hour, 10),
    message(2, 2, 100, p * 100, hour, -50, { packed: true }),
    message(2, 3, 100, p * 100, hour, 12.345),
  ]);
  if (hour === 0) fields.push(message(3, 5, 1, 0, hour, 200));
  else fields.push(message(6, 5, 234, 0, hour - 3, 90, { average: true }));
  fields.push(message(6, 5, 234, 0, hour, 27));
  return fields;
}

test('reads pressure profiles, signed scales, packed and constant fields, excluding averaged HCDC', () => {
  const { surfaceHeight, slice } = decodeCloudWindSlice(Buffer.concat(profile(33)), RUN, 33);
  assert.throws(() => decodeCloudWindSlice(Buffer.concat(profile(33).slice(0, -1)), RUN, 33), /Incomplete/);
  assert.equal(surfaceHeight, undefined);
  assert.equal(slice.validEpochMs, RUN + 33 * 3600000);
  assert.deepEqual(
    slice.levels.map(l => l.pressureHpa),
    PRESSURES.toReversed()
  );
  assert.equal(slice.highCloudCover.length, POINTS);
  assert.equal(slice.highCloudCover.at(-1), 27);
  assert.deepEqual(slice.levels[0].u.slice(0, 9), [-5, -4.95, -4.9, -4.85, -4.8, -4.75, -4.7, -4.65, -5]);
  assert.equal(slice.levels[0].u.at(-1), -4.9);
  assert.equal(slice.levels[0].v[0], 12.35);
});

test('float32 cloud-cover reference noise at saturation does not invalidate a GFS cycle', () => {
  // Reproduce the 10-bit HCDC packing of the 2026-12-20 18Z +81 h regional subset.
  const source = message(6, 5, 234, 0, 81, 26.000001907348633);
  const packing = 16 + ORIGIN.length + GRID.length + 34;
  const data = packing + 21 + 6;
  const field = Buffer.concat([
    source.subarray(0, data + 5), Buffer.alloc(Math.ceil((POINTS * 10) / 8)), source.subarray(-4),
  ]);
  field.writeBigUInt64BE(BigInt(field.length), 8);
  field.writeUInt16BE(1, packing + 17);
  field[packing + 19] = 10;
  field.writeUInt32BE(field.length - data - 4, data);
  const fields = profile(81);
  fields[fields.length - 1] = field;
  field.writeUInt16BE(974 << 6, data + 5);
  const { slice } = decodeCloudWindSlice(Buffer.concat(fields), RUN, 81);
  assert.deepEqual(slice.highCloudCover.slice(0, 2), [100, 2.6]);
  field.writeUInt16BE(975 << 6, data + 5);
  assert.throws(() => decodeCloudWindSlice(Buffer.concat(fields), RUN, 81), /Out of range GFS highCloudCover/);
});

test('rejects truncated or incompatible GRIB2 before producing a slice', () => {
  const fields = profile();
  const bytes = Buffer.concat(fields);
  const decode = input => decodeCloudWindSlice(input, RUN, 0);
  assert.throws(() => decode(bytes.subarray(0, -1)), /Truncated/);
  assert.throws(() => decode(Buffer.concat(fields.filter((_, i) => i !== fields.length - 2))), /surface height/);
  assert.throws(() => decodeCloudWindSlice(bytes, RUN + 6 * 3600000, 0), /run/);
  assert.throws(() => decodeCloudWindSlice(bytes, RUN, 3), /forecast time/);
  assert.throws(() => decode(Buffer.concat(fields.slice(0, -1))), /Incomplete/);
  assert.throws(() => decode(Buffer.concat([...fields, fields[0]])), /Duplicate/);
  assert.throws(() => decode(message(6, 1, 100, 15000, 0, 101)), /Out of range/);
  assert.throws(() => decode(message(2, 2, 100, 15000, 0, NaN)), /Out of range/);
  assert.throws(() => decode(message(3, 5, 100, 1000, 0, 50)), /pressure level/);
  assert.throws(() => decode(message(0, 0, 100, 15000, 0, 50)), /parameter/);
  const grid = 16 + ORIGIN.length;
  const packing = grid + GRID.length + 34;
  for (const [offset, expected] of [
    [grid + 33, /dimensions/],
    [grid + 71, /orientation/],
    [packing + 10, /packing/],
    [packing + 26, /bitmap/],
    [bytes.length - 1, /end marker/],
  ]) {
    const bad = Buffer.from(bytes);
    bad[offset] ^= 1;
    assert.throws(() => decode(bad), expected);
  }
});

test('preserves clipped boundary tiles, shared nodes and the three-hour timeline', () => {
  const { surfaceHeight, slice } = decodeCloudWindSlice(Buffer.concat(profile()), RUN, 0);
  const next = decodeCloudWindSlice(Buffer.concat(profile(3)), RUN, 3).slice;
  assert.equal(surfaceHeight[0], 200);
  const heights = surfaceHeight.map((_, i) => i);
  const { index, tiles } = buildCloudWindTiles(RUN, heights, [slice, next]);
  assert.deepEqual(index.validEpochs, [RUN, RUN + 10800000]);
  assert.equal(Object.keys(tiles).length, 30);
  assert.deepEqual(tiles['23_2'].grid, { latMin: 47, lonMin: 5.5, step: 0.25, width: 3, height: 5 });
  assert.deepEqual(tiles['27_7'].grid, { latMin: 54, lonMin: 14, step: 0.25, width: 7, height: 7 });
  assert.equal(tiles['27_7'].surfaceHeight.at(-1), POINTS - 1);
  assert.equal(tiles['23_2'].surfaceHeight.at(-1), tiles['24_3'].surfaceHeight[0]);
  assert.equal(tiles['25_3'].slices[1].levels[0].u[0], next.levels[0].u[12 * 41 + 2]);
  const timeline = cloudWindTimeline(tiles['23_2'], { latitude: 47, longitude: 5.5 }, RUN);
  assert.equal(timeline.at(RUN + 1800000).filter(Boolean).length, 3);
  assert.throws(() => buildCloudWindTiles(RUN, heights, [slice, slice]), /time step/);
  assert.throws(() => buildCloudWindTiles(RUN, heights.slice(1), [slice]), /Incomplete/);
  heights[2] = NaN;
  assert.throws(() => buildCloudWindTiles(RUN, heights, [slice]), /grid point/);
});
