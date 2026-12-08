// All forecast canvases share one clock and one set of scene textures.
const FRAME_INTERVAL = 1000 / 30;
const GENTLE_FRAME_INTERVAL = 1000 / 15;
const DETAIL_CANVAS_PIXEL_CAP = 150_000;
const DETAILED_SKIES = new Set(['clear', 'partly-cloudy']);
const CARD = 'button[data-forecast-date][data-forecast-weather]';
const CANVAS = 'canvas.weather-header-dropdown__forecast-art';
const INPUT_ATTRIBUTES = [
  'data-forecast-date', 'data-forecast-weather', 'data-forecast-cloud', 'data-forecast-visibility',
  'data-forecast-wind', 'data-forecast-direction', 'data-forecast-precipitation', 'data-forecast-precipitation-form',
  'data-forecast-period', 'data-forecast-lunar-context',
];
const rendererUrl = new URL('./weather-forecast-tile-renderer.js', import.meta.url);
rendererUrl.search = new URL(import.meta.url).search;

function measuredNumber(value) {
  return value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
}

function dateSeed(date) {
  let seed = 2166136261;
  for (const digit of date) seed = Math.imul(seed ^ digit.charCodeAt(0), 16777619);
  return seed >>> 0;
}

function updateRain(card, tile) {
  const { kind, precipitationForm, windSpeed, windDirection, precipitation, seed } = tile;
  const form = precipitationForm ?? (kind === 'rain' || kind === 'storm' ? 'rain' : null);
  const liquid = form === 'rain' || form === 'drizzle' || form === 'sleet';
  if (!liquid) {
    tile.rain?.remove();
    tile.rain = null;
    return;
  }
  const key = [form, windSpeed, windDirection, precipitation, seed].join(':');
  const previous = tile.rain?.parentNode === card ? tile.rain : null;
  if (previous?.dataset.forecastRain === key) return;

  const doc = card.ownerDocument;
  const layer = doc.createElement('span');
  layer.className = 'weather-forecast-rain';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.forecastRain = key;
  const wetness = precipitation === null ? .38 : Math.min(1, Math.sqrt(Math.max(0, precipitation) / 18));
  const fine = form === 'drizzle';
  const count = Math.round((fine ? 19 : form === 'sleet' ? 16 : 24) + 10 * wetness);
  const wind = -Math.sin((windDirection ?? 0) * Math.PI / 180) * Math.min(18, (windSpeed ?? 0) * .46);
  let state = seed;
  const sample = () => {
    state = Math.imul(1664525, state) + 1013904223 >>> 0;
    return state / 4294967296;
  };
  for (let index = 0; index < count; index += 1) {
    const drop = doc.createElement('span');
    const shape = doc.createElement('span');
    shape.className = 'weather-forecast-rain__shape';
    // Interleave depths so the smaller set in reduced motion still has near and far drops.
    const depth = (index % 4 + sample()) / 4;
    const width = fine ? .49 + .34 * depth : .59 + .56 * depth;
    const length = fine ? 2.8 + 1.8 * depth : 3.4 + 3.2 * depth;
    const head = fine ? 1 + .55 * depth : 1.18 + .78 * depth;
    const duration = (fine ? 1060 : 810) - depth * (fine ? 300 : 350) + sample() * 145;
    const drift = wind * (.48 + depth * .52) + (sample() - .5) * 4.2;
    drop.className = 'weather-forecast-rain__drop';
    drop.style.cssText = [
      `--drop-x:${(100 * sample()).toFixed(2)}%`,
      `--drop-origin:${(25 + 21 * sample()).toFixed(2)}%`,
      `--drop-width:${width.toFixed(2)}px`,
      `--drop-length:${length.toFixed(2)}px`,
      `--drop-head:${head.toFixed(2)}px`,
      `--drop-duration:${Math.round(duration)}ms`,
      `--drop-phase:${Math.round(-duration * sample())}ms`,
      `--drop-drift:${drift.toFixed(2)}px`,
      `--drop-slant:${(-Math.atan2(drift, 66) * 180 / Math.PI).toFixed(2)}deg`,
      `--drop-opacity:${(.46 + depth * .44).toFixed(2)}`,
    ].join(';');
    drop.append(shape);
    layer.append(drop);
  }
  if (previous) previous.replaceWith(layer);
  else card.append(layer);
  tile.rain = layer;
}

export function mountForecastTileScenes(list) {
  const document = list.ownerDocument;
  const view = document.defaultView;
  if (!view) return () => {};
  const tiles = new Map();
  const scrollport = list.closest('.weather-header-dropdown');
  const viewport = view.visualViewport;
  const reducedMotion = view.matchMedia('(prefers-reduced-motion: reduce)');
  let renderer, disposed = false, frame = 0, visibilityFrame = 0, lastPaint = null, elapsed = 0, needsPaint = true;

  const canRender = () => !disposed && renderer && !document.hidden && list.isConnected &&
    [...tiles.values()].some(tile => tile.visible && !tile.paintFailed);

  const hasVisibleRain = () => [...tiles.values()].some(tile => tile.visible && !tile.paintFailed && tile.rain);

  function schedule() {
    if (!frame && canRender() && (!reducedMotion.matches || needsPaint || hasVisibleRain())) {
      frame = view.requestAnimationFrame(paint);
    }
  }

  function pause() {
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    lastPaint = null;
  }

  function paint(now) {
    frame = 0;
    if (!canRender()) { pause(); return; }
    const gentle = reducedMotion.matches;
    const frameInterval = gentle ? GENTLE_FRAME_INTERVAL : FRAME_INTERVAL;
    if (needsPaint || lastPaint === null || now - lastPaint >= frameInterval - 1) {
      if (lastPaint !== null) elapsed += Math.min(120, now - lastPaint) / 1000 * (gentle ? .38 : 1);
      const redraw = needsPaint;
      lastPaint = now;
      needsPaint = false;
      for (const tile of tiles.values()) {
        if (!tile.visible || tile.paintFailed || gentle && !redraw && !tile.rain) continue;
        if (tile.resize) {
          const cssWidth = tile.canvas.clientWidth, cssHeight = tile.canvas.clientHeight;
          if (!cssWidth || !cssHeight) continue;
          const nativeDpr = view.devicePixelRatio || 1;
          const detailed = tile.rain || DETAILED_SKIES.has(tile.kind);
          const dpr = detailed
            ? Math.min(3, nativeDpr, Math.sqrt(DETAIL_CANVAS_PIXEL_CAP / (cssWidth * cssHeight)))
            : Math.min(1.75, nativeDpr);
          const width = detailed ? Math.floor(cssWidth * dpr) : Math.round(cssWidth * dpr);
          const height = detailed ? Math.floor(cssHeight * dpr) : Math.round(cssHeight * dpr);
          if (tile.canvas.width !== width) tile.canvas.width = width;
          if (tile.canvas.height !== height) tile.canvas.height = height;
          tile.cssWidth = cssWidth;
          tile.cssHeight = cssHeight;
          tile.resize = false;
        }
        try {
          if (renderer.render(tile, elapsed, gentle) && tile.canvas.dataset.forecastScene !== 'ready') {
            tile.canvas.dataset.forecastScene = 'ready';
          }
        } catch { // A damaged canvas must not freeze the other forecast days.
          tile.paintFailed = true;
          delete tile.canvas.dataset.forecastScene;
        }
      }
    }
    schedule();
  }

  function updateMotion() {
    for (const tile of tiles.values()) {
      tile.rain?.toggleAttribute('data-forecast-rain-active', tile.visible && !document.hidden);
    }
    if (!canRender() || reducedMotion.matches && !hasVisibleRain()) pause();
    needsPaint = true;
    schedule();
  }

  function measureVisibility() {
    visibilityFrame = 0;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportRight = viewportLeft + (viewport?.width ?? view.innerWidth);
    const viewportBottom = viewportTop + (viewport?.height ?? view.innerHeight);
    const clip = scrollport?.getBoundingClientRect();
    const left = Math.max(viewportLeft, clip?.left ?? viewportLeft);
    const right = Math.min(viewportRight, clip?.right ?? viewportRight);
    const top = Math.max(viewportTop, clip?.top ?? viewportTop);
    const bottom = Math.min(viewportBottom, clip?.bottom ?? viewportBottom);
    for (const [card, tile] of tiles) {
      const rect = card.getBoundingClientRect();
      tile.visible = Math.min(rect.right, right) - Math.max(rect.left, left) > 1 &&
        Math.min(rect.bottom, bottom) - Math.max(rect.top, top) > 1;
    }
    updateMotion();
  }

  function scheduleVisibility() {
    if (!disposed && !visibilityFrame) visibilityFrame = view.requestAnimationFrame(measureVisibility);
  }

  function onDocumentVisibility() {
    updateMotion();
    scheduleVisibility();
  }

  // Scroll and resize are sufficient even when WebKit delays intersection notifications.
  const visibility = view.IntersectionObserver ? new view.IntersectionObserver(scheduleVisibility) : null;

  const resize = view.ResizeObserver ? new view.ResizeObserver(() => {
    for (const tile of tiles.values()) tile.resize = true;
    needsPaint = true;
    scheduleVisibility();
  }) : null;

  function updateTiles() {
    const active = new Map([...list.querySelectorAll(CARD)].map(card => [card, card.querySelector(CANVAS)]));
    for (const [card, tile] of tiles) {
      if (active.get(card) === tile.canvas) continue;
      visibility?.unobserve(card);
      resize?.unobserve(card);
      delete tile.canvas.dataset.forecastScene;
      tile.rain?.remove();
      tiles.delete(card);
    }
    for (const [card, canvas] of active) {
      if (!canvas) continue;
      let tile = tiles.get(card);
      if (!tile) {
        tile = { canvas, visible: false, resize: true };
        tiles.set(card, tile);
        visibility?.observe(card);
        resize?.observe(card);
      }
      const {
        forecastDate, forecastWeather, forecastCloud, forecastVisibility, forecastWind, forecastDirection,
        forecastPrecipitation, forecastPrecipitationForm, forecastPeriod, forecastLunarContext,
      } = card.dataset;
      if (DETAILED_SKIES.has(tile.kind) !== DETAILED_SKIES.has(forecastWeather)) tile.resize = true;
      Object.assign(tile, {
        kind: forecastWeather,
        period: forecastPeriod === 'night' ? 'night' : 'day',
        cover: measuredNumber(forecastCloud),
        visibilityKm: measuredNumber(forecastVisibility),
        windSpeed: measuredNumber(forecastWind),
        windDirection: measuredNumber(forecastDirection),
        precipitation: measuredNumber(forecastPrecipitation),
        precipitationForm: forecastPrecipitationForm,
        lunarContext: forecastLunarContext,
        seed: dateSeed(forecastDate),
      });
      const hadRain = Boolean(tile.rain);
      updateRain(card, tile);
      if (hadRain !== Boolean(tile.rain)) tile.resize = true;
    }
  }

  const changes = new view.MutationObserver(() => {
    updateTiles();
    scheduleVisibility();
  });
  changes.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: INPUT_ATTRIBUTES });
  document.addEventListener('visibilitychange', onDocumentVisibility);
  scrollport?.addEventListener('scroll', scheduleVisibility, { passive: true });
  view.addEventListener('scroll', scheduleVisibility, { passive: true });
  view.addEventListener('resize', scheduleVisibility);
  viewport?.addEventListener('scroll', scheduleVisibility, { passive: true });
  viewport?.addEventListener('resize', scheduleVisibility);
  if (scrollport) resize?.observe(scrollport);
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', updateMotion);
  else reducedMotion.addListener?.(updateMotion);
  updateTiles();
  // At first mount the panel has settled. Start CSS rain before the first canvas frame.
  measureVisibility();
  void import(rendererUrl.href).then(async module => {
    if (disposed) return;
    const result = await module.createForecastTileRenderer(document, updateMotion);
    if (disposed) { result.dispose(); return; }
    renderer = result;
    updateMotion();
  }).catch(() => { /* Forecast text remains usable if optional scene art is unavailable. */ });

  return () => {
    disposed = true;
    pause();
    changes.disconnect();
    visibility?.disconnect();
    resize?.disconnect();
    view.cancelAnimationFrame(visibilityFrame);
    document.removeEventListener('visibilitychange', onDocumentVisibility);
    scrollport?.removeEventListener('scroll', scheduleVisibility);
    view.removeEventListener('scroll', scheduleVisibility);
    view.removeEventListener('resize', scheduleVisibility);
    viewport?.removeEventListener('scroll', scheduleVisibility);
    viewport?.removeEventListener('resize', scheduleVisibility);
    if (reducedMotion.removeEventListener) reducedMotion.removeEventListener('change', updateMotion);
    else reducedMotion.removeListener?.(updateMotion);
    renderer?.dispose();
    for (const tile of tiles.values()) tile.rain?.remove();
    tiles.clear();
  };
}
