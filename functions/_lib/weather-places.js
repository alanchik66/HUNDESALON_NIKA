// GeoNames extract, CC BY 4.0. See tools/build-weather-places.py and /de/datenschutz#weather-sources.
// Only static bucket IDs go to the Pages asset binding, never text or precise coordinates.
const leipzig = ['Leipzig', 51.34, 12.37, 'DE', 'Sachsen', 'Europe/Berlin', 600000, 'Лейпциг', 'Лейпциг'];

function normalized(value) {
  return String(value || '').toLowerCase().replaceAll('ß', 'ss').normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '');
}

async function readIndex(context, name) {
  const assets = context.env?.ASSETS;
  if (!assets) return [];
  const url = new URL('/assets/data/weather-places/' + name + '.bin', context.request.url);
  const response = await assets.fetch(new Request(url));
  if (response.ok && response.body && !response.headers.get('Content-Type')?.includes('text/html')) {
    const stream = response.body.pipeThrough(new globalThis.DecompressionStream('gzip'));
    const data = await new Response(stream).json();
    if (!Array.isArray(data)) throw Error('Invalid place index');
    return data;
  }
  // Development assets can be served directly from the uncompressed source tree.
  if (name === 'areas') return [];
  url.pathname = url.pathname.replace(/\.bin$/u, '.json');
  const raw = await assets.fetch(new Request(url));
  return raw.ok && raw.headers.get('Content-Type')?.includes('application/json') ? raw.json() : [];
}

async function bucket(context, name) {
  try {
    const rows = await readIndex(context, name);
    if (rows.length && typeof rows[0][0] === 'string') return rows;
    if (name.startsWith('r')) return rows.map(([lat, lon, ref]) => [null, lat / 10000, lon / 10000, ref]);
    if (rows.length) {
      const areas = await readIndex(context, 'areas');
      return rows.map(([lat, lon, area, label, ...aliases]) => {
        const postcode = aliases[0]?.startsWith('#') ? aliases[0].slice(1) : null;
        return [label, lat / 10000, lon / 10000, ...areas[area], 0, '', '', postcode, postcode ? [] : aliases];
      });
    }
  } catch {
    // An unavailable or corrupt bucket must not reveal a query to an external geocoder.
  }
  return [leipzig];
}

function place([name, latitude, longitude, countryCode, region, timezone, , , , postcode], lang) {
  let country = countryCode;
  try {
    country = new Intl.DisplayNames([lang], { type: 'region' }).of(countryCode);
  } catch {
    // Use the ISO code when region names are unavailable.
  }
  return { name, latitude, longitude, countryCode, country, region, timezone, postcode: postcode ?? undefined };
}

export async function findPlaces(context, query, lang, exactPoint = null, radiusKm = 0) {
  const key = normalized(query);
  const [first, second] = [...key];
  if (!second || key.length > 100) return [];
  const id = (first.codePointAt(0) * 31 + second.codePointAt(0)) % 257;
  const rows = await bucket(context, 's' + id);
  const exact = [], partial = [], nearby = [];
  const radius = exactPoint && radiusKm > 0 ? Math.min(radiusKm, 5) : 0;
  const scale = radius && Math.cos(exactPoint.latitude * Math.PI / 180);
  for (const row of rows) {
    // A name and its weather grid cell identify a catalog entry even when a district is closer.
    const inCell = !exactPoint || (Math.abs(row[1] - exactPoint.latitude) <= .00501 &&
      Math.abs(row[2] - exactPoint.longitude) <= .00501);
    if (!inCell) {
      // Only a named photo lookup may match outside the weather cell.
      if (!radius || Math.abs(row[1] - exactPoint.latitude) * 111.2 > radius) continue;
      const dx = Math.abs(row[2] - exactPoint.longitude);
      if (111.2 * Math.hypot(row[1] - exactPoint.latitude, Math.min(dx, 360 - dx) * scale) > radius) continue;
    }
    const names = row[9] ? [row[9]] : [row[0], row[7], row[8], ...(row[10] || [])];
    for (const name of names) {
      if (!name) continue;
      const candidate = normalized(name);
      if (!candidate.startsWith(key)) continue;
      if (key === candidate) (inCell ? exact : nearby).push(row);
      else if (!exactPoint && partial.length < 12) partial.push(row);
      else if (exactPoint) continue;
      break;
    }
    if (exact.length === 12) break;
  }
  // Return the catalog spelling only. Never pass the search term to another service.
  if (exactPoint) {
    const matches = exact.length ? exact : nearby;
    return matches.length === 1 ? [place(matches[0], 'en')] : [];
  }
  return [...exact, ...partial].slice(0, 12).map(row => {
    const result = place(row, lang);
    // Keep an exact local spelling when it is also a registered alternate name.
    const variant = [row[7], row[8], ...(row[10] || [])].find(name => normalized(name) === key);
    if (variant && (lang === 'de' ? row[3] === 'DE' && /[äöüß]/iu.test(variant)
      : ['uk', 'ru'].includes(lang) && /\p{Script=Cyrillic}/u.test(variant))) result.name = variant;
    return result;
  });
}
export async function nearbyPlaces(context, { latitude, longitude }, lang, refine = false) {
  if (!refine && Math.abs(latitude - 51.34) < 0.001 && Math.abs(longitude - 12.37) < 0.001) {
    return [place(leipzig, lang)];
  }
  const x = longitude === 180 ? -30 : Math.floor(longitude / 6);
  const rows = await bucket(context, 'r' + Math.floor(latitude / 6) + '_' + x);
  const scale = Math.cos(latitude * Math.PI / 180);
  const candidates = [];
  const count = refine ? 6 : 1;
  let limit = (50 / 111.2) ** 2;
  for (const row of rows) {
    const dy = row[1] - latitude;
    if (dy * dy > limit) continue;
    const dx = Math.abs(row[2] - longitude);
    const distance = dy * dy + (Math.min(dx, 360 - dx) * scale) ** 2;
    if (distance >= limit) continue;
    candidates.push({ row, distance });
    candidates.sort((a, b) => a.distance - b.distance);
    if (candidates.length > count) candidates.pop();
    if (candidates.length === count) limit = candidates[count - 1].distance;
  }
  if (!candidates.length) return [];
  // Only points within two half-diagonals of the best distance can win
  // anywhere in the 0.01-degree cell. Bound work for dense urban areas.
  const radius = Math.sqrt(candidates[0].distance) + 0.01 * Math.hypot(1, scale);
  const matches = candidates.filter(({ distance }) => distance <= radius ** 2);
  const indexes = new Map();
  const results = await Promise.all(matches.map(async ({ row }) => {
    if (row[0] !== null) return place(row, lang);
    const ref = row[3];
    const key = 's' + (ref % 257);
    if (!indexes.has(key)) indexes.set(key, bucket(context, key));
    const match = (await indexes.get(key))[Math.floor(ref / 257)];
    return match && match[1] === row[1] && match[2] === row[2] ? place(match, lang) : null;
  }));
  return results.filter(Boolean);
}

export async function nearestPlace(context, coordinates, lang) {
  return (await nearbyPlaces(context, coordinates, lang))[0] || null;
}
