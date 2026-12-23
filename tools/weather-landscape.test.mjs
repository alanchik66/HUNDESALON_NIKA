import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fetchPlaceView } from '../functions/_lib/weather-landscape.js';
import { calculateSolarDay, solarLightingPosition, solarPosition, solarSkyBackdrop } from '../assets/js/weather-solar-time.js';
import { facadeLamps, localView, panoramaFrame, photoFrame, windowRows } from '../assets/js/weather-landscape.js';
import { onRequest } from '../functions/api/weather.js';

const town = { name: 'Hamm', latitude: 51.6803, longitude: 7.8209, countryCode: 'DE' };

function fixture(t, { title = 'Rathaus.jpg', artist = '<a href="/abc">Example</a>', lat = 51.681, license = 'CC BY-SA 4.0', host = 'thumb.wikimedia.org', rights = 'https://creativecommons.org/licenses/by-sa/4.0/' } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    calls.push(url);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers.Cookie, undefined);
    assert.ok(!url.href.includes('51.68') && !url.href.includes('7.82'));
    switch (url.hostname) {
      case 'en.wikipedia.org':
      case 'de.wikipedia.org':
        return Response.json({ query: { pages: [{ ns: 0, pageprops: { wikibase_item: 'Q2880' },
          coordinates: [{ lat, lon: 7.8191 }] }] } });
      case 'www.wikidata.org':
        assert.equal(url.searchParams.get('entity'), 'Q2880');
        return Response.json({ claims: { P18: [{ mainsnak: { datavalue: { value: title } } }] } });
      case 'commons.wikimedia.org':
        return Response.json({ query: { pages: [{ title: 'File:' + title, imageinfo: [{
          thumburl: 'https://' + host + '/wikipedia/commons/thumb/f/f0/Rathaus.jpg/960px-Rathaus.jpg?campaign=ignored',
          width: 2000, height: 1200, mime: 'image/jpeg',
          extmetadata: { LicenseShortName: { value: license }, Artist: { value: artist },
            LicenseUrl: { value: rights } },
        }] }] } });
      case 'thumb.wikimedia.org':
        assert.equal(url.search, '');
        return new Response(new Uint8Array([255, 216, 255, 0, 0]), { headers: { 'Content-Type': 'image/jpeg' } });
      default:
        throw Error('Unexpected image host');
    }
  });
  return calls;
}

test('local skylines match the right places, including Stötteritz, and ship with the original proportions', async () => {
  for (const [name, lat, lon, key] of [
    ['Leipzig - Stötteritz', 51.32, 12.43, 'leipzig'], ['Stötteritz', 51.32, 12.43, 'leipzig'],
    ['Mitte', 52.52, 13.405, 'berlin'], ['Мітте', 52.52, 13.41, 'berlin'],
    ['Берлін', 52.52, 13.41, 'berlin'], ['Dresden', 51.05, 13.74, 'dresden'],
  ]) {
    const view = localView({ name, lat, lon });
    assert.equal(view.key, key);
    assert.ok(view.credit && view.license && view.outline);
    const image = await readFile(new URL('../assets/images/weather/views/' + key + '-v1.jpg', import.meta.url));
    assert.equal(image.readUInt16BE(0), 0xffd8);
  }
  assert.equal(localView({ name: 'Kreuzberg', region: 'State of Berlin', lat: 52.49, lon: 13.4 }).key, 'berlin');
  assert.equal(localView({ name: 'Mitte', lat: 52.37, lon: 9.73 }), undefined);
  assert.equal(localView({ name: 'Potsdam', region: 'Brandenburg', lat: 52.4, lon: 13.06 }), undefined);
  assert.equal(localView({ name: 'Berlin', lat: 44.47, lon: -71.19 }), undefined);
  assert.equal(localView({ name: 'Grimma', lat: 51.34, lon: 12.37 }), undefined);
});

test('the panorama clips the celestial layer at the same ridge and scrolls with the sky', async () => {
  const source = await readFile(new URL('../assets/js/weather-landscape.js', import.meta.url), 'utf8');
  assert.match(source, /\.weather-orb-stack--dropdown\s*\{[^}]*clip-path: inset\([^;]*--weather-landmark-height/);
  const shell = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source + shell, /--weather-dropdown-scene-scroll|weather-header-dropdown\.is-scrolling/);
  assert.match(source, /\.weather-sky-backdrop\s*\{\s*min-height: var\(--weather-content-depth/);
  assert.match(source, /\.weather-horizon\s*\{[^}]*min-height: max\(var\(--weather-content-depth/);
  assert.match(source, /observer\.observe\(body\)/);
  assert.match(source, /removeProperty\('--weather-content-depth'\)/);
});

test('city light stays on the ground after the warm sky fades at civil dusk', async () => {
  for (const hourAngleDeg of [-90, 90]) {
    const sky = elevationDeg => solarSkyBackdrop({ elevationDeg, hourAngleDeg, azimuthDeg: 270 });
    assert.ok(sky(-1).twilight.strength > sky(-3).twilight.strength);
    assert.ok(sky(-3).twilight.strength > sky(-5).twilight.strength);
    assert.ok(sky(-5.99).twilight.strength < .001);
    for (const elevation of [-6, -9, -12, -18, -35]) {
      const palette = sky(elevation);
      assert.equal(palette.twilight, null);
      assert.equal(palette.daylight, 0);
      assert.equal(palette.cityWindows, 1);
      assert.equal(palette.cityLight, 1);
      const [red, green, blue] = palette.bottom.split(' ').map(Number);
      assert.ok(blue > green && green > red);
    }
  }
  const source = await readFile(new URL('../assets/js/weather-landscape.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\.weather-horizon[^\n{]*::before|layout\.roofs|cityLights\(null/);
  assert.match(source, /layer\.dataset\.state = view \? 'photo' : 'sky'/);
  assert.doesNotMatch(source, /\[data-state="photo"\][^\n]*[\s\S]{0,80}--weather-view-space/);
});

test('the full skyline and foreground fit between readings and hours at phone and desktop widths', () => {
  for (const [name, lat, lon, photoHeight] of [
    ['Leipzig', 51.34, 12.37, 854], ['Berlin', 52.52, 13.41, 854], ['Dresden', 51.05, 13.74, 288],
  ]) {
    const view = localView({ name, lat, lon });
    const skyline = view.outline.split(' ').map(point => Number(point.split(',')[1]));
    for (const width of [288, 343, 498, 618]) {
      const { ridge, height } = panoramaFrame(width, view);
      const project = y => ridge + (y - photoHeight * view.ridge / 100) * width / 1280;
      assert.ok(project(Math.min(...skyline)) >= 8, name + ' spire clears the readings');
      assert.ok(project(Math.max(...skyline)) < height, name + ' roofs clear the hourly strip');
      assert.ok(height <= project(photoHeight), name + ' has no blank space below the photo');
    }
  }
  assert.ok(panoramaFrame(343).height > panoramaFrame(343).ridge);
});

test('roof masks fit the actual Commons photos without moving the strip after load', () => {
  for (const [title, height] of [
    ['Stadtbild Köln (50MP).jpg', 698], ['Hamburg view St. Nikolai.jpg', 635],
    ['Blick vom Kaiserdom über Frankfurt zur Skyline.jpg', 423], ['Markkleeberg Rathaus.jpg', 723],
  ]) {
    const frame = photoFrame(title, 960, height);
    assert.ok(frame);
    assert.equal(photoFrame(title, 1920, height * 2), frame);
    assert.equal(photoFrame(title, 960, height - 20), null);
    for (const [x, y] of [...frame.pools, ...frame.lamps]) {
      assert.ok(x >= 0 && x < 960 && y >= 0 && y < height);
    }
    for (const [x, y, cols, floors, dx, dy, w, h, slope = 0] of frame.rows) {
      assert.ok(x >= 0 && x + dx * (cols - 1) + w <= 960);
      assert.ok(y + Math.min(0, slope * (cols - 1)) >= 0);
      assert.ok(y + dy * (floors - 1) + h + Math.max(0, slope * (cols - 1)) <= height);
    }
    const roofs = frame.outline.split(' ').map(point => Number(point.split(',')[1]));
    for (const width of [288, 343, 498, 618]) {
      const area = panoramaFrame(width);
      const project = y => area.ridge + (y - frame.ridge) * width / 960;
      assert.ok(project(Math.min(...roofs)) >= 8, title);
      assert.ok(project(Math.max(...roofs)) < area.height, title);
      assert.ok(area.height <= project(height), title);
    }
  }
  assert.equal(photoFrame('Another photo of Köln.jpg', 960, 698), null);
});

test('coordinates, article, image rights and photographer must agree before the JPEG is delivered', async t => {
  const calls = fixture(t);
  const response = await fetchPlaceView(town);
  const form = await response.formData();
  assert.equal(calls.length, 4);
  assert.deepEqual(JSON.parse(form.get('credit')), { title: 'Rathaus.jpg', credit: 'Example',
    license: 'CC BY-SA 4.0', link: 'https://creativecommons.org/licenses/by-sa/4.0/' });
  assert.equal(form.get('image').type, 'image/jpeg');
});

test('Commons author credits decode a single layer of HTML entities', async t => {
  fixture(t, { artist: '<a>A &amp; B&nbsp;&quot;D&#39;Art&quot;</a> &amp;quot; &amp;#39; &amp;amp;' });
  const form = await (await fetchPlaceView(town)).formData();
  assert.equal(JSON.parse(form.get('credit')).credit, `A & B "D'Art" &quot; &#39; &amp;`);
});

for (const [name, options, count] of [
  ['different place of the same name', { lat: 53.55 }, 2],
  ['a collage instead of a single view', { title: 'Hamm montage.jpg' }, 3],
  ['a location map', { title: 'Map of Hamm.jpg' }, 3],
  ['wrong license URL', { rights: 'https://creativecommons.org.example.org/licenses/by-sa/4.0/' }, 3],
  ['unapproved license', { license: 'CC BY-NC 4.0' }, 3],
  ['untrusted thumbnail host', { host: 'thumb.wikimedia.org.example.com' }, 3],
]) {
  test('no photo for ' + name, async t => {
    const calls = fixture(t, options);
    assert.equal(await fetchPlaceView(town), null);
    assert.equal(calls.length, count);
  });
}

test('invalid coordinates or unrelated search input never start external photo requests', async t => {
  const calls = fixture(t);
  for (const params of ['latitude=100&longitude=33', 'name=Berlin', 'latitude=10&longitude=20']) {
    const request = new Request('https://site.test/api/weather?lookup=landscape&' + params);
    assert.equal((await onRequest({ request, env: {} })).status, 204);
  }
  assert.equal(calls.length, 0);
});

test('city selection checks the translated catalog name inside its cell instead of switching to the nearest district', async () => {
  const { findPlaces } = await import('../functions/_lib/weather-places.js');
  const point = { latitude: 48.14, longitude: 11.58 };
  const ctx = { request: new Request('https://site.test/api/weather'), env: { ASSETS: { fetch: async req => {
    const path = new URL(req.url).pathname;
    if (path.endsWith('.bin')) return new Response(null, { status: 404 });
    return new Response(await readFile(new URL('..' + path, import.meta.url)), {
      headers: { 'Content-Type': 'application/json' },
    });
  } } } };
  for (const spelling of ['Мюнхен', 'Munich', 'München']) {
    const matches = await findPlaces(ctx, spelling, 'en', point);
    assert.deepEqual(matches.map(match => match.name), ['Munich']);
  }
  assert.deepEqual(await findPlaces(ctx, 'Ham', 'en', town), []);
  assert.deepEqual(await findPlaces(ctx, 'Hamm', 'en', point), []);
  const nearby = { latitude: 51.27, longitude: 12.38 };
  assert.deepEqual(await findPlaces(ctx, 'Markkleeberg', 'en', nearby), []);
  assert.equal((await findPlaces(ctx, 'Markkleeberg', 'en', nearby, 5))[0].name, 'Markkleeberg');
  assert.deepEqual(await findPlaces(ctx, 'Markklee', 'en', nearby, 5), []);
  assert.deepEqual(await findPlaces(ctx, 'Leipzig', 'en', nearby, 5), []);
  const sameName = { ...ctx, env: { ASSETS: { fetch: async req => new URL(req.url).pathname.endsWith('.bin')
    ? new Response(null, { status: 404 })
    : Response.json([['Hamm', 51.28, 12.38, 'DE'], ['Hamm', 51.29, 12.38, 'DE']]) } } };
  assert.deepEqual(await findPlaces(sameName, 'Hamm', 'en', nearby, 5), []);
  assert.equal((await findPlaces(sameName, 'Hamm', 'en', { ...nearby, latitude: 51.29 }, 5))[0].latitude, 51.29);
});

test('a provider outage returns a neutral view without forwarding browser data or changing the forecast', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    calls.push([String(input), init.headers]);
    throw Error('Unavailable');
  });
  const request = new Request('https://site.test/api/weather?lookup=landscape&latitude=51.34&longitude=12.37', {
    headers: { Cookie: 'sample=private', Referer: 'https://site.test/ru/' },
  });
  const result = await onRequest({ request, env: {} });
  assert.equal(result.status, 204);
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].Cookie, undefined);
  assert.equal(calls[0][1].Referer, undefined);
  assert.ok(calls[0][0].includes('Leipzig'));
});

test('legacy Commons CC0 deed identifiers are linked over HTTPS', async t => {
  fixture(t, { license: 'CC0', rights: 'http://creativecommons.org/publicdomain/zero/1.0/deed.en' });
  const result = await fetchPlaceView(town);
  const form = await result.formData();
  assert.equal(JSON.parse(form.get('credit')).link, 'https://creativecommons.org/publicdomain/zero/1.0/');
});

test('city lighting follows local sunset and sunrise, including a calibrated weather timeline', () => {
  const lat = 51.319, lon = 12.4265;
  const minute = 60000;
  for (const date of ['2026-06-22', '2026-12-22']) {
    const { sunrise, sunset } = calculateSolarDay(date, 'Europe/Berlin', lat, lon);
    for (const shift of [0, 3 * minute]) {
      const timeline = shift ? { dayStart: sunrise + shift, dayEnd: sunset + shift } : null;
      const at = time => solarSkyBackdrop(solarLightingPosition(
        solarPosition(time + shift, lat, lon), time + shift, lat, lon, timeline)).cityLight;
      assert.equal(at(sunset - minute), 0);
      assert.ok(at(sunset + minute) > 0 && at(sunset + minute) < at(sunset + 25 * minute));
      assert.ok(at(sunrise - 25 * minute) > at(sunrise - minute) && at(sunrise - minute) > 0);
      assert.equal(at(sunrise + minute), 0);
    }
  }
});

test('interiors brighten before street lamps on either side of civil twilight worldwide', () => {
  for (const [zone, lat, lon] of [
    ['Europe/Berlin', 51.34, 12.37], ['Asia/Kathmandu', 27.72, 85.32], ['Pacific/Auckland', -36.85, 174.76],
    ['America/New_York', 40.71, -74.01], ['America/St_Johns', 47.56, -52.71], ['Africa/Nairobi', -1.29, 36.82],
    ['Australia/Adelaide', -34.93, 138.6], ['Pacific/Kiritimati', 1.87, -157.43],
  ]) {
    for (const date of ['2026-03-29', '2026-06-22', '2026-12-22']) {
      const day = calculateSolarDay(date, zone, lat, lon);
      const sample = t => solarSkyBackdrop(solarPosition(t, lat, lon));
      for (const [edge, step] of [[day.sunset, 60000], [day.sunrise, -60000]]) {
        const first = sample(edge - step);
        const middle = sample(edge + 8 * step);
        const dark = sample(edge + 55 * step);
        assert.equal(first.cityLight, 0, zone);
        assert.ok(first.cityWindows > 0 && first.cityWindows < middle.cityWindows, zone);
        assert.ok(middle.cityLight > 0 && middle.cityLight < dark.cityLight, zone);
        assert.equal(dark.cityWindows, 1, zone);
      }
    }
  }
});

test('polar day stays dark in the windows and polar winter can brighten even without a sunset', () => {
  for (const [month, light] of [['06', 0], ['12', 1]]) {
    for (let hour = 0; hour < 24; hour++) {
      const t = Date.parse('2026-' + month + '-22T00:00:00Z') + hour * 3600000;
      const scene = solarSkyBackdrop(solarPosition(t, 78.22, 15.65));
      assert.equal(scene.cityWindows, light);
      assert.equal(scene.cityLight, light);
    }
  }
  const pos = { elevationDeg: -2.5, hourAngleDeg: 90 };
  const clear = solarSkyBackdrop(pos, { starCloudCover: 0 });
  const cloudy = solarSkyBackdrop(pos, { starCloudCover: 1 });
  assert.ok(cloudy.cityLight > clear.cityLight && cloudy.cityWindows > clear.cityWindows);
});

test('automatic lamps stay on low facades and avoid duplicate points and empty landscapes', () => {
  assert.deepEqual(facadeLamps([], 800), []);
  const rows = [100, 430, 444, 680].map(y => [120, y, 1, 1, 0, 0, 8, 8]);
  assert.deepEqual(facadeLamps(rows, 800), [[124, 452]]);
  assert.equal(rows[0][1], 100);
});

test('street lights persist at solar midnight while fewer rooms are occupied, with fog attenuation', () => {
  const night = (hourAngleDeg, mode) => solarSkyBackdrop({ elevationDeg: -16, hourAngleDeg }, { mode });
  assert.equal(night(180).cityLight, 1);
  assert.equal(night(180).cityActivity, night(-180).cityActivity);
  assert.ok(night(180).cityActivity < night(116).cityActivity);
  assert.ok(night(-90).cityActivity > night(-180).cityActivity);
  assert.ok(night(180, 'fog').cityLight > 0 && night(180, 'fog').cityLight < night(180, 'rain').cityLight);
  assert.equal(solarSkyBackdrop({ elevationDeg: 8, hourAngleDeg: -180 }, { mode: 'fog' }).cityLight, 0);
});

test('unmapped views need a repeated row of bounded openings, never a blank scene or one dark patch', () => {
  const width = 64, height = 40;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(210);
  const mark = (x, y) => {
    for (let dy = 0; dy < 4; dy++) {
      const start = ((y + dy) * width + x) * 4;
      pixels.fill(52, start, start + 8);
    }
  };
  const rows = () => windowRows(pixels, width, height);
  assert.deepEqual(rows(), []);
  for (const x of [8, 15, 22]) mark(x, 2);
  mark(8, 20);
  assert.deepEqual(rows(), []);
  mark(15, 20);
  mark(22, 20);
  assert.deepEqual(rows().map(([x, y]) => [x, y]), [[160, 400], [300, 400], [440, 400]]);
});
