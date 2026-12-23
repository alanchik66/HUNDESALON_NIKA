// Public place names come only from the local GeoNames index. User-entered text,
// GPS coordinates and incoming request headers never form a Wikimedia query.
import { findPlaces, nearestPlace } from './weather-places.js';
import { enforceRateLimit } from './http-security.js';

const agent = 'HundesalonNikaWeather/1.0 (https://hundesalon-nika.com/; info@hundesalon-nika.com)';
const noView = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
const maxPhoto = 850_000;

async function read(url, signal, image = false) {
  const response = await fetch(url, {
    signal, redirect: 'manual',
    headers: {
      'User-Agent': agent, Accept: image ? 'image/jpeg' : 'application/json',
      'CF-Connecting-IP': '::', 'X-Real-IP': '::',
    },
  });
  const type = response.headers.get('content-type')?.split(';')[0];
  const limit = image ? maxPhoto : 180_000;
  if (!response.ok || type !== (image ? 'image/jpeg' : 'application/json') ||
      Number(response.headers.get('content-length')) > limit || !response.body) {
    await response.body?.cancel();
    throw Error('Unavailable view');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error('View too large');
    }
    chunks.push(value);
  }
  const blob = new Blob(chunks, { type });
  if (!image) return JSON.parse(await blob.text());
  const signature = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
  if (signature[0] !== 255 || signature[1] !== 216 || signature[2] !== 255) throw Error('Invalid photograph');
  return blob;
}

const wiki = (site, params, signal) => read('https://' + site + '/w/api.php?' +
  new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, ...params }), signal);

function distanceKm(point, lat, lon) {
  const dx = Math.abs(point.longitude - lon);
  return 111.2 * Math.hypot(point.latitude - lat, Math.min(dx, 360 - dx) * Math.cos(lat * Math.PI / 180));
}

async function findSubject(place, signal, fallback = false) {
  const name = place.name;
  const regional = place.region ? [name + ' (' + place.region + ')', name + ', ' + place.region] : [];
  const languages = { DE: 'de', AT: 'de', CH: 'de', FR: 'fr', UA: 'uk', PL: 'pl', IT: 'it',
    NL: 'nl', ES: 'es', PT: 'pt', BE: 'nl', CZ: 'cs', RU: 'ru' };
  const locale = fallback ? 'en' : languages[place.countryCode] || 'en';
  const data = await wiki(locale + '.wikipedia.org', {
    prop: 'coordinates|pageprops', ppprop: 'wikibase_item|disambiguation',
    titles: [name, ...regional].join('|'), redirects: 1,
  }, signal);
  // A title alone is ambiguous. Verify the article's own primary coordinates locally.
  let nearest = 5;
  let subject;
  for (const page of data.query?.pages || []) {
    const id = page.pageprops?.wikibase_item;
    const point = page.coordinates?.[0];
    if (!point || page.ns !== 0 || !/^Q\d+$/.test(id) || page.pageprops.disambiguation !== undefined) continue;
    const km = distanceKm(place, point.lat, point.lon);
    if (km < nearest) {
      nearest = km;
      subject = id;
    }
  }
  if (!subject && locale !== 'en') return findSubject(place, signal, true);
  return subject;
}

function creditText(value) {
  // Decode the original attribution once, including literal entity examples.
  const entities = { amp: '&', '#39': "'", quot: '"', nbsp: ' ' };
  return String(value || '').replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|#39|quot|nbsp);/g, (_, name) => entities[name])
    .replace(/\s+/g, ' ').trim();
}

function photograph(file) {
  const info = file.imageinfo?.[0];
  const meta = info?.extmetadata;
  const credit = creditText(meta?.Attribution?.value || meta?.Artist?.value);
  if (!credit || credit.length > 200 || /^(unknown|anonymous|unbekannt)$/i.test(credit)) return;
  const license = meta.LicenseShortName?.value;
  // Some Commons records still identify CC0 using an HTTP deed. Output only the matched HTTPS URL.
  const rights = meta.LicenseUrl?.value?.replace(/^http:/, 'https:').replace(/\/deed\.[a-z-]+$/i, '/');
  const match = /^CC (BY|BY-SA) (2\.0|2\.5|3\.0|4\.0)(?: ([a-z]{2}))?$/.exec(license);
  let link;
  if (license === 'CC0') link = 'https://creativecommons.org/publicdomain/zero/1.0/';
  else if (match) link = 'https://creativecommons.org/licenses/' + match[1].toLowerCase() + '/' + match[2] + '/' +
    (match[3] ? match[3] + '/' : '');
  if (!link || (rights !== link && rights !== link.slice(0, -1))) return;
  if (info.width < 600 || info.width < info.height || info.mime !== 'image/jpeg' || !info.thumburl) return;
  const url = new URL(info.thumburl);
  if (!['https://thumb.wikimedia.org', 'https://upload.wikimedia.org'].includes(url.origin) ||
      !url.pathname.startsWith('/wikipedia/commons/') || url.username || url.password) return;
  url.search = '';
  const title = file.title.slice(5);
  // Many cities use a poster or a montage for P18. It cannot form one skyline.
  if (/(?:^|[ _.-])(?:collage|montage|mosaic|map|karte|coat of arms|flag|rendering|illustration)(?:[ _.-]|$)/iu.test(title)) return;
  const panorama = /panoram|skyline|stadtbild|cityscape|city view|vue d.ensemble/iu.test(title);
  const score = (panorama ? 3 : 0) + Math.min(2.5, info.width / info.height);
  return { url, score, credit: { title, credit, license, link } };
}

export async function fetchPlaceView(place, signal) {
  const entity = await findSubject(place, signal);
  if (!entity) return null;
  // P18 is a representative image of this specific Wikidata item, not an arbitrary nearby photo.
  const data = await wiki('www.wikidata.org', { action: 'wbgetclaims', entity, property: 'P18' }, signal);
  const names = (data.claims?.P18 || []).filter(item => item.rank !== 'deprecated')
    .map(item => item.mainsnak?.datavalue?.value)
    .filter(name => typeof name === 'string' && !name.includes('|') && /\.jpe?g$/i.test(name))
    .slice(0, 4);
  if (!names.length) return null;
  const files = await wiki('commons.wikimedia.org', {
    titles: names.map(name => 'File:' + name).join('|'), prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Attribution',
    iiurlwidth: 960,
  }, signal);
  const view = files.query?.pages?.map(photograph).filter(Boolean).sort((a, b) => b.score - a.score)[0];
  if (!view) return null;
  const form = new FormData();
  form.set('credit', JSON.stringify(view.credit));
  form.set('image', await read(view.url, signal, true), 'landscape.jpg');
  return new Response(form);
}

export async function servePlaceView(context, point) {
  if (!point || context.request.method !== 'GET') return noView();
  const limited = await enforceRateLimit(context.request, { route: 'weather-view', limit: 12, windowSec: 60 })
    .catch(() => null);
  if (limited) return limited;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const name = new URL(context.request.url).searchParams.get('name');
    const place = name ? (await findPlaces(context, name, 'en', point, 5))[0] : await nearestPlace(context, point, 'en');
    if (!place?.name || distanceKm(point, place.latitude, place.longitude) > 5) return noView();
    // Cache by public catalog entry. Do not retain the visitor's request URL.
    const cache = globalThis.caches?.default;
    const id = [place.countryCode, place.name, place.latitude, place.longitude].map(encodeURIComponent).join('/');
    const key = new Request(new URL('/__place-view/v4/' + id, context.request.url));
    let result = await cache?.match(key).catch(() => undefined);
    if (!result) {
      result = await fetchPlaceView(place, controller.signal) || noView();
      result.headers.set('Cache-Control', 'public, max-age=' + (result.status === 200 ? 86400 : 3600));
      if (cache && context.waitUntil) context.waitUntil(cache.put(key, result.clone()).catch(() => {}));
    }
    if (result.status !== 200) return noView();
    return new Response(result.body, { headers: {
      'Content-Type': result.headers.get('Content-Type'), 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
    } });
  } catch {
    // No image, timeout or provider failure must never block the forecast.
    return noView();
  } finally {
    clearTimeout(timer);
  }
}
