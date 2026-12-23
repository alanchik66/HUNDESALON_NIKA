// Forecast canvases share a frame scheduler and scene textures.
// Cached sky refresh only. Cloud playback and ice use each display frame.
const SKY_INTERVAL = 1000 / 30;
const GENTLE_FRAME_INTERVAL = 1000 / 30;
const DETAIL_CANVAS_PIXEL_CAP = 360_000;
const ICE_FORMS = new Set(['fluffy-snow', 'snow', 'heavy-snow', 'blizzard', 'hail', 'sleet', 'wet-snow']);
const hasTileIce = tile => ICE_FORMS.has(tile.precipitationForm ?? (tile.kind === 'snow' ? 'snow' : null));
const LIQUID_FORMS = new Set(['rain', 'drizzle', 'heavy-rain', 'freezing-rain', 'sleet']);
const CARD = 'button[data-forecast-date][data-forecast-weather]';
const CANVAS = 'canvas.weather-header-dropdown__forecast-art';
const INPUT_ATTRIBUTES = [
  'data-forecast-date', 'data-forecast-weather', 'data-forecast-cloud', 'data-forecast-visibility',
  'data-forecast-wind', 'data-forecast-direction', 'data-forecast-precipitation', 'data-forecast-precipitation-form',
  'data-forecast-gust', 'data-forecast-vertical-wind', 'data-forecast-period', 'data-forecast-lunar-context',
  'data-forecast-surface-pressure', 'data-forecast-temperature', 'data-forecast-rate',
  'data-forecast-rain-tier', 'data-forecast-hail-mm', 'data-forecast-cloud-layers', 'data-forecast-cloud-wind-layers', 'data-forecast-cloud-surface-speed',
];
const rendererUrl = new URL('./weather-forecast-tile-renderer.js', import.meta.url);
rendererUrl.search = new URL(import.meta.url).search;
const motionUrl = new URL('./weather-precipitation-motion.js', import.meta.url);
motionUrl.search = rendererUrl.search;
const waterUrl = new URL('./weather-water-optics.js', import.meta.url);
waterUrl.search = new URL(import.meta.url).search;
const [{ paintWaterSprite, mountWaterField, supportsWaterField, mountIceField }, { normalizePrecipitationWind, precipitationFallTrack, projectPrecipitationTrack, rainDensityTier,
  precipitationTerminalMps, rainExposureSeconds }] =
  await Promise.all([import(waterUrl.href), import(motionUrl.href)]);

function measuredNumber(value) {
  return value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
}

function cloudLayersFromAttribute(value) {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

function dateSeed(date) {
  let seed = 2166136261;
  for (const digit of date) seed = Math.imul(seed ^ digit.charCodeAt(0), 16777619);
  return seed >>> 0;
}

const RAIN_CROSSFADE_MS = 220;

// A tile used to change 'left' for every drop after every short fall. Bake
// independent starts into transform tracks instead. Travel, exposure and
// timing still come from the same wind projection as the CSS fallback.
const rainTracks = new WeakMap();
const motionMedia = view => view.__nikaWeatherMotionMedia || view.matchMedia('(prefers-reduced-motion: reduce)');
const waterFields = new WeakMap();

function setRainPlaying(layer, active) {
  if (!layer) return;
  layer.toggleAttribute('data-forecast-rain-active', active);
  waterFields.get(layer)?.play(active);
  for (const track of rainTracks.get(layer) ?? []) {
    if (active && track.playState === 'paused') track.play();
    if (!active && track.playState === 'running') track.pause();
  }
}

function removeRain(layer) {
  if (!layer) return;
  for (const track of rainTracks.get(layer) ?? []) track.cancel();
  rainTracks.delete(layer);
  waterFields.get(layer)?.dispose();
  waterFields.delete(layer);
  layer.remove();
}

function addRainTrack(layer, drop, index, span, start, duration, phase, path, opacity) {
  // Different periods, phases and sequences keep adjacent drops out of sync.
  const laps = 11 + index % 5;
  let position = start, seed = Math.floor(start * 0x100000000);
  const frames = [];
  for (let lap = 0; lap < laps; lap++) {
    const shift = `translateX(${((position - start) * span).toFixed(2)}px) `;
    frames.push(
      { offset: lap / laps, transform: shift + 'translate3d(0,0,0) scale(1)', opacity: 0 },
      { offset: (lap + .08) / laps, opacity },
      { offset: (lap + .48) / laps, transform: shift + path[0] },
      { offset: (lap + .72) / laps, transform: shift + path[1] },
      { offset: (lap + .93) / laps, opacity },
      { offset: (lap + 1) / laps, transform: shift + path[2], opacity: 0 },
    );
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    position = (position + .08 + .84 * seed / 0x100000000) % 1;
  }
  let track;
  try {
    track = drop.animate(frames, { duration: duration * laps, delay: -phase * duration, iterations: Infinity });
    track.pause();
    drop.style.animationName = 'none';
    rainTracks.get(layer).push(track);
    return true;
  } catch {
    track?.cancel();
    return false;
  }
}

function removeRetiringRain(tile, view) {
  if (tile.rainTimer) view.clearTimeout(tile.rainTimer);
  removeRain(tile.retiringRain);
  tile.rainTimer = 0;
  tile.retiringRain = null;
}

function replaceTileRain(card, tile, layer) {
  const view = card.ownerDocument.defaultView;
  const previous = tile.rain?.parentNode === card ? tile.rain : null;
  removeRetiringRain(tile, view);
  const smoothChange = previous?.hasAttribute('data-forecast-rain-active') &&
    !motionMedia(view).matches;
  if (layer) {
    if (smoothChange) {
      layer.classList.add('weather-forecast-rain--entering');
      layer.setAttribute('data-forecast-rain-active', '');
    }
    if (previous) previous.before(layer);
    else card.append(layer);
  }
  if (smoothChange) {
    previous.classList.add('weather-forecast-rain--leaving');
    tile.retiringRain = previous;
    tile.rainTimer = view.setTimeout(() => removeRetiringRain(tile, view), RAIN_CROSSFADE_MS + 35);
  } else removeRain(previous);
  tile.rain = layer;
}

function updateRain(card, tile, fallback = false) {
  const { kind, precipitationForm, windSpeed, windDirection, windGust, verticalWindMps, rainTier, seed } = tile;
  const form = precipitationForm ?? (kind === 'rain' || kind === 'storm' ? 'rain' : null);
  if (!LIQUID_FORMS.has(form)) {
    if (tile.rain) replaceTileRain(card, tile, null);
    return;
  }
  const tier = Number.isInteger(rainTier) && rainTier >= 0 && rainTier <= 3 ? rainTier : rainDensityTier({ form });
  const { surfacePressure, temperatureC } = tile;
  const screenHeight = card.clientHeight || 104;
  const screenWidth = card.clientWidth;
  const native = screenWidth > 0 && !motionMedia(card.ownerDocument.defaultView).matches;
  const key = [form, tier, windSpeed, windDirection, windGust, verticalWindMps, surfacePressure, temperatureC, screenHeight, screenWidth, native, seed].join(':');
  const previous = tile.rain?.parentNode === card ? tile.rain : null;
  if (!fallback && previous?.dataset.forecastRain === key) return;

  const doc = card.ownerDocument;
  const layer = doc.createElement('span');
  layer.className = 'weather-forecast-rain';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.forecastRain = key;
  layer.dataset.rainTier = String(tier);
  const paths = native && !fallback && supportsWaterField(doc.defaultView) ? [] : null;
  if (native && !paths) rainTracks.set(layer, []);
  const fine = tier === 0 || form === 'drizzle';
  const mixed = form === 'sleet';
  const particleKind = mixed ? 'rain' : form !== 'rain' ? form : ['drizzle', 'rain', 'rain-shower', 'heavy-rain'][tier];
  const density = [18, 27, 44, 58][tier];
  const count = mixed ? Math.round(density * .72) : density;
  const wind = normalizePrecipitationWind({
    speedKph: windSpeed, directionDegrees: windDirection, gustKph: windGust, verticalMps: verticalWindMps,
    surfacePressure, temperatureC,
  });
  let state = seed;
  const sample = () => {
    state = Math.imul(1664525, state) + 1013904223 >>> 0;
    return state / 4294967296;
  };
  for (let index = 0; index < count; index += 1) {
    // Interleave depths so the smaller set in reduced motion still has near and far drops.
    const depth = (index % 4 + sample()) / 4;
    const width = fine ? .74 + .64 * depth : (.89 + 1.03 * depth) * (1 + .04 * Math.max(0, tier - 1));
    const variation = sample() * .025;
    const height = width * (fine ? .97 + variation : .99 - .16 * depth + variation * .4);
    // The miniature frames cover a short projected slice of air. The time
    // through that slice comes from the same still-air speed as native rain.
    // A close view projects a shorter slice of the same falling column.
    // Zoom both axes equally so the wind angle and the measured m/s stay intact.
    const zoom = 1.28;
    const corridor = (fine ? 1.15 - depth * .27 : 2.45 - depth * .60) / zoom;
    const flightSeconds = (corridor + sample() * .23 / zoom) / precipitationTerminalMps(particleKind, depth, wind);
    const duration = flightSeconds * 1000;
    const track = precipitationFallTrack(wind, {
      kind: particleKind, mass: depth, phase: sample() * Math.PI * 2,
    }, flightSeconds, sample() * 8);
    const xSample = sample(), verticalOrigin = sample(), phaseSample = sample();
    const lane = index * 5 % 12;
    const withinLane = lane === 0 ? xSample * .48 : lane === 11 ? .52 + xSample * .48 : xSample;
    // Interleave lanes so even the shorter reduced-motion sequence reaches both edges.
    const x = (lane + withinLane) / 12;
    const phase = (Math.floor(index / 12) * .618 + lane * .382 + phaseSample * .15) % 1;
    const perspectiveAnchorPx = (x - .5) * 70;
    const maxCross = Math.max(.001, ...track.map(point => Math.abs(point.cross)));
    // Extend the start field upwind so the wind can carry drops into both edges.
    // Keep strong wind distinguishable without losing a whole flight offscreen.
    const sideScale = (13 + depth * 6) * zoom;
    const horizontalScale = sideScale / Math.hypot(1, maxCross * sideScale / 90);
    const crossOffsets = track.map(point => point.cross * horizontalScale);
    const perspectivePad = Math.min(.48, .054 * Math.max(...track.map(point => Math.abs(point.depth)))) *
      Math.abs(perspectiveAnchorPx) + 2;
    const leftPad = Math.max(0, ...crossOffsets) + perspectivePad;
    const rightPad = -Math.min(0, ...crossOffsets) + perspectivePad;
    const origin = position => {
      const offset = position * (leftPad + rightPad) - leftPad;
      return `calc(${(100 * position).toFixed(2)}% ${offset < 0 ? '-' : '+'} ${Math.abs(offset).toFixed(2)}px)`;
    };
    const endpoint = track.at(-1);
    const perspective = Math.max(-.41, Math.min(.48, endpoint.depth * .054));
    const projectedCross = endpoint.cross * horizontalScale + perspective * perspectiveAnchorPx;
    // A suspended or rising drop must start inside the sky.
    const originY = endpoint.fall < .5 ? 7 + verticalOrigin * 86 : -4 - 4 * verticalOrigin;
    const projectedFall = endpoint.fall * screenHeight * 1.13;
    // Exposure follows the trajectory. The water body keeps its own small contour.
    const wakeSize = Math.min(11, Math.hypot(projectedCross, projectedFall) / flightSeconds * rainExposureSeconds(depth));
    const opacity = Math.min(1, .58 + depth * .38 + .055 * Math.max(0, tier - 1));
    if (paths) {
      // Preserve wind, depth, terminal velocity and coverage of the original
      // trajectories. Only the number of compositor surfaces changes.
      const points = [[0, 0, originY * screenHeight / 100, 1]];
      track.forEach(({ cross, depth: z, fall }, j) => {
        const scale = Math.max(.59, Math.min(1.48, 1 + z * .054));
        const shift = Math.max(-120, Math.min(120, cross * horizontalScale + (scale - 1) * perspectiveAnchorPx));
        points.push([[.48, .72, 1][j], shift, (originY / 100 + fall * 1.13) * screenHeight, scale]);
      });
      paths.push({
        points, duration: flightSeconds, phase, left: -leftPad, span: screenWidth + leftPad + rightPad,
        seed: state, origin: x, width, height, opacity,
        trail: projectedFall > 0 ? Math.min(fine ? 2 : 11, wakeSize) : 0,
        col: Math.round(phase * 2) * 5 + Math.round(depth * 4), row: Math.round((fine ? depth * .13 : depth) * 7),
      });
      continue;
    }
    const drop = doc.createElement('span');
    const shape = doc.createElement('span');
    shape.className = 'weather-forecast-rain__shape';
    if (!fine && depth > .16 && projectedFall > 0 && wakeSize > 1.8) {
      shape.setAttribute('data-rain-wake', '');
    }
    // The flight stays on the compositor. The texture is prepared once per
    // weather or size change, never for individual animation frames.
    const water = doc.createElement('canvas');
    const trail = native && shape.hasAttribute('data-rain-wake') ? 2 * wakeSize / height : 0;
    if (paintWaterSprite(water, fine ? depth * .13 : depth, phase, trail)) {
      water.style.height = (water.height / 12 * 100) + '%';
      shape.append(water);
    }
    const [middle, late, end] = projectPrecipitationTrack(track, { horizontalScale, fallPercent: 113, perspectiveAnchorPx });
    const slant = -Math.atan2(projectedCross, Math.max(12, Math.abs(projectedFall))) * 180 / Math.PI;
    drop.className = 'weather-forecast-rain__drop';
    drop.style.cssText = [
      `--drop-x:${origin(x)}`,
      `--drop-origin:${originY.toFixed(2)}%`,
      `--drop-width:${width.toFixed(2)}px`,
      `--drop-height:${height.toFixed(2)}px`,
      `--drop-wake-size:${wakeSize.toFixed(2)}px`,
      `--drop-duration:${Math.round(duration)}ms`,
      `--drop-phase:${Math.round(-duration * phase)}ms`,
      `--drop-path-mid:${middle}`,
      `--drop-path-late:${late}`,
      `--drop-path-end:${end}`,
      `--drop-slant:${slant.toFixed(2)}deg`,
      `--drop-opacity:${opacity.toFixed(2)}`,
    ].join(';');
    drop.append(shape);
    layer.append(drop);
    if (native && drop.animate) {
      // Keep just the sprite and its wake on the moving layer. Resolve travel
      // against the card on resize and keep the old perspective pivot.
      const pixels = projectPrecipitationTrack(track, {
        horizontalScale, fallPercent: 113, perspectiveAnchorPx, heightPx: screenHeight,
      });
      if (addRainTrack(layer, drop, index, screenWidth + leftPad + rightPad, x, duration, phase, pixels, opacity)) {
        drop.style.top = 'var(--drop-origin)';
        drop.style.height = 'var(--drop-height)';
        drop.style.transformOrigin = '50% ' + ((.5 - originY / 100) * screenHeight).toFixed(2) + 'px';
        shape.style.top = '0';
        continue;
      }
    }
    // Only the first field is stratified. Each later flight starts upwind at a fresh
    // coordinate while its opacity is zero. Keep the compositor's clock running.
    let position = x;
    drop.addEventListener('animationiteration', event => {
      if (event.animationName !== 'forecast-rain-fall') return;
      position = (position + .08 + .84 * sample()) % 1;
      drop.style.setProperty('--drop-x', origin(position));
    });
  }
  if (paths) {
    const field = mountWaterField(layer, screenWidth, screenHeight, paths, () => {}, () => {
      if (tile.rain !== layer || !layer.isConnected) return;
      updateRain(card, tile, true);
      setRainPlaying(tile.rain, tile.visible && !doc.hidden);
    }, { immediate: true });
    if (!field) return updateRain(card, tile, true);
    waterFields.set(layer, field);
  }
  replaceTileRain(card, tile, layer);
}

export function mountForecastTileScenes(list) {
  const document = list.ownerDocument;
  const view = document.defaultView;
  if (!view) return () => {};
  const tiles = new Map();
  const scrollport = list.closest('.weather-header-dropdown');
  const widget = list.getRootNode?.().host;
  const curtain = scrollport?.closest?.('.weather-header-dropdown-frame');
  const opening = () => curtain && view.innerWidth <= 900 && widget?.dataset?.weatherExpanded === 'true';
  const viewport = view.visualViewport;
  const reducedMotion = motionMedia(view);
  let pageHidden = false;
  let retryTimer = 0;
  let renderer, disposed = false, frame = 0, visibilityFrame = 0, lastTick = null, lastSkyPaint = null;
  let elapsed = 0, needsPaint = true, pendingFirstPaint = false, visibilityDirty = true;

  function hasVisibleTile(precipitationOnly = false) {
    for (const tile of tiles.values()) {
      if (tile.visible && !tile.paintFailed && (!precipitationOnly || tile.rain || hasTileIce(tile))) return true;
    }
    return false;
  }

  const canRender = () => !disposed && renderer && !pageHidden && !document.hidden && list.isConnected && hasVisibleTile();

  function schedule() {
    if (!frame && canRender() && (!reducedMotion.matches || needsPaint || pendingFirstPaint || hasVisibleTile(true))) {
      frame = view.requestAnimationFrame(paint);
    }
  }

  function pause() {
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    lastTick = lastSkyPaint = null;
    for (const tile of tiles.values()) tile.lastCloudTick = null;
  }

  // A transient null context need not emit contextrestored. Share one slow
  // retry across failed surfaces, even if all four stopped the frame loop.
  function retrySurfaces() {
    retryTimer = 0;
    if (disposed || pageHidden || document.hidden || !list.isConnected) return;
    for (const tile of tiles.values()) {
      if (!tile.visible || !tile.paintFailed) continue;
      tile.paintFailed = false;
      needsPaint = true;
    }
    schedule();
  }

  function invalidateSurface(tile, restored = false) {
    renderer?.resetSurface(tile.canvas);
    delete tile.canvas.dataset.forecastScene;
    tile.paintFailed = !restored;
    tile.resize = true;
    if (restored) {
      needsPaint = true;
      schedule();
    } else if (!retryTimer && tile.visible && !pageHidden && !document.hidden) {
      retryTimer = view.setTimeout(retrySurfaces, 1000);
    }
  }

  function onSurfaceChange(event) {
    for (const tile of tiles.values()) {
      if (tile.canvas === event.target) invalidateSurface(tile, event.type === 'contextrestored');
    }
  }

  function paint(now) {
    frame = 0;
    if (!canRender()) { pause(); return; }
    const gentle = reducedMotion.matches;
    if (lastTick !== null) elapsed += Math.min(400, Math.max(0, now - lastTick)) / 1000 * (gentle ? .38 : 1);
    lastTick = now;
    // Only the sky cache is sampled less often under load. Keep the
    // foreground, wind interpolation and ice on the browser frame clock.
    const budget = !gentle && renderer.usesCloudPaintQueue ? widget?.dataset?.weatherPerformance : null;
    const frameInterval = gentle ? GENTLE_FRAME_INTERVAL :
      budget === 'fast' ? 1000 / 8 : budget === 'balanced' ? 1000 / 12 : SKY_INTERVAL;
    const redraw = needsPaint;
    const paintSky = redraw || lastSkyPaint === null || now - lastSkyPaint >= frameInterval - 1;
    if (paintSky) {
      lastSkyPaint = now;
      needsPaint = false;
    }
    let startedTile = false;
    pendingFirstPaint = false;
    for (const tile of tiles.values()) {
      if (!tile.visible || tile.paintFailed) continue;
      if (!gentle) {
        // A visible cloud bank advances with wall time even when a frame is late.
        if (tile.lastCloudTick !== null) tile.cloudSeconds += Math.max(0, now - tile.lastCloudTick) / 1000;
        tile.lastCloudTick = now;
      }
      const ice = hasTileIce(tile) && !renderer.hasIceField?.(tile.canvas);
      const firstPaint = tile.canvas.dataset.forecastScene !== 'ready';
      if (firstPaint && startedTile && !renderer.usesCloudPaintQueue) {
        pendingFirstPaint = true;
        continue;
      }
      tile.performanceMode = budget;
      // Lightning's short pulse must not wait for the throttled sky repaint.
      const cloudFrame = !gentle && renderer.advanceClouds?.(tile.canvas, now, tile.cloudSeconds);
      if (!firstPaint && ((!paintSky && !cloudFrame && (!ice || gentle)) || (gentle && !redraw && !tile.rain && !ice))) continue;
      if (tile.resize) {
        const cssWidth = tile.canvas.clientWidth, cssHeight = tile.canvas.clientHeight;
        if (!cssWidth || !cssHeight) continue;
        const nativeDpr = view.devicePixelRatio || 1;
        // Fog, snow and storms use the same cloud field as dry days.
        const dpr = Math.min(4, Math.max(2, nativeDpr), Math.sqrt(DETAIL_CANVAS_PIXEL_CAP / (cssWidth * cssHeight)));
        const width = Math.floor(cssWidth * dpr);
        const height = Math.floor(cssHeight * dpr);
        if (tile.canvas.width !== width) tile.canvas.width = width;
        if (tile.canvas.height !== height) tile.canvas.height = height;
        tile.cssWidth = cssWidth;
        tile.cssHeight = cssHeight;
        tile.resize = false;
      }
      // Creating and tinting the first canvas can be expensive on mobile. Let the
      // hero and interaction paint before starting the next forecast canvas.
      if (firstPaint) startedTile = true;
      try {
        if (renderer.render(tile, elapsed, gentle, paintSky || firstPaint, tile.cloudSeconds)) {
          if (firstPaint) tile.canvas.dataset.forecastScene = 'ready';
          continue;
        }
      } catch { /* A damaged canvas must not freeze the other forecast days. */ }
      invalidateSurface(tile);
    }
    schedule();
  }

  function updateMotion() {
    for (const tile of tiles.values()) {
      const active = tile.visible && !pageHidden && !document.hidden;
      if (!active) {
        tile.lastCloudTick = null;
        renderer?.cancelCloudJob?.(tile.canvas, true);
      } else if (tile.paintFailed && !retryTimer) {
        tile.paintFailed = false;
      }
      setRainPlaying(tile.rain, active);
      setRainPlaying(tile.retiringRain, active);
    }
    if (!canRender() || reducedMotion.matches && !hasVisibleTile(true)) pause();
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
    // The mobile sheet is translated outside the screen before it slides in.
    // Its own clipping rect travels with the tiles. Prepare only rows that
    // will be visible inside that rect, without waiting for transitionend.
    const entering = opening() && clip && clip.bottom - clip.top <= viewportBottom - viewportTop;
    const top = entering ? clip.top : Math.max(viewportTop, clip?.top ?? viewportTop);
    const bottom = entering ? clip.bottom : Math.min(viewportBottom, clip?.bottom ?? viewportBottom);
    let changed = visibilityDirty;
    visibilityDirty = false;
    for (const [card, tile] of tiles) {
      const rect = card.getBoundingClientRect();
      const visible = Math.min(rect.right, right) - Math.max(rect.left, left) > 1 &&
        Math.min(rect.bottom, bottom) - Math.max(rect.top, top) > 1;
      if (visible !== tile.visible) changed = true;
      tile.visible = visible;
    }
    // Panning inside a visible row should not invalidate the sky cache on
    // every frame. Input changes can still replace the rain layer in place.
    if (changed) updateMotion();
  }

  function scheduleVisibility() {
    if (!disposed && !pageHidden && !document.hidden && !visibilityFrame) visibilityFrame = view.requestAnimationFrame(measureVisibility);
  }

  function onDocumentVisibility(event) {
    if (event.type === 'pagehide') pageHidden = true;
    if (event.type === 'pageshow') pageHidden = false;
    // A cached page can retain request IDs whose callbacks will never run.
    // Always start from the current clip, even on pageshow without pagehide.
    pause();
    if (visibilityFrame) view.cancelAnimationFrame(visibilityFrame);
    visibilityFrame = 0;
    visibilityDirty = true;
    if (pageHidden || document.hidden) updateMotion();
    else measureVisibility();
  }

  // Scroll and resize are sufficient even when WebKit delays intersection notifications.
  const visibility = view.IntersectionObserver ? new view.IntersectionObserver(scheduleVisibility) : null;

  const resize = view.ResizeObserver ? new view.ResizeObserver(() => {
    for (const [card, tile] of tiles) {
      tile.resize = true;
      if (tile.rain) updateRain(card, tile);
    }
    visibilityDirty = true;
    scheduleVisibility();
  }) : null;

  function updateTiles() {
    visibilityDirty = true;
    const active = new Map([...list.querySelectorAll(CARD)].map(card => [card, card.querySelector(CANVAS)]));
    for (const [card, tile] of tiles) {
      if (active.get(card) === tile.canvas) continue;
      visibility?.unobserve(card);
      resize?.unobserve(card);
      tile.canvas.removeEventListener?.('contextlost', onSurfaceChange);
      tile.canvas.removeEventListener?.('contextrestored', onSurfaceChange);
      renderer?.cancelCloudJob?.(tile.canvas);
      delete tile.canvas.dataset.forecastScene;
      removeRain(tile.rain);
      removeRetiringRain(tile, view);
      tiles.delete(card);
    }
    for (const [card, canvas] of active) {
      if (!canvas) continue;
      let tile = tiles.get(card);
      if (!tile) {
        tile = { canvas, visible: false, resize: true, cloudSeconds: 0, lastCloudTick: null };
        tiles.set(card, tile);
        canvas.addEventListener('contextlost', onSurfaceChange);
        canvas.addEventListener('contextrestored', onSurfaceChange);
        visibility?.observe(card);
        resize?.observe(card);
      }
      const {
        forecastDate, forecastWeather, forecastCloud, forecastVisibility, forecastWind, forecastDirection,
        forecastPrecipitation, forecastPrecipitationForm, forecastHailMm, forecastPeriod, forecastLunarContext, forecastGust, forecastVerticalWind, forecastRainTier,
        forecastCloudLayers, forecastCloudWindLayers, forecastCloudSurfaceSpeed, forecastSurfacePressure, forecastTemperature, forecastRate,
      } = card.dataset;
      Object.assign(tile, {
        kind: forecastWeather,
        period: forecastPeriod === 'night' ? 'night' : 'day',
        cover: measuredNumber(forecastCloud),
        cloudLayersKey: forecastCloudLayers,
        cloudLayers: tile.cloudLayersKey === forecastCloudLayers ? tile.cloudLayers : cloudLayersFromAttribute(forecastCloudLayers),
        cloudWindLayersKey: forecastCloudWindLayers,
        cloudWindLayers: tile.cloudWindLayersKey === forecastCloudWindLayers ? tile.cloudWindLayers : cloudLayersFromAttribute(forecastCloudWindLayers),
        visibilityKm: measuredNumber(forecastVisibility),
        cloudSurfaceSpeed: measuredNumber(forecastCloudSurfaceSpeed),
        windSpeed: measuredNumber(forecastWind),
        windDirection: measuredNumber(forecastDirection),
        windGust: measuredNumber(forecastGust),
        verticalWindMps: measuredNumber(forecastVerticalWind),
        surfacePressure: measuredNumber(forecastSurfacePressure),
        temperatureC: measuredNumber(forecastTemperature),
        precipitationRate: measuredNumber(forecastRate),
        precipitation: measuredNumber(forecastPrecipitation),
        precipitationForm: forecastPrecipitationForm,
        rainTier: measuredNumber(forecastRainTier),
        hailMm: measuredNumber(forecastHailMm),
        lunarContext: forecastLunarContext,
        date: forecastDate,
        seed: dateSeed(forecastDate),
      });
      updateRain(card, tile);
    }
  }

  const tileContent = node => node.nodeType === 1 && (node.matches(CARD) || node.matches(CANVAS) ||
    node.querySelector(CARD) || node.querySelector(CANVAS));
  const changes = new view.MutationObserver(records => {
    // Compositors add their own planes and crossfades inside cards. Only
    // React replacing a card, its art canvas or a forecast input needs a scan.
    if (records?.length && !records.some(record => record.type === 'attributes' ||
      Array.from(record.addedNodes).some(tileContent) || Array.from(record.removedNodes).some(tileContent))) return;
    updateTiles();
    scheduleVisibility();
  });
  changes.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: INPUT_ATTRIBUTES });
  document.addEventListener('visibilitychange', onDocumentVisibility);
  view.addEventListener('pagehide', onDocumentVisibility);
  view.addEventListener('pageshow', onDocumentVisibility);
  // The mobile sheet starts outside the viewport. WebKit may deliver its
  // first intersection before the entrance transition has finished.
  const onCurtainEnd = event => {
    if (event.target === curtain && event.propertyName === 'transform') scheduleVisibility();
  };
  curtain?.addEventListener('transitionend', onCurtainEnd);
  scrollport?.addEventListener('scroll', scheduleVisibility, { passive: true });
  view.addEventListener('scroll', scheduleVisibility, { passive: true });
  view.addEventListener('resize', scheduleVisibility);
  viewport?.addEventListener('scroll', scheduleVisibility, { passive: true });
  viewport?.addEventListener('resize', scheduleVisibility);
  if (scrollport) resize?.observe(scrollport);
  const onMotionChange = () => {
    // Cancel once on a mode switch. A static tile finishing its first
    // texture must not cancel the workers still drawing the other tiles.
    for (const [card, tile] of tiles) {
      tile.lastCloudTick = null;
      renderer?.cancelCloudJob?.(tile.canvas);
      if (tile.rain) updateRain(card, tile);
    }
    updateMotion();
  };
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', onMotionChange);
  else reducedMotion.addListener?.(onMotionChange);
  updateTiles();
  // At first mount the panel has settled. Start CSS rain before the first canvas frame.
  measureVisibility();
  void import(rendererUrl.href).then(async module => {
    if (disposed) return;
    const result = await module.createForecastTileRenderer(document, updateMotion, mountIceField);
    if (disposed) { result.dispose(); return; }
    renderer = result;
    updateMotion();
    // Dispatch this one pending frame now, before the next expensive layout.
    if (frame && opening() && renderer.usesCloudPaintQueue && view.performance?.now) {
      view.cancelAnimationFrame(frame);
      paint(view.performance.now());
    }
  }).catch(() => { /* Forecast text remains usable if optional scene art is unavailable. */ });

  return () => {
    disposed = true;
    pause();
    if (retryTimer) view.clearTimeout(retryTimer);
    changes.disconnect();
    visibility?.disconnect();
    resize?.disconnect();
    view.cancelAnimationFrame(visibilityFrame);
    document.removeEventListener('visibilitychange', onDocumentVisibility);
    view.removeEventListener('pagehide', onDocumentVisibility);
    view.removeEventListener('pageshow', onDocumentVisibility);
    curtain?.removeEventListener('transitionend', onCurtainEnd);
    scrollport?.removeEventListener('scroll', scheduleVisibility);
    view.removeEventListener('scroll', scheduleVisibility);
    view.removeEventListener('resize', scheduleVisibility);
    viewport?.removeEventListener('scroll', scheduleVisibility);
    viewport?.removeEventListener('resize', scheduleVisibility);
    if (reducedMotion.removeEventListener) reducedMotion.removeEventListener('change', onMotionChange);
    else reducedMotion.removeListener?.(onMotionChange);
    renderer?.dispose();
    for (const tile of tiles.values()) {
      tile.canvas.removeEventListener?.('contextlost', onSurfaceChange);
      tile.canvas.removeEventListener?.('contextrestored', onSurfaceChange);
      renderer?.cancelCloudJob?.(tile.canvas);
      removeRain(tile.rain);
      removeRetiringRain(tile, view);
    }
    tiles.clear();
  };
}
