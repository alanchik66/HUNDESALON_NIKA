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

export async function findPlaces(context, query, lang) {
  const key = normalized(query);
  const [first, second] = [...key];
  if (!second || key.length > 100) return [];
  const id = (first.codePointAt(0) * 31 + second.codePointAt(0)) % 257;
  const rows = await bucket(context, 's' + id);
  const exact = [], partial = [];
  for (const row of rows) {
    const names = row[9] ? [row[9]] : [row[0], row[7], row[8], ...(row[10] || [])];
    for (const name of names) {
      if (!name) continue;
      const candidate = normalized(name);
      if (!candidate.startsWith(key)) continue;
      if (key === candidate) exact.push(row);
      else if (partial.length < 12) partial.push(row);
      break;
    }
    if (exact.length === 12) break;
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

export async function nearestPlace(context, { latitude, longitude }, lang) {
  if (Math.abs(latitude - 51.34) < 0.001 && Math.abs(longitude - 12.37) < 0.001) return place(leipzig, lang);
  const x = longitude === 180 ? -30 : Math.floor(longitude / 6);
  const rows = await bucket(context, 'r' + Math.floor(latitude / 6) + '_' + x);
  let nearest, limit = (50 / 111.2) ** 2;
  const scale = Math.cos(latitude * Math.PI / 180);
  for (const row of rows) {
    const dy = row[1] - latitude;
    if (dy * dy > limit) continue;
    const dx = Math.abs(row[2] - longitude);
    const distance = dy * dy + (Math.min(dx, 360 - dx) * scale) ** 2;
    if (distance < limit) {
      nearest = row;
      limit = distance;
    }
  }
  if (!nearest) return null;
  if (nearest[0] !== null) return place(nearest, lang);
  const ref = nearest[3];
  const match = (await bucket(context, 's' + (ref % 257)))[Math.floor(ref / 257)];
  return match && match[1] === nearest[1] && match[2] === nearest[2] ? place(match, lang) : null;
}
