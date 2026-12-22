/* Actual celestial directions projected across the weather scene, below text. */
const astronomy = await import(new URL(`./weather-solar-time.js${new URL(import.meta.url).search}`, import.meta.url).href);
const { applySkyFog } = await import(new URL(`./header-weather-fog-layer.js${new URL(import.meta.url).search}`, import.meta.url).href);
const { skyLane, measureSkyLane } = await import(new URL(`./weather-sky-frame.js${new URL(import.meta.url).search}`, import.meta.url).href);
export { skyLane };
const styledRoots = new WeakMap();
const updates = new WeakMap();
const opticalTargets = new WeakMap();
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function withSkyPresentation(presentation, geoState, clock, atmosphere) {
  const forecast = Number.isFinite(geoState?.appearanceTimeMs);
  const timeMs = forecast ? geoState.appearanceTimeMs : geoState?.timeMs;
  const { latitude, longitude } = geoState || {};
  const solar = clock.solarPosition(timeMs, latitude, longitude);
  const sun = clock.projectSkyPosition(solar);
  const moon = clock.projectSkyPosition(clock.moonPosition(timeMs, latitude, longitude));
  // A condition label is a fallback. Broken cloud can still cross the rendered disc.
  const cloudCover = astronomy.solarSkyCloudCover(atmosphere);
  // Fade the disc continuously under a dense deck. This is display contrast,
  // not direct irradiance along the Sun's path. Fog has its own extinction.
  const dense = atmosphere?.mode === 'fog' ? 0 : clamp((cloudCover - .68) / .27, 0, 1);
  const veil = dense * dense * (3 - 2 * dense);
  const tau = !forecast && Number.isFinite(atmosphere?.columnOpticalThickness)
    ? Math.max(0, atmosphere.columnOpticalThickness) : 0;
  const contrast = (1 - veil) / (1 + veil * tau);
  const sunOpacity = sun.valid && (forecast || presentation?.phase === 'day')
    ? (presentation?.sun?.opacity || 0) * astronomy.solarDiscOpacity(solar.elevationDeg) * contrast : 0;
  // Preserve the physical horizon and lunar portrait at the chart rim.
  // Blend continuously into the boundary indicator through moonset.
  const daylight = Number.isFinite(solar?.elevationDeg) ? clamp((solar.elevationDeg + 6) / 18, 0, 1) : 1;
  const sunlight = Number.isFinite(solar?.elevationDeg) ? clamp((solar.elevationDeg + 6) / 7, 0, 1) : 1;
  const lunarDaylight = sunlight * sunlight * (3 - 2 * sunlight);
  const lunarClouds = atmosphere?.mode === 'fog' ? 1 : cloudCover;
  const cloudVeil = clamp((lunarClouds - .68) / .28, 0, 1);
  const daylightTransmission = 1 - .82 * lunarDaylight * cloudVeil * cloudVeil * (3 - 2 * cloudVeil);
  // Daylight lowers contrast across the whole portrait, including the chart rim.
  // The .06 display floor is an exposure choice, not measured lunar radiance.
  const moonContrast = 1 - .94 * daylight * daylight * (3 - 2 * daylight);
  const moonOpacity = moon.valid ? (moon.horizonOpacity + (1 - moon.horizonOpacity) * .72) * moonContrast : 0;
  const part = (kind, sky, opacity) => ({ ...presentation?.[kind], sky, opacity, active: opacity > .02 });
  const lighting = astronomy.solarLightingPosition(solar, timeMs, latitude, longitude,
    forecast ? null : presentation?.sun?.timeline);
  return { ...presentation, backdrop: astronomy.solarSkyBackdrop(lighting, atmosphere), sun: part('sun', sun, sunOpacity),
    moon: { ...part('moon', moon, moonOpacity), daylight: lunarDaylight, daylightTransmission,
      belowHorizon: moon.belowHorizon === true, isBoundaryIndicator: moon.belowHorizon === true },
    dominantKind: sunOpacity >= moonOpacity ? 'sun' : 'moon' };
}

export function solarMoonContrast(distance, sunRadius, moonRadius, sunOpacity) {
  const radius = sunRadius + moonRadius;
  const t = clamp((distance - radius * .85) / Math.max(radius * .5, 1), 0, 1);
  return 1 - clamp(sunOpacity, 0, 1) * (1 - t * t * (3 - 2 * t));
}

export function avoidSkyControl(x, y, radius, control, minimumY = -Infinity) {
  if (!control?.width || !control?.height) return { x, y };
  const gap = Math.max(control.left - x, x - control.right, 0);
  const t = clamp((gap - radius - 2) / 14, 0, 1);
  const weight = 1 - t * t * (3 - 2 * t);
  const ceiling = Math.max(minimumY, control.top - radius - 3);
  return { x, y: y + (Math.min(y, ceiling) - y) * weight };
}

function measureSkyFrame(overlay, localLane) {
  const region = overlay?.closest('.weather-header-preview,.weather-header-dropdown__hero');
  const window = overlay?.ownerDocument?.defaultView;
  const bounds = region?.getBoundingClientRect(), orb = overlay?.getBoundingClientRect();
  if (!window || !bounds?.width || !bounds?.height || !orb?.width || !orb?.height) return null;
  // Frame the discs inside their widget; the taller cloud field is not a viewport.
  const radius = orb.width * (overlay.dataset.orbRole === 'sun' ? .247 : .255);
  const computed = window.getComputedStyle(overlay);
  const scale = region.clientWidth > 0 ? bounds.width / region.clientWidth : 1;
  const lane = localLane ? { left: bounds.left + localLane.left * scale, right: bounds.left + localLane.right * scale,
    top: bounds.top + localLane.top * scale, bottom: bounds.top + localLane.bottom * scale } : measureSkyLane(region, radius, scale);
  return { region, window, bounds, orb, computed, scale, lane };
}

export function skyOpticalCenter(overlay) {
  const position = opticalTargets.get(overlay);
  if (!position) return null;
  // Between clock samples the subpixel movement is a linear CSS translate.
  // Reading DOM rectangles here would flush unrelated weather styles at 120 Hz.
  const path = position.path;
  if (path) {
    const t = clamp((path.clock.now() - path.start) / 1000, 0, 1);
    return { x: 1 - path.x - t * path.dx, y: path.y + t * path.dy, space: 'logical' };
  }
  // Text ranges are refreshed by the existing position clock. Optical animation
  // reuses that lane and reads only moving bounds, including scroll and scale.
  const frame = measureSkyFrame(overlay, position.localLane);
  let { x, y } = position;
  // Normalize the rendered source, including its CSS transition, into the same
  // overhead chart. Local panel aspect, header rise and page scroll are not cameras.
  if (frame) {
    const { orb, lane } = frame;
    if (lane.right > lane.left) x = clamp((orb.left + orb.width / 2 - lane.left) / (lane.right - lane.left), 0, 1);
    if (lane.bottom > lane.top) y = clamp((orb.top + orb.height / 2 - lane.top) / (lane.bottom - lane.top), 0, 1);
  }
  // The canonical dome is square, centred at (.5,.5); UV Y points up.
  // Positive ghosts point toward that centre in both panel variants.
  return { x: 1 - x, y, space: 'logical' };
}

const horizonCopy = {
  ru: ['Луна', 'Под горизонтом'], uk: ['Місяць', 'Під горизонтом'],
  de: ['Mond', 'Unter dem Horizont'], en: ['Moon', 'Below horizon'],
};

function syncHorizonAccessibility(overlay, part, lang) {
  if (overlay.dataset.orbRole !== 'moon') return;
  const below = part?.isBoundaryIndicator === true;
  overlay.dataset.orbBelowHorizon = String(below);
  const [name, caption] = horizonCopy[lang] || horizonCopy.en;
  overlay.setAttribute('role', 'img');
  overlay.setAttribute('aria-label', below ? `${name} — ${caption}` : name);
  // Remove a caption left by an older mounted module; the lunar portrait and
  // its accessible description remain independent of visible weather text.
  const region = overlay.closest('.weather-header-preview,.weather-header-dropdown__hero');
  region?.querySelectorAll('.weather-orb-horizon-label').forEach(label => label.remove());
}

function installStyle(overlay) {
  const root = overlay.getRootNode();
  const parent = root.nodeType === 9 ? root.head : root;
  if (styledRoots.get(root)?.parentNode === parent) return;
  const style = overlay.ownerDocument.createElement('style');
  style.textContent = `.weather-orb-overlay[data-orb-sky]{translate:var(--orb-sky-x,0px) var(--orb-sky-y,0px)!important;transition:translate var(--orb-sky-duration,1s) linear,opacity 1.35s ease-in-out!important}.weather-orb-overlay.is-moon.is-visible[data-orb-sky],:host([data-weather-variant='header']) .weather-header-preview .weather-orb-stack--preview-back .weather-orb-overlay.is-moon.is-visible[data-orb-sky],:host([data-weather-variant='header']) .weather-header-dropdown__hero .weather-orb-overlay.is-moon.is-visible[data-orb-sky]{opacity:calc(var(--orb-crossfade-opacity,1)*min(var(--orb-moon-transmission,1),var(--orb-moon-satellite-transmission,1))*var(--orb-moon-sun-contrast,1))!important}
@media(prefers-reduced-motion:reduce){.weather-orb-overlay[data-orb-sky]{--orb-sky-duration:0s!important}}`;
  parent.append(style); styledRoots.set(root, style);
}

// The menu has a real foreground below the readings. Its horizon cannot be
// represented by the lower edge of the small stereographic chart in the header.
function projectPanoramaSun(frame, sky, radius, target) {
  const high = 12;
  if (!Number.isFinite(sky.elevationDeg) || !Number.isFinite(sky.azimuthDeg) ||
      sky.elevationDeg >= high || !frame.region.classList.contains('weather-header-dropdown__hero')) return;
  const depth = parseFloat(frame.region.parentElement?.style.getPropertyValue('--weather-landmark-height'));
  if (!(depth > 0)) return;
  const { bounds, scale } = frame;
  const ridge = bounds.bottom + depth * scale;
  const { CLOCK_HORIZON_DEG, SOLAR_RADIUS_DEG } = astronomy;
  // Standard refraction and semidiameter: upper limb at sunset, lower limb
  // one diameter earlier. Use the actual painted radius, including CSS scale.
  const semidiameter = SOLAR_RADIUS_DEG * (Number(frame.computed.getPropertyValue('--orb-disc-scale')) || 1);
  const contact = CLOCK_HORIZON_DEG + 2 * semidiameter;
  const above = sky.elevationDeg - contact;
  if (above <= 0) {
    target.y = ridge - radius * Math.max(-1, 1 + above / semidiameter);
  } else {
    // Smoothly compress the rest of the sky back into the text-safe chart.
    // Match the angular speed at contact and the chart's slope at the join.
    const span = ridge - radius - target.y;
    if (span <= 0) return;
    const power = Math.max(2, (high - contact) * radius / (semidiameter * span));
    target.y += span * (1 - above / (high - contact)) ** power;
  }
  const x = bounds.left + bounds.width * astronomy.solarHorizonX(sky.azimuthDeg);
  const t = clamp((target.y - bounds.bottom) / Math.max(1, ridge - radius - bounds.bottom), 0, 1);
  target.x += (x - target.x) * t * t * (3 - 2 * t);
}

function prepareSkyPosition(overlay, part, fixedLayout, lang) {
  if (overlay) syncHorizonAccessibility(overlay, part, lang);
  if (overlay && fixedLayout) {
    const kind = overlay.dataset.orbKind || overlay.dataset.orbRole;
    const variant = overlay.classList.contains('weather-orb-overlay--dropdown') ? 'dropdown' : 'preview';
    const layout = fixedLayout(kind, variant), scale = Number(layout?.scale) || 1;
    if (layout && overlay.dataset.orbLayoutKey !== String(scale)) {
      overlay.dataset.orbLayoutKey = String(scale); overlay.dataset.orbPositionLocked = variant;
      for (const name of ['--orb-left', '--orb-top', '--orb-offset-x', '--orb-offset-y']) overlay.style.removeProperty(name);
      overlay.style.setProperty('--orb-scale-visible', scale.toFixed(3));
      overlay.style.setProperty('--orb-scale-hidden', Math.max(.88, scale - .08).toFixed(3));
    }
  }
  const sky = part?.sky;
  if (!overlay || !Number.isFinite(sky?.x) || !Number.isFinite(sky?.y)) {
    if (overlay) opticalTargets.delete(overlay);
    return;
  }
  opticalTargets.set(overlay, { x: clamp(sky.x, 0, 1), y: clamp(sky.y, 0, 1) });
  overlay.__getWeatherSkyOpticalCenter ||= () => skyOpticalCenter(overlay);
  const region = overlay?.closest('.weather-header-preview,.weather-header-dropdown__hero');
  if (!region) return;
  const isSun = overlay.dataset.orbRole === 'sun';
  const moon = isSun ? region.querySelector('[data-orb-role="moon"]') : null;
  if (moon && !part.active) moon.style.setProperty('--orb-moon-sun-contrast', '1');
  const frame = measureSkyFrame(overlay);
  if (!frame) return;
  installStyle(overlay);
  const { window, orb, computed, scale, lane } = frame;
  opticalTargets.get(overlay).localLane = { left: (lane.left - frame.bounds.left) / scale, right: (lane.right - frame.bounds.left) / scale,
    top: (lane.top - frame.bounds.top) / scale, bottom: (lane.bottom - frame.bounds.top) / scale };
  const radius = orb.width * (isSun ? .247 : .255);
  const translate = computed.translate.split(/\s+/).map(parseFloat);
  const baseX = orb.left + orb.width / 2 - (translate[0] || 0) * scale;
  const baseY = orb.top + orb.height / 2 - (translate[1] || 0) * scale;
  const target = { x: lane.left + (lane.right - lane.left) * clamp(sky.x, 0, 1),
    y: lane.top + (lane.bottom - lane.top) * clamp(sky.y, 0, 1) };
  if (isSun) projectPanoramaSun(frame, sky, radius, target);
  return { overlay, part, moon, target, lane, radius, baseX, baseY, scale, window,
    centerX: orb.left + orb.width / 2, centerY: orb.top + orb.height / 2 };
}

function commitSkyPosition({ overlay, target, baseX, baseY, scale, window, centerX, centerY, lane }) {
  // DOM bounds include an ancestor's scale; CSS translate remains in local pixels.
  const x = (target.x - baseX) / scale, y = (target.y - baseY) / scale;
  const now = window.performance.now(), previous = updates.get(overlay);
  const key = `${x.toFixed(3)}px|${y.toFixed(3)}px`;
  const continuous = previous && now - previous.time < 2500;
  const w = lane.right - lane.left, h = lane.bottom - lane.top;
  // Re-measure major moves (location, forecast, resize) during their transition.
  // Common scroll/curtain transforms cancel in the normalized camera coordinates.
  if (continuous && w > 0 && h > 0 &&
      Math.hypot(target.x - centerX, target.y - centerY) < .25 * scale &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    opticalTargets.get(overlay).path = {
      clock: window.performance, start: now,
      x: clamp((centerX - lane.left) / w, 0, 1), y: clamp((centerY - lane.top) / h, 0, 1),
      dx: (target.x - centerX) / w, dy: (target.y - centerY) / h,
    };
  }
  if (overlay.dataset.orbSky !== 'true') overlay.dataset.orbSky = 'true';
  overlay.style.setProperty('--orb-sky-duration', continuous ? '1s' : '0s');
  if (key !== previous?.key) {
    overlay.style.setProperty('--orb-sky-x', `${x.toFixed(3)}px`);
    overlay.style.setProperty('--orb-sky-y', `${y.toFixed(3)}px`);
  }
  updates.set(overlay, { key, time: now });
}

function applySolarGlare({ moon, part, target, radius, scale, window }, moonPosition) {
  if (!moon || !part.active) return;
  let moonTarget = moonPosition?.target, moonRadius = moonPosition?.radius;
  if (!moonTarget) {
    const box = moon.getBoundingClientRect();
    const translate = window.getComputedStyle(moon).translate.split(/\s+/).map(parseFloat);
    moonTarget = {
      x: box.left + box.width / 2 - (translate[0] || 0) * scale + (parseFloat(moon.style.getPropertyValue('--orb-sky-x')) || 0) * scale,
      y: box.top + box.height / 2 - (translate[1] || 0) * scale + (parseFloat(moon.style.getPropertyValue('--orb-sky-y')) || 0) * scale,
    };
    moonRadius = box.width * .255;
  }
  // Fade glare only when the screen still has too little space for both discs.
  const contrast = solarMoonContrast(Math.hypot(target.x - moonTarget.x, target.y - moonTarget.y), radius, moonRadius, part.opacity);
  moon.style.setProperty('--orb-moon-sun-contrast', contrast.toFixed(4));
}

function separateSkyPair(sun, moon) {
  const left = sun.part.sky.x <= moon.part.sky.x ? sun : moon;
  const right = left === sun ? moon : sun;
  const radii = sun.radius + moon.radius;
  const distance = radii + Math.max(14 * sun.scale, .85 * radii);
  const verticalGap = sun.target.y - moon.target.y;
  if (Math.abs(verticalGap) >= distance) return;
  const horizontalGap = Math.sqrt(distance ** 2 - verticalGap ** 2);
  const shortfall = horizontalGap - (right.target.x - left.target.x);
  if (shortfall <= 0) return;
  const leftRoom = left.target.x - left.lane.left;
  const rightRoom = right.lane.right - right.target.x;
  const moveLeft = Math.min(leftRoom, Math.max(shortfall / 2, shortfall - rightRoom));
  left.target.x -= moveLeft;
  right.target.x += Math.min(rightRoom, shortfall - moveLeft);
}

export function applySkyPosition(overlay, part, fixedLayout, lang = 'en') {
  const position = prepareSkyPosition(overlay, part, fixedLayout, lang);
  if (!position) return;
  commitSkyPosition(position);
  applySolarGlare(position);
}

// The lunar scene samples both distances for the selected hour and observer.
// Apply both sizes before measuring either limb for the ridge and text lanes.
function sizePanoramaDiscs(stack) {
  if (!stack.moon?.classList?.contains('weather-orb-overlay--dropdown')) return;
  const light = stack.moon.__moonScene?.getLightingState?.();
  const nominal = 2 * astronomy.SOLAR_RADIUS_DEG;
  for (const [orb, angle] of [[stack.sun, light?.sunAngularDiameterDeg], [stack.moon, light?.moonAngularDiameterDeg]]) {
    if (!orb) continue;
    // Equal nominal discs while the scene mounts or if its sample is unavailable.
    const scale = Number.isFinite(angle) && angle > 0 ? angle / nominal : 1;
    const value = scale.toFixed(5);
    if (orb.style.getPropertyValue('--orb-disc-scale') !== value) orb.style.setProperty('--orb-disc-scale', value);
  }
}

export function applySkyPositions(stack, moonPart, sunPart, fixedLayout, lang = 'en') {
  sizePanoramaDiscs(stack);
  const moon = prepareSkyPosition(stack.moon, moonPart, fixedLayout, lang);
  const sun = prepareSkyPosition(stack.sun, sunPart, fixedLayout, lang);
  if (moon && sun && moonPart.active && sunPart.active) separateSkyPair(sun, moon);
  if (moon) commitSkyPosition(moon);
  if (sun) {
    commitSkyPosition(sun);
    applySolarGlare(sun, moon);
  }
  return sun?.target;
}

export const skyClock = { ...astronomy, withSkyPresentation, applySkyPosition, applySkyPositions, applySkyFog };
