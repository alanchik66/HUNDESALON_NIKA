import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { parse } from 'espree';
import sharp from 'sharp';

function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (predicate(node)) return node;
  for (const [key, value] of Object.entries(node)) if (key !== 'range') {
    for (const child of Array.isArray(value) ? value : [value]) { const found = find(child, predicate); if (found) return found; }
  }
}

test('native forecast text and weather art update on a second city render with identical date keys', { timeout: 20000 }, async () => {
  const lists = {};
  for (const name of ['header-preview.mjs', 'header-dropdown.mjs', 'widget.mjs']) {
    const source = await readFile(new URL(`../3d-weather-codrops-main/src/${name}`, import.meta.url), 'utf8');
    const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true });
    const call = find(ast, node => node.type === 'CallExpression' && node.arguments[1]?.type === 'ObjectExpression' && node.arguments[1].properties.some(property => property.key?.name === 'className' && property.value.type === 'TemplateLiteral' && property.value.quasis[0]?.value.cooked === 'weather-header-dropdown__forecast-list'));
    assert.ok(call, name); lists[name] = source.slice(...call.range);
  }
  const shell = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const normalize = shell.match(/  function normalizeHeaderWeatherCelsiusUnits\([^]*?\n  \}/)?.[0];
  assert.ok(normalize);
  const resources = new Map(await Promise.all(['react-vendor-DdSZTPSL.mjs', 'rolldown-runtime-CwX0HnDi.mjs'].map(async name => [`/${name}`, await readFile(new URL(`../3d-weather-codrops-main/dist-widget/${name}`, import.meta.url))])));
  resources.set('/weather-lifecycle.mjs', await readFile(new URL('../3d-weather-codrops-main/src/weather-lifecycle.mjs', import.meta.url)));
  resources.set('/weather-forecast-tile-scenes.js', await readFile(new URL('../assets/js/weather-forecast-tile-scenes.js', import.meta.url)));
  const server = createServer((request, response) => {
    if (request.url === '/') { response.setHeader('Content-Type', 'text/html'); response.end('<!doctype html><main></main>'); return; }
    const source = resources.get(request.url);
    response.statusCode = source ? 200 : 404;
    const extension = request.url.split('?')[0].split('.').pop();
    response.setHeader('Content-Type', { png: 'image/png', webp: 'image/webp' }[extension] || 'text/javascript');
    response.end(source || '');
  });
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ deviceScaleFactor: 3 }); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const results = await page.evaluate(async ({ lists, normalize }) => {
      const runtime = await import('/react-vendor-DdSZTPSL.mjs'), jsxRuntime = runtime.n(), ReactDOM = runtime.t();
      const { forecastTileSceneProps, renderWeatherForecastTile, forecastSlotForPeriod } = await import('/weather-lifecycle.mjs');
      const normalizeUnits = new Function('HEADER_WEATHER_CELSIUS_SUFFIX', 'lockHeaderWeatherMainTemperatureTypography', `${normalize};return normalizeHeaderWeatherCelsiusUnits;`)('°C', () => false);
      const dates = ['2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10'];
      const days = (pairs, city) => pairs.map(([max, min, code], index) => ({
        date: dates[index], available: true,
        day: { maxtemp_c: max, mintemp_c: min, condition: { code, text: `${city} condition${index}` },
          avgcloud: 20 + index * 10, maxwind_kph: (city === 'Tokyo' ? 16 : 8) + index,
          wind_degree: 120 + index * 10, totalprecip_mm: code === 1183 ? 5 : 0 },
      }));
      const first = days([[16, 14, 1000], [17, 11, 1003], [17, 12, 1006], [20, 12, 1273]], 'Sydney');
      const second = days([[11.8, 10, 1009], [15.8, 9.1, 1183], [10.5, 7.9, 1135], [14.1, 8.1, 1210]], 'Tokyo');
      const results = [];
      for (const [name, source] of Object.entries(lists)) {
        const build = new Function('ae', 'd', 'B', 'V', 'U', 'u', 'formatForecastDate', 'translateCondition', 'jsxRuntime',
          'forecastSlotForPeriod', 'renderWeatherForecastTile', 'forecastPeriods', 'setForecastPeriods', 'forecastTilesRef', 'panelSceneReady', `return (${source});`);
        const element = (days, selected) => build(days, { current: { temp_c: days[0].day.maxtemp_c } }, selected,
          () => {}, { now: 'Now' }, 'en', date => date, condition => condition.text, jsxRuntime,
          forecastSlotForPeriod, renderWeatherForecastTile, {}, () => {}, null, true);
        const mount = document.createElement('div'); document.querySelector('main').append(mount);
        const root = ReactDOM.createRoot(mount);
        root.render(element(first, null)); await new Promise(resolve => setTimeout(resolve, 50));
        const cards = () => [...mount.querySelectorAll('[data-forecast-date]')];
        const temperatureNodes = card => [...card.parentElement.querySelectorAll('[data-forecast-period-choice] strong')];
        const temperatureText = card => temperatureNodes(card).map(node => node.textContent).join(' / ');
        const original = cards().map(card => ({ card, text: temperatureNodes(card).flatMap(node => [...node.childNodes]),
          date: card.querySelector('span'), condition: card.querySelector('em'), art: card.querySelector('canvas') }));
        const initialArt = cards().map(card => card.dataset.forecastWeather);
        normalizeUnits({ shadowRoot: mount });
        root.render(element(second, 1)); await new Promise(resolve => setTimeout(resolve, 50));
        const output = { name, temperatures: cards().map(temperatureText), dates: cards().map(card => card.querySelector('span').textContent), conditions: cards().map(card => card.querySelector('em').textContent),
          sameCards: cards().every((card, index) => card === original[index].card), connectedText: original.every(item => item.text.every(node => node.isConnected)), connectedSiblings: original.every(item => item.date.isConnected && item.condition.isConnected) };
        normalizeUnits({ shadowRoot: mount });
        output.initialArt = initialArt;
        output.updatedArt = cards().map(card => card.dataset.forecastWeather);
        output.precipitationForms = days([[16, 14, 1153], [17, 11, 1204], [17, 12, 1237], [20, 12, 1279]], 'Test')
          .map(slot => forecastTileSceneProps(slot)['data-forecast-precipitation-form']);
        output.decorative = cards().every(card => card.querySelector('canvas.weather-header-dropdown__forecast-art')?.getAttribute('aria-hidden') === 'true');
        output.sameCanvases = cards().every((card, index) => card.querySelector('canvas') === original[index].art);
        output.dailyInputs = cards().map(({ dataset }) => [dataset.forecastWind, dataset.forecastDirection,
          dataset.forecastCloud, dataset.forecastPrecipitation].map(Number));
        output.pressed = cards().map(card => card.getAttribute('aria-pressed'));
        output.temperaturesAfterSecondStyle = cards().map(temperatureText);
        results.push(output); root.unmount();
      }
      return results;
    }, { lists, normalize });
    assert.deepEqual(errors, []);
    for (const result of results) {
      assert.deepEqual(result.temperatures, ['12°C / 10°C', '16°C / 9°C', '11°C / 8°C', '14°C / 8°C'], result.name);
      assert.deepEqual(result.temperaturesAfterSecondStyle, result.temperatures, result.name);
      assert.deepEqual(result.dates, ['2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10']);
      assert.deepEqual(result.conditions, ['Tokyo condition0', 'Tokyo condition1', 'Tokyo condition2', 'Tokyo condition3']);
      assert.deepEqual(result.initialArt, ['clear', 'partly-cloudy', 'cloudy', 'storm']);
      assert.deepEqual(result.updatedArt, ['overcast', 'rain', 'fog', 'snow']);
      assert.deepEqual(result.precipitationForms, ['drizzle', 'sleet', 'hail', 'snow']);
      assert.deepEqual(result.pressed, ['false', 'true', 'false', 'false']);
      assert.ok(result.decorative && result.sameCanvases);
      assert.deepEqual(result.dailyInputs, [[16, 120, 20, 0], [17, 130, 30, 5], [18, 140, 40, 0], [19, 150, 50, 0]]);
      assert.ok(result.sameCards && result.connectedText && result.connectedSiblings, result.name);
    }

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(async () => {
      const { FORECAST_TILE_STYLES } = await import('/weather-lifecycle.mjs');
      const { mountForecastTileScenes } = await import('/weather-forecast-tile-scenes.js');
      document.head.append(Object.assign(document.createElement('style'), { textContent: FORECAST_TILE_STYLES }));
      const list = document.querySelector('main');
      list.innerHTML = '<button class="weather-header-dropdown__forecast-pill" data-forecast-date="2026-11-07" data-forecast-weather="rain">' +
        '<canvas class="weather-header-dropdown__forecast-art"></canvas><span>Rain</span></button>';
      list.firstElementChild.style.width = '160px';
      list.firstElementChild.style.background = '#28475b';
      // Exercise WebKit-style delayed intersection delivery with no Canvas renderer.
      window.IntersectionObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
      mountForecastTileScenes(list);
    });
    const dropSelector = '.weather-forecast-rain[data-forecast-rain-active] .weather-forecast-rain__drop';
    const firstDrop = page.locator(dropSelector).first();
    await firstDrop.waitFor();
    const firstTime = await firstDrop.evaluate(drop => drop.getAnimations()[0].currentTime);
    await page.waitForFunction(({ dropSelector, firstTime }) =>
      document.querySelector(dropSelector)?.getAnimations()[0]?.currentTime > firstTime + 100,
    { dropSelector, firstTime });
    assert.equal(await firstDrop.evaluate(drop => getComputedStyle(drop).animationPlayState), 'running');
    const strokes = await page.locator(dropSelector).evaluateAll(drops => drops.map(drop => ({
      width: parseFloat(drop.style.getPropertyValue('--drop-width')),
      length: parseFloat(drop.style.getPropertyValue('--drop-length')),
      head: parseFloat(drop.style.getPropertyValue('--drop-head')),
      duration: parseFloat(drop.style.getPropertyValue('--drop-duration')),
      shape: getComputedStyle(drop.firstElementChild).backgroundImage,
    })));
    assert.ok(strokes.length > 10);
    assert.ok(strokes.every(({ width, length, head, shape }) => width >= .59 && width <= 1.15 &&
      length >= 3.4 && length <= 6.6 && head < length / 2 &&
      shape.includes('radial-gradient') && shape.includes('linear-gradient')),
    'each thin stroke has a small translucent head and a short tapered tail');
    const nearest = strokes.reduce((front, stroke) => stroke.width > front.width ? stroke : front);
    const farthest = strokes.reduce((back, stroke) => stroke.width < back.width ? stroke : back);
    assert.ok(nearest.length > farthest.length && nearest.duration < farthest.duration, 'nearer rain falls faster');
    assert.equal(await page.locator('canvas[data-forecast-scene="ready"]').count(), 0);
    const rainCard = page.locator('button[data-forecast-date]');
    const rainLayer = page.locator('.weather-forecast-rain');
    const ongoingRain = await rainLayer.elementHandle();
    const beforeNight = await firstDrop.evaluate(drop => drop.getAnimations()[0].currentTime);
    await rainCard.evaluate(card => { card.dataset.forecastPeriod = 'night'; });
    await page.waitForFunction(({ dropSelector, beforeNight }) =>
      document.querySelector(dropSelector)?.getAnimations()[0]?.currentTime > beforeNight + 100,
    { dropSelector, beforeNight });
    assert.equal(await rainLayer.evaluate((layer, previous) => layer === previous, ongoingRain), true,
      'switching to night keeps the running precipitation layer');
    await ongoingRain.dispose();
    const before = await rainCard.screenshot();
    await rainLayer.evaluate(layer => { layer.style.visibility = 'hidden'; });
    const after = await rainCard.screenshot();
    const [painted, hidden] = await Promise.all([before, after].map(frame => sharp(frame).removeAlpha().raw().toBuffer()));
    let visibleRainPixels = 0;
    for (let index = 0; index < painted.length; index += 3) {
      if (Math.abs(painted[index + 2] - hidden[index + 2]) > 15) visibleRainPixels += 1;
    }
    assert.ok(visibleRainPixels > 12, 'rain must contribute to the visible card pixels');
    await rainCard.evaluate(card => { card.dataset.forecastWeather = 'clear'; });
    await page.locator('.weather-forecast-rain').waitFor({ state: 'detached' });

    const assets = '../assets/';
    for (const [url, path] of [
      ['/weather-forecast-tile-renderer.js?optics', 'js/weather-forecast-tile-renderer.js'],
      ['/weather-cloud-motion.js?optics', 'js/weather-cloud-motion.js'],
      ['/weather-forecast-night.js?optics', 'js/weather-forecast-night.js'],
      ['/weather-forecast-lightning.js?optics', 'js/weather-forecast-lightning.js'],
      ['/assets/images/weather/cloud-cumulus-hd.webp?optics', 'images/weather/cloud-cumulus-hd.webp'],
      ['/assets/images/weather/cloud-deck-hd.webp?optics', 'images/weather/cloud-deck-hd.webp'],
      ['/actual-rain-glass.js', 'js/weather-rain-glass.js'],
      ['/assets/images/weather/cloud-9225a9f1.png?optics', 'images/weather/cloud-9225a9f1.png'],
      ['/assets/images/weather/forecast-sun.png?optics', 'images/weather/forecast-sun.png'],
      ['/header-weather-moon-scene.js?optics', 'js/header-weather-moon-scene.js'],
      ['/header-weather-moon-work.js?optics', 'js/header-weather-moon-work.js'],
      ['/weather-lunar-time.js?optics', 'js/weather-lunar-time.js'],
      ['/weather-solar-time.js?optics', 'js/weather-solar-time.js'],
      ['/images/weather/moon-albedo.webp?optics', 'images/weather/moon-albedo.webp'],
      ['/images/weather/moon-height.png?optics', 'images/weather/moon-height.png'],
    ]) resources.set(url, await readFile(new URL(assets + path, import.meta.url)));
    resources.set('/weather-rain-glass.js?optics', `
      import { paintRainGlass as paint } from '/actual-rain-glass.js';
      export function paintRainGlass(context, width, height, time, options) {
        const { a, d } = context.getTransform();
        globalThis.glassCalls.push({ width, height, a, d, time, ...options });
        paint(context, width, height, time, options);
      }
    `);
    const optics = await page.evaluate(async () => {
      globalThis.glassCalls = [];
      const { createForecastTileRenderer } = await import('/weather-forecast-tile-renderer.js?optics');
      let notifyArtwork;
      const artworkReady = new Promise(resolve => { notifyArtwork = resolve; });
      const renderer = await createForecastTileRenderer(document, notifyArtwork);
      const kinds = [['rain'], ['rain', 'drizzle'], ['snow', 'sleet'], ['clear'], ['storm', 'hail'], ['snow']];
      const drawn = kinds.map(([kind, precipitationForm], seed) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 245, height: 140 });
        const tile = { canvas, cssWidth: 140, cssHeight: 80, kind, precipitationForm, seed, precipitation: 6 };
        return renderer.render(tile, 0) && renderer.render(tile, .06, true);
      });
      const glass = globalThis.glassCalls.slice();
      const canvas = Object.assign(document.createElement('canvas'), { width: 245, height: 140 });
      const clearTile = { canvas, cssWidth: 140, cssHeight: 80, kind: 'clear', seed: 8 };
      const pixel = (x, y) => [...canvas.getContext('2d').getImageData(Math.round(x * canvas.width),
        Math.round(y * canvas.height), 1, 1).data];
      const orbPixels = () => canvas.getContext('2d').getImageData(158, 0, 40, 121).data;
      const distinctPixels = (first, second) => first.reduce((total, value, index) =>
        index % 4 === 0 && Math.abs(value - second[index]) > 25 ? total + 1 : total, 0);
      renderer.render(clearTile, 0, true);
      const sun = pixel(.73, .44);
      clearTile.period = 'night';
      renderer.render(clearTile, 0, true);
      const emptyNight = orbPixels(), nightFormerSun = pixel(.73, .44);
      clearTile.lunarContext = [Date.parse('2026-12-20T23:00:00Z'), 51.68, 7.82].join(',');
      renderer.render(clearTile, 0, true);
      await artworkReady;
      renderer.render(clearTile, 0, true);
      const firstMoon = orbPixels();
      clearTile.lunarContext = [Date.parse('2026-12-25T23:00:00Z'), 51.68, 7.82].join(',');
      renderer.render(clearTile, 0, true);
      const secondMoon = orbPixels();
      clearTile.lunarContext = [Date.parse('2026-12-04T23:00:00Z'), 51.68, 7.82].join(',');
      renderer.render(clearTile, 0, true);
      const moonBelow = orbPixels();
      clearTile.period = 'day';
      renderer.render(clearTile, 0, true);
      const restoredSun = pixel(.73, .44);

      const rainTile = { ...clearTile, kind: 'rain', seed: 9, precipitation: 6 };
      renderer.render(rainTile, 0, true);
      const rainDay = pixel(.65, .34);
      rainTile.period = 'night';
      renderer.render(rainTile, .1, true);
      const rainNight = pixel(.65, .34);
      const repeated = [8, 9, 10, 11].map(day => {
        let seed = 2166136261;
        for (const digit of '2026-12-' + String(day).padStart(2, '0')) seed = Math.imul(seed ^ digit.charCodeAt(0), 16777619);
        return { canvas: Object.assign(document.createElement('canvas'), { width: 168, height: 110 }),
          kind: 'rain', cover: 87, windSpeed: 14, windDirection: 245, precipitation: 5, seed: seed >>> 0 };
      });
      const cloudPixels = tile => tile.canvas.getContext('2d').getImageData(0, 8, 168, 70).data;
      repeated.forEach(tile => renderer.render(tile, 0));
      const firstCloudFrames = repeated.map(cloudPixels);
      const layouts = new Set(repeated.map(tile => tile.canvas.toDataURL())).size;
      for (let frame = 1; frame <= 180; frame++) repeated.forEach(tile => renderer.render(tile, frame / 30));
      const movedClouds = repeated.filter((tile, index) => distinctPixels(firstCloudFrames[index], cloudPixels(tile)) > 20).length;
      const gentleTile = { ...repeated[0], canvas: Object.assign(document.createElement('canvas'), { width: 168, height: 110 }) };
      renderer.render(gentleTile, 0, true);
      const firstGentleFrame = gentleTile.canvas.toDataURL();
      renderer.render(gentleTile, 5, true);
      const reducedCloudsStill = gentleTile.canvas.toDataURL() === firstGentleFrame;
      renderer.dispose();
      return { drawn, glass, sun, nightFormerSun, restoredSun, rainDay, rainNight,
        moonPixels: distinctPixels(firstMoon, emptyNight), phaseChange: distinctPixels(firstMoon, secondMoon),
        belowHorizonPixels: distinctPixels(moonBelow, emptyNight), layouts, movedClouds, reducedCloudsStill,
        rainTimes: globalThis.glassCalls.slice(-2).map(frame => frame.time) };
    });
    assert.ok(optics.drawn.every(Boolean));
    assert.deepEqual(optics.glass.map(({ seed }) => seed), [0, 0, 1, 1, 2, 2], 'only liquid forecasts use the glass foreground');
    assert.ok(optics.glass.every(({ compact, strength, width, height, a, d }) =>
      compact && strength >= .3 && strength <= .55 && width === 140 && height === 80 && a === 1.75 && d === 1.75));
    assert.ok(optics.glass[1].time > optics.glass[0].time, 'glass still advances on the shared clock when sky decoration is held still');
    assert.ok(optics.sun[0] > 180 && Math.abs(optics.sun[0] - optics.sun[2]) < 22 && optics.sun[3] > 220,
      'day uses the detailed near-neutral solar frame');
    assert.ok(optics.moonPixels > 60 && optics.phaseChange > 35, 'night uses a textured, date-dependent lunar phase');
    assert.ok(optics.belowHorizonPixels < 12, 'a date with the moon below the horizon does not draw a disc');
    assert.equal(optics.layouts, 4, 'four equal rain forecasts use distinct cloud formations');
    assert.equal(optics.movedClouds, 4, 'all four cloud formations move visibly, independently of rain effects');
    assert.equal(optics.reducedCloudsStill, true, 'the sky stops in reduced-motion mode');
    assert.ok(optics.nightFormerSun[0] < optics.sun[0] - 50, 'night removes the daytime solar core');
    assert.deepEqual(optics.restoredSun, optics.sun, 'returning to day restores its original palette and sun');
    assert.ok(optics.rainNight[0] < optics.rainDay[0] && optics.rainNight[1] < optics.rainDay[1], 'rain darkens at night');
    assert.deepEqual(optics.rainTimes, [0, .1], 'a period toggle leaves the wet-glass clock running');

    resources.set('/weather-forecast-tile-scenes.js?optics', resources.get('/weather-forecast-tile-scenes.js'));
    await page.evaluate(async () => {
      const { mountForecastTileScenes } = await import('/weather-forecast-tile-scenes.js?optics');
      const sizing = document.createElement('section');
      sizing.id = 'forecast-sizing';
      for (const [id, weather, width, height] of [
        ['wet', 'rain', 160, 82], ['dry', 'overcast', 160, 82], ['wide-wet', 'rain', 440, 150], ['clear', 'clear', 160, 82],
      ]) {
        const card = document.createElement('button');
        card.id = id;
        card.className = 'weather-header-dropdown__forecast-pill';
        card.style.cssText = `display:block;width:${width}px;height:${height}px`;
        card.dataset.forecastDate = '2026-11-07';
        card.dataset.forecastWeather = weather;
        card.innerHTML = '<canvas class="weather-header-dropdown__forecast-art"></canvas>';
        sizing.append(card);
      }
      document.querySelector('main').replaceChildren(sizing);
      globalThis.disposeForecastSizing = mountForecastTileScenes(sizing);
    });
    await page.waitForFunction(() => document.querySelectorAll('#forecast-sizing canvas[data-forecast-scene="ready"]').length === 4);
    const sizes = await page.locator('#forecast-sizing canvas').evaluateAll(canvases => canvases.map(canvas => ({
      width: canvas.width, paintedArea: canvas.width * canvas.height, clientWidth: canvas.clientWidth,
    })));
    assert.equal(sizes[0].width, sizes[0].clientWidth * 3);
    assert.equal(sizes[1].width, Math.round(sizes[1].clientWidth * 1.75));
    assert.ok(sizes[2].paintedArea <= 150_000 && sizes[2].width < sizes[2].clientWidth * 3);
    assert.equal(sizes[3].width, sizes[3].clientWidth * 3);
    const wetCanvas = await page.locator('#wet canvas').elementHandle();
    await page.locator('#wet').evaluate(card => { card.dataset.forecastWeather = 'overcast'; });
    await page.waitForFunction(canvas => canvas.isConnected && canvas.width === Math.round(canvas.clientWidth * 1.75), wetCanvas);
    await wetCanvas.dispose();
    await page.evaluate(() => globalThis.disposeForecastSizing());
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
});
