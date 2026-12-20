import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { assertProductionAssetContent, assertProductionSourcePath } from './production-assets.mjs';

// Keep search order (population, then GeoNames order) intact. A spelling can only
// match a query with the same two normalized initial code points.
function shardFor(value) {
  const [a, b] = value.toLowerCase().replaceAll('ß', 'ss').normalize('NFD')
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return b ? (a.codePointAt(0) * 31 + b.codePointAt(0)) % 257 : -1;
}

export function packWeatherPlaces(root, source, target) {
  const files = fs.readdirSync(source).sort();
  const areas = [], ids = new Map(), index = new Map();
  const save = (name, data) => fs.writeFileSync(path.join(target, name + '.bin'),
    gzipSync(JSON.stringify(data), { level: 9 }));
  const read = name => {
    const file = path.join(source, name);
    assertProductionSourcePath(root, file);
    assertProductionAssetContent(file);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };
  const fixed = number => {
    const value = Math.round(number * 10000);
    if (!Number.isSafeInteger(value) || value / 10000 !== number) throw Error('Unexpected GeoNames precision');
    return value;
  };
  const identity = row => JSON.stringify(row.slice(0, 6));
  for (const file of files.filter(name => /^s\d+\.json$/u.test(name))) {
    const shard = Number(file.slice(1, -5));
    const data = read(file).map((row, i) => {
      const [name, lat, lon, country, region, zone, , ru, uk, postcode, variants = []] = row;
      const area = [country, region, zone], key = JSON.stringify(area);
      if (!ids.has(key)) {
        ids.set(key, areas.length);
        areas.push(area);
      }
      const fields = [fixed(lat), fixed(lon), ids.get(key), name];
      if (postcode) return [...fields, '#' + postcode];
      index.set(identity(row), i * 257 + shard);
      const aliases = [ru, uk, ...variants].filter(n => n && n !== name && shardFor(n) === shard);
      return [...fields, ...aliases];
    });
    save('s' + shard, data);
  }
  save('areas', areas);
  for (const file of files.filter(name => /^r-?\d+_-?\d+\.json$/u.test(name))) {
    const data = read(file).map(row => {
      const ref = index.get(identity(row));
      if (ref === undefined) throw Error('Unresolved reverse lookup in ' + file);
      return [fixed(row[1]), fixed(row[2]), ref];
    });
    save(file.slice(0, -5), data);
  }
}
