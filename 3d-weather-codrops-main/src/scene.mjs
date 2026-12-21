/**
 * Reconstructed maintained JavaScript from the deployed authored module.
 * Original JSX/build sources were unavailable; this is not upstream source.
 * Shader, CSS, locale strings, request behavior, and public contracts are retained.
 * Existing dependency runtimes remain explicitly vendored build inputs.
 */
import { r as toInteropDefault } from '../dist-widget/rolldown-runtime-CwX0HnDi.mjs';
import { n as getJsxRuntime, r as getReact } from '../dist-widget/react-vendor-DdSZTPSL.mjs';
import { n as isPartlyCloudy, r as shouldShowSun, t as classifyCondition } from './weather-service.mjs?v=20261201-weather-live-v1';
import { forecastSlotForPeriod, resolveForecastSceneMeta } from './weather-lifecycle.mjs?v=20261201-weather-live-v1';
import { solarPhase, solarPosition } from '../../assets/js/weather-solar-time.js?v=20261201-weather-live-v1';
import {
  C as o,
  D as s,
  E as c,
  O as l,
  S as u,
  T as d,
  _ as f,
  a as p,
  b as m,
  c as h,
  d as g,
  f as _,
  g as v,
  h as y,
  i as b,
  k as x,
  l as S,
  m as C,
  n as w,
  o as T,
  p as E,
  r as D,
  s as O,
  t as k,
  u as A,
  v as j,
  w as M,
  x as N,
  y as P,
} from '../dist-widget/weather-3d-CKX6ob-m.mjs?v=20260728-weather-geo-v8';
const cloudMotionUrl = new URL('../../assets/js/weather-cloud-motion.js', import.meta.url);
cloudMotionUrl.search = new URL(import.meta.url).search;
const cloudMotion = await import(cloudMotionUrl.href);
const cumulusTexture = cloudMotion.cloudSpriteUrl('cumulus');
const deckTexture = cloudMotion.cloudSpriteUrl('deck');
const precipitationMotionUrl = new URL('../../assets/js/weather-precipitation-motion.js', import.meta.url);
precipitationMotionUrl.search = cloudMotionUrl.search;
const { snowSize, snowTumble, blizzardFlakeScale, blizzardVisual, hailParticleDiameter, hailScreenDiameter, hailSizeMm, normalizePrecipitationWind, rainDensityTier, samplePrecipitationVelocity,
  snowPrecipitationProfile } = await import(precipitationMotionUrl.href);

function sceneHasHail({ current, weatherMeta }) {
  return current?.precipitationForm === 'hail' || weatherMeta?.precipitationKind === 'hail' ||
    [89, 90, 96, 99].includes(Number(weatherMeta?.weatherCode)) ||
    /\bhail\b|\bhagel\b|град(?:ом)?(?:\s|$)/i.test(current?.condition?.text || '');
}

function weatherConditionType(text, weather, appearance) {
  const kind = classifyCondition(text || '');
  if (kind === 'stormy') return kind;
  if (sceneHasHail(weather)) return 'rainy';
  // The text classifier alone misses localized forecasts. Use the same
  // observation and condition as the cloud layer for both rendering and ticking.
  const { current, weatherMeta } = weather;
  const form = current?.precipitationForm ?? current?.precipitationKind ?? weatherMeta?.precipitationKind;
  const code = current?.condition?.code ?? weatherMeta?.weatherCode;
  if (appearance?.condition === 'snow' || ['snow', 'fluffy-snow', 'heavy-snow', 'wet-snow', 'blizzard'].includes(form) ||
      [71, 73, 75, 77, 85, 86].includes(Number(weatherMeta?.weatherCode ?? code)) ||
      snowPrecipitationProfile({ kind: form, code, text }) === 'blizzard') return 'snowy';
  return appearance?.condition === 'rain' ? 'rainy' : kind;
}

function useScenePrecipitation() {
  const weather = React.useContext(CloudMotionContext) ?? {};
  const { current, weatherMeta } = weather;
  const form = current?.precipitationForm ?? current?.precipitationKind ?? weatherMeta?.precipitationKind;
  const hail = sceneHasHail(weather);
  const wind = normalizePrecipitationWind({
    speedKph: current?.wind_kph ?? weatherMeta?.windSpeedKph,
    directionDegrees: current?.wind_degree ?? weatherMeta?.windDirection,
    gustKph: current?.gust_kph ?? weatherMeta?.windGustKph ?? weatherMeta?.gustKph,
    verticalMps: current?.verticalWindMps ?? weatherMeta?.verticalWindMps,
    surfacePressure: current?.surfacePressure ?? weatherMeta?.surfacePressure, temperatureC: current?.temp_c,
  });
  return {
    wind, kind: hail ? 'hail' : form,
    maxHailMm: hail ? hailSizeMm(current ?? {}) ?? hailSizeMm(weatherMeta ?? {}) : null,
    code: [1114, 1117].includes(Number(current?.condition?.code)) ? current.condition.code
      : weatherMeta?.weatherCode ?? current?.condition?.code, text: current?.condition?.text,
    rainEvidence: {
      weatherCode: weatherMeta?.weatherCode, conditionCode: current?.condition?.code,
      text: current?.condition?.text, form: current?.precipitationForm ?? weatherMeta?.precipitationKind,
      rateMmPerHour: weatherMeta?.precipitationRateMmPerHour ?? current?.precipitationRateMmPerHour,
    },
    peakRainTier: weatherMeta?.rainDensityTier,
  };
}

const precipitationCanvases = new WeakMap();

function usePrecipitationCanvas() {
  const canvas = N(({ gl }) => gl.domElement);
  React.useEffect(() => {
    precipitationCanvases.set(canvas, (precipitationCanvases.get(canvas) || 0) + 1);
    canvas.dataset.weatherPrecipitationMotion = 'active';
    return () => {
      const remaining = precipitationCanvases.get(canvas) - 1;
      if (remaining > 0) precipitationCanvases.set(canvas, remaining);
      else {
        precipitationCanvases.delete(canvas);
        delete canvas.dataset.weatherPrecipitationMotion;
      }
    };
  }, [canvas]);
  return canvas;
}

function advancePrecipitationTime(motion, delta, speed) {
  const seconds = Math.max(0, Math.min(delta, .4));
  const step = seconds * speed;
  motion.elapsed += step;
  return step;
}

function precipitationBounds(frame, mesh, transform, bounds, left, right, bottom, top, farDepth) {
  bounds.left = left;
  bounds.right = right;
  bounds.bottom = bottom;
  bounds.top = top;
  bounds.radiusPerPixel = 0;
  if (!frame.viewport?.getCurrentViewport || !mesh.parent) return bounds;
  const parent = mesh.parent;
  // Recycle behind the farthest visible plane so a crosswind cannot wrap into mid-frame.
  const farPoint = parent.localToWorld(transform.position.set(0, 0, farDepth));
  const viewport = frame.viewport.getCurrentViewport(frame.camera, farPoint);
  parent.worldToLocal(transform.position.copy(frame.camera.position));
  const centerX = transform.position.x, centerY = transform.position.y;
  const scale = parent.getWorldScale(transform.scale);
  // Project CSS diameters at the particle depth, including the parent's local scale.
  bounds.cameraZ = transform.position.z;
  if (frame.size?.height > 0 && bounds.cameraZ > farDepth && scale.y) {
    bounds.radiusPerPixel = viewport.height / (2 * frame.size.height * Math.abs(scale.y) * (bounds.cameraZ - farDepth));
  }
  const halfWidth = viewport.width / (2 * Math.abs(scale.x)) + .3;
  const halfHeight = viewport.height / (2 * Math.abs(scale.y)) + .3;
  bounds.left = Math.min(left, centerX - halfWidth);
  bounds.right = Math.max(right, centerX + halfWidth);
  bounds.bottom = Math.min(bottom, centerY - halfHeight);
  bounds.top = Math.max(top, centerY + halfHeight);
  return bounds;
}

function precipitationDepthGain(depth, halfDepth) {
  return Math.max(.001, Math.min(1, (halfDepth - Math.abs(depth)) / Math.min(.95, halfDepth * .53)));
}

// The instanced planes tumble in world space. Keep the contour tied to
// each grain and feather its edge for subpixel coverage in the small header.
const blowingSnowVertex = `
  varying vec2 grainLocal;
  varying float grainShape;
  void main() {
    grainLocal = uv * 2.0 - 1.0;
    float scaleX = max(length(instanceMatrix[0].xyz), 0.000001);
    grainShape = clamp((length(instanceMatrix[2].xyz) / scaleX - 0.68) / 0.48, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
// Softly lit aggregates. Each instance varies the position and size of its lobes.
const fallingSnowFragment = `
  varying vec2 grainLocal;
  varying float grainShape;
  void main() {
    vec2 p = grainLocal;
    float shift = grainShape - 0.5;
    float core = length(p * vec2(1.0, 1.17)) - 0.50;
    float left = length(p + vec2(0.43, shift * 0.58)) - (0.32 - 0.15 * shift);
    float right = length(p - vec2(0.39, 0.21 + shift * 0.27)) - (0.34 + 0.13 * shift);
    float tip = length(p + vec2(shift * 0.6 - 0.17, 0.39)) - 0.26;
    float rim = min(min(core, tip), min(left, right));
    float aa = clamp(0.55 * fwidth(rim), 0.08, 0.31);
    float cover = 1.0 - smoothstep(-aa, aa, rim);
    float light = clamp(0.72 - rim * 0.74 + p.y * 0.24 - p.x * 0.12, 0.0, 1.0);
    gl_FragColor = vec4(mix(vec3(0.65, 0.81, 0.94), vec3(1.0), light), cover * light);
  }
`;
const blowingSnowFragment = `
  varying vec2 grainLocal;
  varying float grainShape;
  void main() {
    vec2 p = grainLocal;
    float cluster = smoothstep(0.65, 0.88, grainShape);
    p.y += (grainShape - 0.5) * (p.x * p.x - 0.2) * 0.48;
    float r = length(p) + 0.12 * p.x * p.y;
    vec2 edge = abs(p) - vec2(0.42, 0.31);
    float shape = mix(r, min(r + 0.12, length(edge) + 0.39), cluster);
    float softness = clamp(fwidth(shape) * 0.52, 0.12, 0.32);
    float mask = 1.0 - smoothstep(0.69 - softness, 0.69 + softness, shape);
    float light = clamp(0.83 + p.y * 0.22 - p.x * 0.12 - 0.38 * r, 0.0, 1.0);
    gl_FragColor = vec4(mix(vec3(0.74, 0.85, 0.95), vec3(1.0), light), mask * (0.55 + 0.35 * light));
  }
`;

const waterDropVertex = `
  varying vec2 dropLocal;
  void main() {
    vec3 drop = position;
    float squash = 1.0 - length(instanceMatrix[1].xyz) / length(instanceMatrix[0].xyz);
    float underside = smoothstep(0.0, 1.0, -drop.y);
    // Small droplets stay round. The pressure beneath larger ones lifts and broadens the bottom.
    drop.y += 0.63 * squash * underside;
    drop.xz *= 1.0 + 0.55 * squash * underside;
    dropLocal = drop.xy;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(drop, 1.0);
  }
`;

const waterDropFragment = `
  uniform float rainOpacity;
  varying vec2 dropLocal;
  void main() {
    float light = clamp(0.48 + 0.19 * dropLocal.y - 0.16 * dropLocal.x, 0.0, 1.0);
    vec3 water = mix(vec3(0.43, 0.52, 0.55), vec3(0.79, 0.85, 0.88), light);
    float coverage = mix(0.18, 1.0, smoothstep(0.0, 0.70, 1.0 - dot(dropLocal, dropLocal)));
    gl_FragColor = vec4(water, rainOpacity * coverage);
  }
`;

const rainTrailProfile = [
  { x: 1, y: 0 }, { x: .81, y: .16 }, { x: .52, y: .42 }, { x: .23, y: .72 }, { x: .08, y: .88 }, { x: 0, y: 1 },
];
const rainTrailVertex = `
  varying float trailLocal;
  void main() {
    trailLocal = position.y;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const rainTrailFragment = `
  uniform float rainOpacity;
  varying float trailLocal;
  void main() {
    float coverage = 0.72 * pow(max(0.0, 1.0 - trailLocal), 1.32);
    vec3 tint = mix(vec3(0.68, 0.76, 0.80), vec3(0.57, 0.67, 0.74), trailLocal);
    gl_FragColor = vec4(tint, rainOpacity * coverage);
  }
`;

// Own the slow wind field; the dependency only draws the existing cloud billboards.
function WeatherCloudLayer(props) {
  const { band, puffGrowth = 2, levelTexture, ...cloudProps } = props;
  const weather = React.useContext(CloudMotionContext), { camera, gl, viewport } = N();
  const group = React.useRef(), records = React.useRef([]);
  const position = React.useMemo(() => [...props.position], [props.position[0], props.position[1], props.position[2]]);
  const bounds = React.useMemo(() => [...props.bounds], [props.bounds[0], props.bounds[1], props.bounds[2]]);
  const latitude = Number(weather?.location?.lat), longitude = Number(weather?.location?.lon);
  const seed = cloudMotion.cloudSeed(Number.isFinite(latitude) && Number.isFinite(longitude)
    ? [...position, Math.round(latitude * 100) / 100, Math.round(longitude * 100) / 100] : position);
  const windLayers = weather?.weatherMeta?.cloudWindLayers;
  const bankScale = .91 + ((seed >>> 6) & 255) * (.18 / 255);
  const bankAspect = .94 + ((seed >>> 14) & 255) * (.12 / 255);
  const reflection = seed & 1 ? -1 : 1;
  const placement = (((seed >>> 22) & 127) / 127 - .5) * .14;
  const atmosphere = cloudMotion.resolveCloudAppearance(weather);
  const appearanceTarget = cloudMotion.resolveCloudBandAppearance(atmosphere, band);
  const shallowDeck = levelTexture ?? (cloudMotion.resolveCloudSpriteFamily(atmosphere) === 'deck');
  const motionBand = band ?? (position[2] < -4 ? 2 : position[2] < -2.7 ? 1 : 0);
  // A stratiform sprite already contains multiple clouds. Fewer overlapping copies keep its silhouette visible.
  const segments = shallowDeck ? Math.max(3, Math.round(props.segments * .65)) : props.segments;
  const bases = React.useMemo(() => new WeakMap(), [seed, bounds, props.volume, segments, props.color, puffGrowth]);
  const capture = React.useCallback((record, index) => { records.current[index] = record; }, []);
  const memory = React.useMemo(() => {
    const scratch = new c();
    return { layer: {}, puff: {}, viewport: {}, worldScale: scratch.scale, depthCenter: scratch.position, last: '' };
  }, []);
  const reduced = React.useMemo(() => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), []);
  const flow = React.useMemo(() => cloudMotion.sharedCloudFlow(
    gl.domElement.closest('.weather-header-preview,.weather-header-dropdown > .weather-header-dropdown__scene,.weather-app') || gl.domElement,
    cloudMotion.cloudMotionNow()), [gl]);
  P(() => {
    if (!group.current || document.hidden) return;
    const now = cloudMotion.cloudMotionNow();
    cloudMotion.advanceCloudLayerFlow(flow, reduced?.matches ? flow.time : now, windLayers);
    const key = `${flow.elapsed}:${viewport.width}:${viewport.height}:${props.opacity}:${appearanceTarget.opacity}:${appearanceTarget.flattenY}:${appearanceTarget.spreadX}:${appearanceTarget.lift}`;
    if (reduced?.matches && memory.last === key && records.current.every(record => bases.has(record))) return;
    memory.last = key;
    const parent = group.current.parent;
    parent.getWorldScale(memory.worldScale);
    const depthCenter = memory.depthCenter.set(0, 0, position[2]);
    parent.localToWorld?.(depthCenter);
    const depthViewport = viewport.getCurrentViewport?.(camera, depthCenter) ?? viewport;
    const size = reduced?.matches
      ? Object.assign(memory.viewport, { width: depthViewport.width, height: depthViewport.height, time: now })
      : cloudMotion.smoothCloudViewport(memory.viewport, depthViewport.width, depthViewport.height, now);
    const parentScaleX = Math.max(.01, Math.abs(memory.worldScale.x));
    const parentScaleY = Math.max(.01, Math.abs(memory.worldScale.y));
    const width = size.width / parentScaleX;
    const height = size.height / parentScaleY;
    if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) return;
    const pose = cloudMotion.sampleCloudLayer(flow, seed, .35, memory.layer, motionBand);
    const appearanceState = band === undefined ? flow.appearance ||= {} : (flow.bands ||= [])[band] ||= {};
    const appearance = cloudMotion.smoothCloudAppearance(appearanceState, appearanceTarget, now, reduced?.matches);
    const scaleX = pose.scaleX * appearance.spreadX * bankScale;
    const scaleY = pose.scaleY * appearance.flattenY * bankScale * bankAspect;
    const parentX = (depthCenter.x - (camera?.position.x ?? 0)) / parentScaleX;
    const parentY = (depthCenter.y - (camera?.position.y ?? 0)) / parentScaleY;
    const originX = .5 + placement + (position[0] + parentX) / width;
    const originY = .5 - (position[1] + parentY) / height - appearance.lift;
    // Keep the entire bank beyond the frustum before wrapping, including its billboards.
    const marginX = (bounds[0] + props.volume + puffGrowth) * bankScale * 2.1 / width + .20;
    const billboardRadius = Math.SQRT2 * (props.volume + puffGrowth) * Math.max(scaleY, scaleX * parentScaleX / parentScaleY);
    const marginY = (bounds[1] * scaleY * 1.25 + billboardRadius) / height + .13;
    const centerX = cloudMotion.sampleCloudAdvection(flow, originX, marginX, 1, motionBand);
    const centerY = cloudMotion.sampleCloudVerticalAdvection(flow, originY, marginY, size.height / size.width, 1, motionBand);
    group.current.position.set((centerX - .5) * width - parentX,
      (.5 - centerY) * height - parentY, position[2] + pose.z);
    group.current.scale.set(scaleX, scaleY, 1);
    const age = Math.max(0, flow.elapsed - (flow.origin ?? flow.elapsed));
    records.current.length = segments;
    records.current.forEach((record, index) => {
      let base = bases.get(record);
      if (!base) {
        const key = (cloudMotion.cloudSeed([seed, index + 1]) ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
        base = {
          x: record.position.x, y: record.position.y, z: record.position.z,
          volume: record.volume + puffGrowth, rotation: record.rotation,
          phase: ((key >>> 22) & 1023) / 1024,
          duration: 48 + ((key >>> 14) & 255) * (80 / 255),
          peak: .29 + ((key >>> 6) & 255) * (.36 / 255),
          arcOffset: ((key >>> 2) & 63) / 64,
          core: index % 4 === 0,
        };
        bases.set(record, base);
      }
      const puff = cloudMotion.sampleCloudPuff(flow, seed, index, memory.puff);
      // The bank has a persistent core; its outer billows form and dissolve out of phase.
      const phase = (age / base.duration + base.phase) % 1;
      const progress = phase < base.peak ? phase / base.peak : (1 - phase) / (1 - base.peak);
      const growth = progress * progress * (3 - 2 * progress);
      const arc = (phase + base.arcOffset) * Math.PI * 2;
      const travel = base.core ? .065 : .19;
      const localX = puff.x + Math.sin(arc) * travel;
      const localZ = puff.z + Math.cos(arc) * travel * .57;
      // The closed path keeps position continuous as a new billow forms.
      record.position.set(reflection * (base.x + localX * bounds[0]),
        base.y + puff.y * bounds[1], base.z + localZ * bounds[2]);
      const size = base.core ? .94 + growth * .13 : .78 + growth * .39;
      const density = base.core ? .88 + growth * .16 : .53 + growth * .61;
      record.volume = base.volume * puff.volume * size;
      record.rotation = reflection * (shallowDeck ? Math.sin(base.rotation * 2) * .10 : base.rotation) + puff.rotation;
      record.opacity = Math.min(1, props.opacity * pose.opacity * appearance.opacity * puff.density * density);
    });
    group.current.updateMatrixWorld(true);
  }, -1);
  return React.createElement(O, { ...cloudProps, ref: group, position, bounds, seed, segments, speed: 0, growth: 0, opacity: 1, distribute: capture });
}

// Position the banks across the actual header viewport, including the compact dashboard.
function HeaderCloudBanks({ appearance, isNight }) {
  const { viewport } = N();
  const width = Math.min(42, Math.max(8, viewport.width));
  const height = Math.min(12, Math.max(5, viewport.height));
  const lowerTexture = cloudMotion.resolveCloudSpriteFamily(appearance) === 'deck' ? deckTexture : cumulusTexture;
  const banks = [
    { band: 0, segments: 8, x: .21, y: .09, z: -1.7, width: .19, height: .14, volume: .11, color: isNight ? '#788494' : '#eef3f8', opacity: 1 },
    { band: 1, segments: 9, x: -.22, y: .15, z: -3.4, width: .23, height: .14, volume: .118, color: isNight ? '#788492' : '#ecf1f5', opacity: 1 },
    { band: 0, segments: 5, x: -.45, y: -.04, z: -2.1, width: .12, height: .10, volume: .075, color: isNight ? '#616d7d' : '#cdd9e2', opacity: .8 },
    { band: 2, segments: 7, x: .20, y: .28, z: -4.8, width: .31, height: .10, volume: .115, color: isNight ? '#748397' : '#e5edf5', opacity: .91 },
  ];
  const batches = lowerTexture === deckTexture ? [[deckTexture, banks]] : [
    [cumulusTexture, banks.filter(bank => bank.band === 0)],
    [deckTexture, banks.filter(bank => bank.band > 0)],
  ];
  return React.createElement('group', { renderOrder: 2 },
    batches.map(([texture, layers]) => React.createElement(h, { key: texture, material: d, texture },
      layers.map(bank => React.createElement(WeatherCloudLayer, {
        key: bank.z, band: bank.band, segments: bank.segments, puffGrowth: .4,
        fade: 17, smallestVolume: .66, levelTexture: texture === deckTexture,
        bounds: [width * bank.width, height * bank.height, 1.4],
        volume: width * bank.volume, color: bank.color, opacity: .88 * bank.opacity,
        position: [width * bank.x, height * bank.y, bank.z],
      })),
    )));
}

function panelUsesOnlyExternalLayers(panel, externalClouds, kind, nativeRain) {
  // Stars, the sky and the Sun/Moon in header-panel are already drawn
  // outside Three. Keep the 3D renderer for every effect it still owns.
  if (!panel || !externalClouds) return false;
  return kind === 'cloudy' || kind === 'sunny' || kind === 'foggy' ||
    (kind === 'rainy' && Boolean(nativeRain));
}

function ExternalPanelReady({ weatherData, onSceneReady, recoveryVersion }) {
  // Acknowledge the mounted layers on a presentation tick. A replacement
  // forecast or recovery generation must not inherit an older callback.
  React.useEffect(() => {
    const id = requestAnimationFrame(() => onSceneReady?.(weatherData));
    return () => cancelAnimationFrame(id);
  }, [weatherData, onSceneReady, recoveryVersion]);
  return null;
}

function useHeaderNativeRain(ref, enabled, returnMode = false, expectRain = false) {
  const [ready, setReady] = React.useState(returnMode && enabled ? null : false);
  React.useEffect(() => {
    const region = enabled && ref.current?.closest('.weather-header-preview,.weather-header-dropdown > .weather-header-dropdown__scene');
    // The host imports its rain controller after the first React commit. An
    // absent attribute at that point is not a failed renderer. Keep the
    // recovery layer until the controller responds or the deadline expires.
    const report = value => setReady(expectRain ? { value } : value);
    if (!region) { report(false); return; }
    let waiting = expectRain;
    let deadline;
    const finish = value => {
      waiting = false;
      if (deadline !== undefined) clearTimeout(deadline);
      deadline = undefined;
      report(value);
    };
    const sync = () => {
      const state = region.getAttribute('data-weather-native-rain');
      if (waiting && (!state || state === 'loading')) {
        if (deadline === undefined) deadline = setTimeout(() => finish(false), 4000);
        report(null);
        return;
      }
      if (!expectRain && returnMode && state === 'loading') { report(null); return; }
      const ready = state === 'ready';
      finish(ready && (!returnMode || region.getAttribute('data-weather-native-precipitation') || 'rain'));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(region, { attributes: true, attributeFilter: ['data-weather-native-rain', 'data-weather-native-precipitation'] });
    return () => {
      observer.disconnect();
      if (deadline !== undefined) clearTimeout(deadline);
    };
  }, [ref, enabled, returnMode, expectRain]);
  // A dry-to-wet transition must not reuse the previous dry frame's false.
  return expectRain ? ready?.value ?? null : typeof ready === 'object' ? null : ready;
}

// The rendered sky uses the solar clock, independently of the observation age.
function resolveWeatherScenePhase(weather, nowMs = Date.now(), syncedPhase) {
  const coordinate = value => value === null || value === undefined ||
    (typeof value === 'string' && !value.trim()) ? NaN : Number(value);
  const appearanceTime = weather?.weatherMeta?.appearanceTimeMs;
  if (!Number.isFinite(appearanceTime) && syncedPhase?.phase && syncedPhase.phase !== 'unavailable') return syncedPhase;
  const phase = solarPhase(Number.isFinite(appearanceTime) ? appearanceTime : nowMs, null,
    coordinate(weather?.location?.lat ?? weather?.weatherMeta?.latitude),
    coordinate(weather?.location?.lon ?? weather?.weatherMeta?.longitude));
  if (phase.phase !== 'unavailable') return phase;
  const night = weather?.current?.is_day === 0;
  return { phase: night ? 'night' : 'day', starOpacity: night ? 1 : 0 };
}

function resolveWeatherSceneLightPosition(weather, nowMs) {
  const { lat, lon } = weather?.location || {};
  const { latitude, longitude, appearanceTimeMs } = weather?.weatherMeta || {};
  const coordinate = value => value == null || value === '' ? NaN : Number(value);
  const timeMs = Number.isFinite(appearanceTimeMs) ? appearanceTimeMs : nowMs;
  const { azimuthDeg, elevationDeg } = solarPosition(timeMs, coordinate(lat ?? latitude), coordinate(lon ?? longitude));
  if (!Number.isFinite(elevationDeg)) return [0, 30, 50];

  const azimuth = azimuthDeg * Math.PI / 180;
  const elevation = elevationDeg * Math.PI / 180;
  const horizontal = 85 * Math.cos(elevation);
  return [-horizontal * Math.sin(azimuth), 85 * Math.sin(elevation), -horizontal * Math.cos(azimuth)];
}

function createDecorativeSceneEvents() {
  return { enabled: false, priority: 1 };
}

var React = toInteropDefault(getReact()),
  CloudMotionContext = React.createContext(null),
  createEffectComponent = (e, t = b.NORMAL) =>
    (0, React.forwardRef)(function ({ blendFunction: n, opacity: r, ...i }, a) {
      let o = N(e => e.invalidate),
        s = (0, React.useMemo)(() => new e(i), [i]);
      return (
        (0, React.useLayoutEffect)(() => {
          ((s.blendMode.blendFunction = !n && n !== 0 ? t : n), r !== void 0 && (s.blendMode.opacity.value = r), o());
        }, [n, s.blendMode, o, r]),
        React.createElement(`primitive`, { ref: a, object: s, dispose: null })
      );
    }),
  jsxRuntime = getJsxRuntime(),
  lensFlareShader = {
    fragmentShader: `

  uniform float iTime;
  uniform vec2 lensPosition;
  uniform vec2 iResolution;
  uniform vec3 colorGain;
  uniform float starPoints;
  uniform float glareSize;
  uniform float flareSize;
  uniform float flareSpeed;
  uniform float flareShape;
  uniform float haloScale;
  uniform float opacity;
  uniform bool animated;
  uniform bool anamorphic;
  uniform bool enabled;
  uniform bool secondaryGhosts;
  uniform bool starBurst;
  uniform float ghostScale;
  uniform bool aditionalStreaks;
  uniform sampler2D lensDirtTexture;
  vec2 vxtC;

  float rndf(float n){return fract(sin(n) * 43758.5453123);}float niz(float p){float fl = floor(p);float fc = fract(p);return mix(rndf(fl),rndf(fl + 1.0), fc);}
  vec3 hsv2rgb(vec3 c){vec4 k = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);vec3 p = abs(fract(c.xxx + k.xyz) * 6.0 - k.www);return c.z * mix(k.xxx, clamp(p - k.xxx, 0.0, 1.0), c.y);}
  float satU(float x){return clamp(x, 0.,1.);}vec2 rtU(vec2 naz, float rtn){return vec2(cos(rtn) * naz.x + sin(rtn) * naz.y,cos(rtn) * naz.y - sin(rtn) * naz.x);}
  vec3 drwF(vec2 p, float intensity, float rnd, float speed, int id){float flhos = (1. / 32.) * float(id) * 0.1;float lingrad = distance(vec2(0.), p);float expg = 1. / exp(lingrad * (fract(rnd) * 0.66 + 0.33));vec3 qzTg = hsv2rgb(vec3( fract( (expg * 8.) + speed * flareSpeed + flhos), pow(1.-abs(expg*2.-1.), 0.45), 20.0 * expg * intensity));float internalStarPoints;if(anamorphic){internalStarPoints = 1.0;} else{internalStarPoints = starPoints;}float ams = length(p * flareShape * sin(internalStarPoints * atan(p.x, p.y)));float kJhg = pow(1.-satU(ams), ( anamorphic ? 100. : 12.));kJhg += satU(expg-0.9) * 3.;kJhg = pow(kJhg * expg, 8. + (1.-intensity) * 5.);if(flareSpeed > 0.0){return vec3(kJhg) * qzTg;} else{return vec3(kJhg) * flareSize * 15.;}}
  float ams2(vec3 a, vec3 b) { return abs(a.x - b.x) + abs(a.y - b.y) + abs(a.z - b.z);}vec3 satU(vec3 x){return clamp(x, vec3(0.0), vec3(1.0));}
  float glR(vec2 naz, vec2 pos, float zsi){vec2 mni;if(animated){mni = rtU(naz-pos, iTime * 0.1);} else{mni = naz-pos;}float ang = atan(mni.y, mni.x) * (anamorphic ? 1.0 : starPoints);float ams2 = length(mni);ams2 = pow(ams2, .9);float f0 = 1.0/(length(naz-pos)*(1.0/zsi*16.0)+.2);return f0+f0*(sin((ang))*.2 +.3);}
  float sdHex(vec2 p){p = abs(p);vec2 q = vec2(p.x*2.0*0.5773503, p.y + p.x*0.5773503);return dot(step(q.xy,q.yx), 1.0-q.yx);}float fpow(float x, float k){return x > k ? pow((x-k)/(1.0-k),2.0) : 0.0;}
  vec3 rHx(vec2 naz, vec2 p, float s, vec3 col){naz -= p;if (abs(naz.x) < 0.2*s && abs(naz.y) < 0.2*s){return mix(vec3(0),mix(vec3(0),col,0.1 + fpow(length(naz/s),0.1)*10.0),smoothstep(0.0,0.1,sdHex(naz*20.0/s)));}return vec3(0);}
  vec3 mLs(vec2 naz, vec2 pos){vec2 mni = naz-pos;vec2 zxMp = naz*(length(naz));float ang = atan(mni.x,mni.y);float f0 = .3/(length(naz-pos)*16.0+1.0);f0 = f0*(sin(niz(sin(ang*3.9-(animated ? iTime : 0.0) * 0.3) * starPoints))*.2 );float f1 = max(0.01-pow(length(naz+1.2*pos),1.9),.0)*7.0;float f2 = max(.9/(10.0+32.0*pow(length(zxMp+0.99*pos),2.0)),.0)*0.35;float f22 = max(.9/(11.0+32.0*pow(length(zxMp+0.85*pos),2.0)),.0)*0.23;float f23 = max(.9/(12.0+32.0*pow(length(zxMp+0.95*pos),2.0)),.0)*0.6;vec2 ztX = mix(naz,zxMp, 0.1);float f4 = max(0.01-pow(length(ztX+0.4*pos),2.9),.0)*4.02;float f42 = max(0.0-pow(length(ztX+0.45*pos),2.9),.0)*4.1;float f43 = max(0.01-pow(length(ztX+0.5*pos),2.9),.0)*4.6;ztX = mix(naz,zxMp,-.4);float f5 = max(0.01-pow(length(ztX+0.1*pos),5.5),.0)*2.0;float f52 = max(0.01-pow(length(ztX+0.2*pos),5.5),.0)*2.0;float f53 = max(0.01-pow(length(ztX+0.1*pos),5.5),.0)*2.0;ztX = mix(naz,zxMp, 2.1);float f6 = max(0.01-pow(length(ztX-0.3*pos),1.61),.0)*3.159;float f62 = max(0.01-pow(length(ztX-0.325*pos),1.614),.0)*3.14;float f63 = max(0.01-pow(length(ztX-0.389*pos),1.623),.0)*3.12;vec3 c = vec3(glR(naz,pos, glareSize));vec2 prot;if(animated){prot = rtU(naz - pos, (iTime * 0.1));} else if(anamorphic){prot = rtU(naz - pos, 1.570796);} else {prot = naz - pos;}c += drwF(prot, (anamorphic ? flareSize * 10. : flareSize), 0.1, iTime, 1);c.r+=f1+f2+f4+f5+f6; c.g+=f1+f22+f42+f52+f62; c.b+=f1+f23+f43+f53+f63;c = c*1.3 * vec3(length(zxMp)+.09);c+=vec3(f0);return c;}
  vec3 cc(vec3 clr, float fct,float fct2){float w = clr.x+clr.y+clr.z;return mix(clr,vec3(w)*fct,w*fct2);}float rnd(vec2 p){float f = fract(sin(dot(p, vec2(12.1234, 72.8392) )*45123.2));return f;}float rnd(float w){float f = fract(sin(w)*1000.);return f;}
  float rShp(vec2 p, int N){float f;float a=atan(p.x,p.y)+.2;float b=6.28319/float(N);f=smoothstep(.5,.51, cos(floor(.5+a/b)*b-a)*length(p.xy)* 2.0  -ghostScale);return f;}
  vec3 drC(vec2 p, float zsi, float dCy, vec3 clr, vec3 clr2, float ams2, vec2 esom){float l = length(p + esom*(ams2*2.))+zsi/2.;float l2 = length(p + esom*(ams2*4.))+zsi/3.;float c = max(0.01-pow(length(p + esom*ams2), zsi*ghostScale), 0.0)*10.;float c1 = max(0.001-pow(l-0.3, 1./40.)+sin(l*20.), 0.0)*3.;float c2 =  max(0.09/pow(length(p-esom*ams2/.5)*1., .95), 0.0)/20.;float s = max(0.02-pow(rShp(p*5. + esom*ams2*5. + dCy, 6) , 1.), 0.0)*1.5;clr = cos(vec3(0.44, .24, .2)*16. + ams2/8.)*0.5+.5;vec3 f = c*clr;f += c1*clr;f += c2*clr;f +=  s*clr;return f;}
  vec4 geLC(float x){return vec4(vec3(mix(mix(mix(mix(mix(mix(mix(mix(mix(mix(mix(mix(mix(mix(mix(vec3(0., 0., 0.),vec3(0., 0., 0.), smoothstep(0.0, 0.063, x)),vec3(0., 0., 0.), smoothstep(0.063, 0.125, x)),vec3(0.0, 0., 0.), smoothstep(0.125, 0.188, x)),vec3(0.188, 0.131, 0.116), smoothstep(0.188, 0.227, x)),vec3(0.31, 0.204, 0.537), smoothstep(0.227, 0.251, x)),vec3(0.192, 0.106, 0.286), smoothstep(0.251, 0.314, x)),vec3(0.102, 0.008, 0.341), smoothstep(0.314, 0.392, x)),vec3(0.086, 0.0, 0.141), smoothstep(0.392, 0.502, x)),vec3(1.0, 0.31, 0.0), smoothstep(0.502, 0.604, x)),vec3(.1, 0.1, 0.1), smoothstep(0.604, 0.643, x)),vec3(1.0, 0.929, 0.0), smoothstep(0.643, 0.761, x)),vec3(1.0, 0.086, 0.424), smoothstep(0.761, 0.847, x)),vec3(1.0, 0.49, 0.0), smoothstep(0.847, 0.89, x)),vec3(0.945, 0.275, 0.475), smoothstep(0.89, 0.941, x)),vec3(0.251, 0.275, 0.796), smoothstep(0.941, 1.0, x))),1.0);}
  float diTN(vec2 p){vec2 f = fract(p);f = (f * f) * (3.0 - (2.0 * f));float n = dot(floor(p), vec2(1.0, 157.0));vec4 a = fract(sin(vec4(n + 0.0, n + 1.0, n + 157.0, n + 158.0)) * 43758.5453123);return mix(mix(a.x, a.y, f.x), mix(a.z, a.w, f.x), f.y);}\x20
  float fbm(vec2 p){const mat2 m = mat2(0.80, -0.60, 0.60, 0.80);float f = 0.0;f += 0.5000*diTN(p); p = m*p*2.02;f += 0.2500*diTN(p); p = m*p*2.03;f += 0.1250*diTN(p); p = m*p*2.01;f += 0.0625*diTN(p);return f/0.9375;}\x20
  vec4 geLS(vec2 p){vec2 pp = (p - vec2(0.5)) * 2.0;float a = atan(pp.y, pp.x);vec4 cp = vec4(sin(a * 1.0), length(pp), sin(a * 13.0), sin(a * 53.0));float d = sin(clamp(pow(length(vec2(0.5) - p) * 0.5 + haloScale /2., 5.0), 0.0, 1.0) * 3.14159);vec3 c = vec3(d) * vec3(fbm(cp.xy * 16.0) * fbm(cp.zw * 9.0) * max(max(max(max(0.5, sin(a * 1.0)), sin(a * 3.0) * 0.8), sin(a * 7.0) * 0.8), sin(a * 9.0) * 10.6));c *= vec3(mix(2.0, (sin(length(pp.xy) * 256.0) * 0.5) + 0.5, sin((clamp((length(pp.xy) - 0.875) / 0.1, 0.0, 1.0) + 0.0) * 2.0 * 3.14159) * 1.5) + 0.5) * 0.3275;return vec4(vec3(c * 1.0), d);}
  vec4 geLD(vec2 p){p.xy += vec2(fbm(p.yx * 3.0), fbm(p.yx * 2.0)) * 0.0825;vec3 o = vec3(mix(0.125, 0.25, max(max(smoothstep(0.1, 0.0, length(p - vec2(0.25))),smoothstep(0.4, 0.0, length(p - vec2(0.75)))),smoothstep(0.8, 0.0, length(p - vec2(0.875, 0.125))))));o += vec3(max(fbm(p * 1.0) - 0.5, 0.0)) * 0.5;o += vec3(max(fbm(p * 2.0) - 0.5, 0.0)) * 0.5;o += vec3(max(fbm(p * 4.0) - 0.5, 0.0)) * 0.25;o += vec3(max(fbm(p * 8.0) - 0.75, 0.0)) * 1.0;o += vec3(max(fbm(p * 16.0) - 0.75, 0.0)) * 0.75;o += vec3(max(fbm(p * 64.0) - 0.75, 0.0)) * 0.5;return vec4(clamp(o, vec3(0.15), vec3(1.0)), 1.0);}
  vec4 txL(sampler2D tex, vec2 xtC){if(((xtC.x < 0.) || (xtC.y < 0.)) || ((xtC.x > 1.) || (xtC.y > 1.))){return vec4(0.0);}else{return texture(tex, xtC); }}
  vec4 txD(sampler2D tex, vec2 xtC, vec2 dir, vec3 ditn) {return vec4(txL(tex, (xtC + (dir * ditn.r))).r,txL(tex, (xtC + (dir * ditn.g))).g,txL(tex, (xtC + (dir * ditn.b))).b,1.0);}
  vec4 strB(){vec2 aspXtc = vec2(1.0) - (((vxtC - vec2(0.5)) * vec2(1.0)) + vec2(0.5)); vec2 xtC = vec2(1.0) - vxtC; vec2 ghvc = (vec2(0.5) - xtC) * 0.3 - lensPosition; vec2 ghNm = normalize(ghvc * vec2(1.0)) * vec2(1.0);vec2 haloVec = normalize(ghvc) * 0.6;vec2 hlNm = ghNm * 0.6;vec2 texelSize = vec2(1.0) / vec2(iResolution.xy);vec3 ditn = vec3(-(texelSize.x * 1.5), 0.2, texelSize.x * 1.5);vec4 c = vec4(0.0);for (int i = 0; i < 8; i++) {vec2 offset = xtC + (ghvc * float(i));c += txD(lensDirtTexture, offset, ghNm, ditn) * pow(max(0.0, 1.0 - (length(vec2(0.5) - offset) / length(vec2(0.5)))), 10.0);}vec2 uyTrz = xtC + hlNm; return (c * geLC((length(vec2(0.5) - aspXtc) / length(vec2(haloScale))))) +(txD(lensDirtTexture, uyTrz, ghNm, ditn) * pow(max(0.0, 1.0 - (length(vec2(0.5) - uyTrz) / length(vec2(0.5)))), 10.0));}\x20
  void mainImage(vec4 v,vec2 r,out vec4 i){vec2 g=r-.5;g.y*=iResolution.y/iResolution.x;vec2 l=lensPosition*.5;l.y*=iResolution.y/iResolution.x;vec3 f=mLs(g,l)*20.*colorGain/256.;if(aditionalStreaks){vec3 o=vec3(.9,.2,.1),p=vec3(.3,.1,.9);for(float n=0.;n<10.;n++)f+=drC(g,pow(rnd(n*2e3)*2.8,.1)+1.41,0.,o+n,p+n,rnd(n*20.)*3.+.2-.5,lensPosition);}if(secondaryGhosts){vec3 n=vec3(0);n+=rHx(g,-lensPosition*.25,ghostScale*1.4,vec3(.25,.35,0));n+=rHx(g,lensPosition*.25,ghostScale*.5,vec3(1,.5,.5));n+=rHx(g,lensPosition*.1,ghostScale*1.6,vec3(1));n+=rHx(g,lensPosition*1.8,ghostScale*2.,vec3(0,.5,.75));n+=rHx(g,lensPosition*1.25,ghostScale*.8,vec3(1,1,.5));n+=rHx(g,-lensPosition*1.25,ghostScale*5.,vec3(.5,.5,.25));n+=fpow(1.-abs(distance(lensPosition*.8,g)-.7),.985)*colorGain/2100.;f+=n;}if(starBurst){vxtC=g+.5;vec4 n=geLD(g);float o=1.-clamp(0.5,0.,.5)*2.;n+=mix(n,pow(n*2.,vec4(2))*.5,o);float s=(g.x+g.y)*(1./6.);vec2 d=mat2(cos(s),-sin(s),sin(s),cos(s))*vxtC;n+=geLS(d)*2.;f+=clamp(n.xyz*strB().xyz,.01,1.);}i=enabled?vec4(mix(f,vec3(0),opacity)+v.xyz,v.w):vec4(v);}
`,
  },
  CustomLensFlareEffect = createEffectComponent(
    class extends p {
      constructor({
        blendFunction: e = b.NORMAL,
        enabled: t = !0,
        glareSize: n = 0.2,
        lensPosition: r = [0.01, 0.01],
        iResolution: i = [0, 0],
        starPoints: a = 6,
        flareSize: o = 0.01,
        flareSpeed: s = 0.01,
        flareShape: c = 0.01,
        animated: d = !0,
        anamorphic: f = !1,
        colorGain: p = new u(70, 70, 70),
        lensDirtTexture: m = null,
        haloScale: h = 0.5,
        secondaryGhosts: g = !0,
        aditionalStreaks: _ = !0,
        ghostScale: v = 0,
        opacity: y = 1,
        starBurst: x = !0,
      } = {}) {
        super(`LensFlareEffect`, lensFlareShader.fragmentShader, {
          blendFunction: e,
          uniforms: new Map([
            [`enabled`, new l(t)],
            [`glareSize`, new l(n)],
            [`lensPosition`, new l(r)],
            [`iTime`, new l(0)],
            [`iResolution`, new l(i)],
            [`starPoints`, new l(a)],
            [`flareSize`, new l(o)],
            [`flareSpeed`, new l(s)],
            [`flareShape`, new l(c)],
            [`animated`, new l(d)],
            [`anamorphic`, new l(f)],
            [`colorGain`, new l(p)],
            [`lensDirtTexture`, new l(m)],
            [`haloScale`, new l(h)],
            [`secondaryGhosts`, new l(g)],
            [`aditionalStreaks`, new l(_)],
            [`ghostScale`, new l(v)],
            [`starBurst`, new l(x)],
            [`opacity`, new l(y)],
          ]),
        });
      }
      update(e, t, n) {
        this.uniforms.get(`iTime`).value += n;
      }
    }
  );
function LensFlare({
  position: e = [0, 3, 0],
  blendFunction: t = b.SCREEN,
  glareSize: n = 0.35,
  followMouse: r = !1,
  starPoints: i = 2,
  flareSize: a = 0.5,
  flareSpeed: o = 0.3,
  flareShape: s = 0.02,
  animated: c = !0,
  anamorphic: l = !1,
  colorGain: d = new u(255, 165, 0),
  dirtTextureFile: f = `https://i.ibb.co/c3x4dBy/lens-Dirt-Texture.jpg`,
  haloScale: p = 0.5,
  secondaryGhosts: m = !0,
  aditionalStreaks: h = !0,
  ghostScale: g = 0.3,
  starBurst: _ = !0,
  enabled: y = !0,
  opacity: S = 1,
}) {
  let w = (0, React.useRef)(),
    T = new x(...e),
    E = new x(),
    { viewport: D, raycaster: O } = N(),
    k = C(f),
    A;
  return (
    P(({ scene: e, camera: t, delta: n }) => {
      if (w.current) {
        ((A = T.clone()), A.project(t), E.set(A.x, A.y, A.z), O.setFromCamera(A, t));
        let r = O.intersectObjects(e.children, !0);
        if (r.length > 0) {
          let e = r[0];
          if (e.object.userData && e.object.userData.lensflare === `no-occlusion`)
            v.damp(w.current.uniforms.get(`opacity`), `value`, 1, 0.07, n);
          else {
            let t = e.object.material;
            t
              ? t.transparent && t.opacity < 0.8
                ? v.damp(w.current.uniforms.get(`opacity`), `value`, t.opacity * 0.5, 0.07, n)
                : t.transmission && t.transmission > 0.2
                  ? v.damp(w.current.uniforms.get(`opacity`), `value`, 0.3, 0.07, n)
                  : v.damp(w.current.uniforms.get(`opacity`), `value`, 0, 0.07, n)
              : v.damp(w.current.uniforms.get(`opacity`), `value`, 0, 0.07, n);
          }
        } else v.damp(w.current.uniforms.get(`opacity`), `value`, 1, 0.07, n);
        ((w.current.uniforms.get(`lensPosition`).value.x = E.x),
          (w.current.uniforms.get(`lensPosition`).value.y = E.y));
      }
    }),
    (0, React.useEffect)(() => {
      w.current &&
        ((w.current.uniforms.get(`iResolution`).value.x = D.width),
        (w.current.uniforms.get(`iResolution`).value.y = D.height));
    }, [D]),
    (0, React.useMemo)(
      () =>
        (0, jsxRuntime.jsx)(CustomLensFlareEffect, {
          ref: w,
          iResolution: [D.width, D.height],
          blendFunction: t,
          lensDirtTexture: k,
          glareSize: n,
          starPoints: i,
          flareSize: a,
          flareSpeed: o,
          flareShape: s,
          animated: c,
          anamorphic: l,
          colorGain: d,
          haloScale: p,
          secondaryGhosts: m,
          aditionalStreaks: h,
          ghostScale: g,
          starBurst: _,
          enabled: y,
          opacity: S,
        }),
      [n, t, i, a, o, s, c, l, d, p, m, h, g, _, y, S, k, D.width, D.height]
    )
  );
}
var MOON_ALPHA_VIDEO_URL = new URL(
    `` + new URL(`assets/Moon/moon_alpha_from_mp4.webm`, import.meta.url).href,
    `` + import.meta.url
  ).href,
  getOrbMetrics = (e, t = !1) => {
    let n = typeof window < `u` ? Math.max(320, Math.min(window.innerWidth, 640)) : 390,
      r = (n - 320) / 320;
    if (e)
      return t
        ? {
            x: 1.78 + r * 0.28,
            y: 1.76 + r * 0.1,
            z: -3.08 - r * 0.03,
            scale: 1.5 + r * 0.14,
            lightIntensity: 1.08,
            lightDistance: 16,
            lightColor: `#E6E6FA`,
            lightZ: 5,
          }
        : {
            x: 1.72 + r * 0.3,
            y: 1.72 + r * 0.1,
            z: -3.05 - r * 0.03,
            scale: 1.58 + r * 0.16,
            lightIntensity: 1.46,
            lightDistance: 18,
            lightColor: `#FFB74D`,
            lightZ: 0,
          };
    return t
      ? {
          x: 0,
          y: 4.5,
          z: 0,
          scale: 4,
          lightIntensity: 2,
          lightDistance: 0,
          lightColor: `#E6E6FA`,
          lightZ: 5,
        }
      : {
          x: 0,
          y: 4.5,
          z: 0,
          scale: 4.15,
          lightIntensity: 2.5,
          lightDistance: 25,
          lightColor: `#FFB74D`,
          lightZ: 0,
        };
  },
  useOrbVideo = e => {
    let [t] = (0, React.useState)(() => {
        if (typeof document > `u`) return null;
        let t = document.createElement(`video`);
        return (
          (t.src = e),
          (t.crossOrigin = `anonymous`),
          (t.muted = !0),
          (t.loop = !0),
          (t.autoplay = !0),
          (t.playsInline = !0),
          (t.preload = `auto`),
          t.setAttribute(`muted`, ``),
          t.setAttribute(`playsinline`, ``),
          t
        );
      }),
      n = (0, React.useRef)(null);
    return (
      (0, React.useEffect)(() => {
        if (!t) return;
        let e = () => {
          t.play().catch(() => {});
        };
        return (
          n.current?.pause?.(),
          (n.current = t),
          t.addEventListener(`loadeddata`, e),
          t.addEventListener(`canplay`, e),
          e(),
          () => {
            (t.removeEventListener(`loadeddata`, e), t.removeEventListener(`canplay`, e), t.pause());
          }
        );
      }, [t]),
      t
    );
  },
  renderOrbSprite = (e, t, n) => {
    if (!e) return null;
    let r = getOrbMetrics(t, n);
    return (0, jsxRuntime.jsxs)(`group`, {
      position: [r.x, r.y, r.z],
      renderOrder: t ? 1 : 0,
      children: [
        (0, jsxRuntime.jsx)(`sprite`, {
          scale: [r.scale, r.scale, 1],
          children: (0, jsxRuntime.jsxs)(`spriteMaterial`, {
            transparent: !0,
            depthWrite: !1,
            toneMapped: !1,
            color: t ? `#FFC86A` : `#FFFFFF`,
            children: [
              (0, jsxRuntime.jsx)(`videoTexture`, { attach: `map`, args: [e], flipY: !1 }),
              (0, jsxRuntime.jsx)(`videoTexture`, { attach: `alphaMap`, args: [e], flipY: !1 }),
            ],
          }),
        }),
        (0, jsxRuntime.jsx)(`pointLight`, {
          position: [0, 0, r.lightZ],
          intensity: r.lightIntensity,
          color: r.lightColor,
          distance: r.lightDistance,
        }),
      ],
    });
  },
  LegacySunPlaceholder = () => null,
  LegacyMoonPlaceholder = () => null,
  WeatherClouds = ({
    intensity: e = 0.58,
    speed: t = 0.08,
    portalMode: n = !1,
    compact: r = !1,
    isPartlyCloudy: i = !1,
  }) => {
    const atmosphere = cloudMotion.resolveCloudAppearance(React.useContext(CloudMotionContext));
    const layers = atmosphere.bandCoverage;
    const dominantFamily = cloudMotion.resolveCloudSpriteFamily(atmosphere);
    const hasBrokenRainDeck = atmosphere.condition === 'rain' && atmosphere.coverage < 85;
    const lowerTexture = dominantFamily === 'deck' && !hasBrokenRainDeck ? deckTexture : cumulusTexture;
    const cloudBatches = (banks, foregroundCount) => {
      const batches = lowerTexture === deckTexture ? [[deckTexture, banks]] : [
        [cumulusTexture, banks.slice(0, foregroundCount)],
        [deckTexture, banks.slice(foregroundCount)],
      ];
      return batches.map(([texture, layers]) => ({
        texture,
        children: layers.filter(Boolean).map((layer, index) => (0, jsxRuntime.jsx)(layer.type, {
          ...layer.props, levelTexture: texture === deckTexture,
        }, index)),
      }));
    };
    const showHigh = !i || layers?.[2] > 0;
    let a = { primary: `#FFFFFF`, secondary: `#F8F8F8`, tertiary: `#F0F0F0`, light: `#FAFAFA`, intensity: e },
      c = r && typeof window < `u` && window.innerWidth <= 899;
    return c
      ? (0, jsxRuntime.jsx)(`group`, {
          renderOrder: 2,
          position: [0, 0.5, 0.12],
          scale: [1, 1, 1],
          children: cloudBatches([
              (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                band: 0,
                segments: 18,
                bounds: [1.05, 0.46, 0.66],
                volume: i ? 0.52 : 0.62,
                color: a.primary,
                fade: 22,
                speed: t,
                opacity: a.intensity * 0.76,
                position: [-1.05, 2.05, -2.05],
              }),
              (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                band: 1,
                segments: 14,
                bounds: [0.88, 0.4, 0.58],
                volume: i ? 0.38 : 0.46,
                color: a.secondary,
                fade: 24,
                speed: t * 0.84,
                opacity: a.intensity * 0.6,
                position: [0.1, 1.92, -2.48],
              }),
              showHigh &&
                (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                  band: 2,
                  segments: 11,
                  bounds: [0.72, 0.36, 0.52],
                  volume: 0.32,
                  color: a.tertiary,
                  fade: 26,
                  speed: t * 0.72,
                  opacity: a.intensity * 0.5,
                  position: [-1.48, 1.82, -2.82],
                }),
            ], 1).map(({ texture, children }) => (0, jsxRuntime.jsxs)(h, { material: d, texture, children }, texture)),
        })
      : r
        ? (0, jsxRuntime.jsx)(`group`, {
            renderOrder: 2,
            children: cloudBatches([
                (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                  band: 0,
                  segments: 26,
                  bounds: [2, 0.56, 0.88],
                  volume: i ? 1.28 : 1.55,
                  color: a.primary,
                  fade: 24,
                  speed: t,
                  opacity: a.intensity * 0.8,
                  position: [-0.82, 2.02, -2.02],
                }),
                (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                  band: 1,
                  segments: 20,
                  bounds: [1.5, 0.5, 0.78],
                  volume: i ? 0.95 : 1.14,
                  color: a.secondary,
                  fade: 26,
                  speed: t * 0.84,
                  opacity: a.intensity * 0.64,
                  position: [0.72, 1.78, -2.48],
                }),
                showHigh &&
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 2,
                    segments: 16,
                    bounds: [1.12, 0.46, 0.7],
                    volume: 0.82,
                    color: a.tertiary,
                    fade: 28,
                    speed: t * 0.72,
                    opacity: a.intensity * 0.56,
                    position: [-1.38, 1.58, -2.88],
                  }),
              ], 1).map(({ texture, children }) => (0, jsxRuntime.jsxs)(h, { material: d, texture, children }, texture)),
          })
        : n
          ? (0, jsxRuntime.jsx)(`group`, {
              renderOrder: 2,
              children: cloudBatches([
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 0,
                    segments: 40,
                    bounds: [8, 3, 3],
                    volume: 8,
                    color: a.primary,
                    fade: 50,
                    speed: t,
                    opacity: a.intensity,
                    position: [0, 4, -2],
                  }),
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 1,
                    segments: 35,
                    bounds: [6, 2.5, 2.5],
                    volume: 6,
                    color: a.secondary,
                    fade: 60,
                    speed: t * 0.8,
                    opacity: a.intensity * 0.8,
                    position: [2, 3, -3],
                  }),
                  layers?.[2] > 0 && (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 2,
                    segments: 18,
                    bounds: [7, 2.3, 2.6],
                    volume: 6,
                    color: a.tertiary,
                    fade: 60,
                    opacity: a.intensity * 0.8,
                    position: [-1.5, 3.8, -3.4],
                  }),
                ], 1).map(({ texture, children }) => (0, jsxRuntime.jsxs)(h, { material: d, texture, children }, texture)),
            })
          : (0, jsxRuntime.jsx)(`group`, {
              renderOrder: 2,
              children: cloudBatches([
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 0,
                    segments: 30,
                    bounds: [12, 4, 4],
                    volume: 15,
                    color: a.primary,
                    fade: 50,
                    speed: t,
                    opacity: a.intensity,
                    position: [-5, 4, -2],
                  }),
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 1,
                    segments: 26,
                    bounds: [14, 3, 3],
                    volume: 12,
                    color: a.secondary,
                    fade: 60,
                    speed: t * 0.7,
                    opacity: a.intensity * 0.9,
                    position: [6, 3.5, -1],
                  }),
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 2,
                    segments: 22,
                    bounds: [10, 3, 3],
                    volume: 10,
                    color: a.tertiary,
                    fade: 70,
                    speed: t * 1.1,
                    opacity: a.intensity * 0.8,
                    position: [0, 5.5, -3],
                  }),
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 0,
                    segments: 18,
                    bounds: [8, 2.5, 2.5],
                    volume: 8,
                    color: a.light,
                    fade: 80,
                    speed: t * 0.9,
                    opacity: a.intensity * 0.6,
                    position: [-8, 3, -4],
                  }),
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 2,
                    segments: 16,
                    bounds: [6, 2, 2],
                    volume: 6,
                    color: a.secondary,
                    fade: 90,
                    speed: t * 1.3,
                    opacity: a.intensity * 0.5,
                    position: [8, 6, -2],
                  }),
                  (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                    band: 1,
                    segments: 20,
                    bounds: [9, 2.5, 2.5],
                    volume: 9,
                    color: a.tertiary,
                    fade: 75,
                    speed: t * 0.6,
                    opacity: a.intensity * 0.7,
                    position: [-2, 2.5, -5],
                  }),
                ], 3).map(({ texture, children }) => (0, jsxRuntime.jsxs)(h, { material: d, texture, children }, texture)),
            });
  },
  PARTICLE_EPSILON = 1e-4,
  WeatherRain = ({ count: e = 1e3, compact: t = !1, capacity = e }) => {
    const { wind, kind, maxHailMm, rainEvidence, peakRainTier } = useScenePrecipitation();
    const densityTier = kind === 'hail' ? 1 : rainDensityTier(rainEvidence);
    const tier = kind !== 'hail' && Number.isInteger(peakRainTier) && peakRainTier >= 0 && peakRainTier <= 3
      ? Math.max(densityTier, peakRainTier) : densityTier;
    const rainKind = kind === 'hail' || kind === 'freezing-rain' ? kind
      : tier === 3 ? 'heavy-rain' : tier === 2 ? 'rain-shower' : tier === 0 ? 'drizzle' : 'rain';
    const fullCoverage = rainKind !== 'hail';
    const rainCanvas = usePrecipitationCanvas();
    React.useEffect(() => {
      if (!fullCoverage || !rainCanvas?.closest?.('.weather-header-dropdown__scene')) return undefined;
      rainCanvas.dataset.weatherRainCoverage = 'full';
      return () => { delete rainCanvas.dataset.weatherRainCoverage; };
    }, [fullCoverage, rainCanvas]);
    const targetCount = tier === 3 || kind === 'hail' ? capacity
      : tier === 2 ? Math.min(capacity, Math.max(e, Math.round(capacity * .84))) : e;
    const showTrails = rainKind !== 'hail' && tier > 0;
    const trailCapacity = Math.ceil(capacity / 3);
    const trailMesh = React.useRef();
    const trail = React.useMemo(() => {
      const transform = new c();
      return { transform, up: transform.position.clone().set(0, 1, 0), direction: transform.position.clone() };
    }, []);
    const waterUniforms = React.useMemo(() => ({
      rainOpacity: { value: (t ? .34 : .40) * [1, 1, 1.10, 1.18][tier] },
    }), [t, tier]);
    const reduced = React.useMemo(() => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), []);
    const motion = React.useMemo(() => ({ particle: {}, velocity: {}, bounds: {}, elapsed: 0, visibleCount: 0 }), []);
    let n = (0, React.useRef)(),
      r = (0, React.useRef)(),
      i = (0, React.useRef)(),
      a = (0, React.useRef)(),
      o = (0, React.useRef)([]),
      s = (0, React.useRef)(),
      l = (0, React.useRef)(),
      u = (0, React.useRef)(),
      d = (0, React.useRef)(),
      f = (0, React.useMemo)(() => new c(), []),
      p = (0, React.useMemo)(() => new c(), []),
      m = (0, React.useMemo)(() => new c(), []),
      h = (0, React.useRef)(0),
      g = t ? 5 : 20,
      _ = t ? 1.6 : 20,
      v = t ? -0.46 : 0,
      y = t ? -0.12 : 0,
      b = t ? 2.5 : 20,
      x = t ? 0.35 : 10,
      S = t ? -3.3 : -1.04,
      C = t ? -Math.PI / 2.42 : -Math.PI / 2.34,
      w = t ? S + 0.014 : -1.1,
      T = t ? S + 0.05 : -1.02,
      E = t ? 32 : 80,
      D = t ? 8 : 4,
      O = g * 0.5 + (t ? 0.38 : 1.1),
      k = _ * 0.5 + (t ? 0.32 : 1.1),
      A = (0, React.useMemo)(() => {
        let n = [];
        for (let r = 0; r < capacity; r++) {
          const spawnX = Math.random(), spawnY = Math.random();
          n.push({
            spawnX, spawnY,
            x: (spawnX - .5) * g + v,
            y: spawnY * b + x,
            z: (Math.random() - 0.5) * _ + y,
            mass: Math.random(),
            phase: Math.random() * Math.PI * 2,
            roundness: 0.97 + Math.random() * 0.03,
            thickness: t ? 0.3 + Math.random() * 0.24 : 0.38 + Math.random() * 0.28,
            pitch: (Math.random() - 0.5) * 0.08,
            roll: (Math.random() - 0.5) * 0.12,
          });
        }
        return n;
      }, [t, capacity, x, g, _, b]),
      j = (0, React.useMemo)(
        () =>
          Array.from({ length: E }, () => ({
            active: !1,
            x: 0,
            z: 0,
            age: 1,
            duration: t ? 0.52 : 0.64,
            size: t ? 0.4 : 0.5,
            energy: 1,
            rippleWidth: 1,
            crownLift: 1,
            rotation: 0,
            baseAngle: 0,
            droplets: Array.from({ length: D }, () => ({
              angleJitter: 0,
              radiusMul: 1,
              heightMul: 1,
              speedMul: 1,
              sizeMul: 1,
              lateFall: 0,
            })),
          })),
        [t, D, E]
      ),
      M = (0, React.useMemo)(
        () =>
          t
            ? [
                {
                  offsetX: -1.52,
                  offsetZ: 0.02,
                  phase: 0.08,
                  speed: 0.44,
                  start: 0.48,
                  grow: 0.68,
                  flatten: 0.26,
                  rotation: -0.1,
                },
                {
                  offsetX: 0.18,
                  offsetZ: -0.02,
                  phase: 0.42,
                  speed: 0.52,
                  start: 0.4,
                  grow: 0.82,
                  flatten: 0.22,
                  rotation: 0.06,
                },
                {
                  offsetX: 1.46,
                  offsetZ: 0.04,
                  phase: 0.74,
                  speed: 0.47,
                  start: 0.34,
                  grow: 0.72,
                  flatten: 0.2,
                  rotation: 0.13,
                },
              ]
            : [],
        [t]
      ),
      hideSplashInstance = (e, t, n) => {
        e?.current &&
          (n.position.set(0, -999, 0),
          n.rotation.set(0, 0, 0),
          n.scale.set(PARTICLE_EPSILON, PARTICLE_EPSILON, PARTICLE_EPSILON),
          n.updateMatrix(),
          e.current.setMatrixAt(t, n.matrix));
      },
      I = (e, n) => {
        let r = j[h.current % E];
        ((h.current += 1),
          (r.active = !0),
          (r.x = e),
          (r.z = n),
          (r.age = 0),
          (r.duration = t ? 0.48 + Math.random() * 0.22 : 0.5 + Math.random() * 0.2),
          (r.size = t ? 0.32 + Math.random() * 0.22 : 0.38 + Math.random() * 0.24),
          (r.energy = t ? 0.84 + Math.random() * 0.34 : 1),
          (r.rippleWidth = t ? 0.88 + Math.random() * 0.38 : 1),
          (r.crownLift = t ? 0.84 + Math.random() * 0.26 : 1),
          (r.rotation = Math.random() * Math.PI * 2),
          (r.baseAngle = Math.random() * Math.PI * 2));
        for (let e = 0; e < r.droplets.length; e += 1) {
          let t = r.droplets[e];
          ((t.angleJitter = (Math.random() - 0.5) * 0.9),
            (t.radiusMul = 0.65 + Math.random() * 0.7),
            (t.heightMul = 0.7 + Math.random() * 0.75),
            (t.speedMul = 0.8 + Math.random() * 0.55),
            (t.sizeMul = 0.75 + Math.random() * 0.6),
            (t.lateFall = Math.random() * 0.12));
        }
      };
    return (
      (0, React.useLayoutEffect)(() => {
        if (!(!n.current || !r.current || !i.current)) {
          n.current.count = 0;
          if (trailMesh.current) trailMesh.current.count = 0;
          (A.forEach((e, t) => {
            (f.position.set(e.x, e.y, e.z),
              f.rotation.set(0, 0, 0),
              f.scale.set(1, 1, 1),
              f.updateMatrix(),
              n.current.setMatrixAt(t, f.matrix));
          }),
            (n.current.instanceMatrix.needsUpdate = !0));
          for (let e = 0; e < E; e += 1) hideSplashInstance(r, e, p);
          r.current.instanceMatrix.needsUpdate = !0;
          for (let e = 0; e < E * D; e += 1) hideSplashInstance(i, e, m);
          i.current.instanceMatrix.needsUpdate = !0;
        }
      }, [D, A, E, f, m, p]),
      P((e, a) => {
        if (!n.current || !r.current || !i.current) return;
        const gentle = reduced?.matches;
        const speedScale = gentle ? .38 : 1;
        const step = Math.max(0, Math.min(a, .4)) * speedScale;
        const sampleTime = motion.elapsed + step * .5;
        motion.elapsed += step;
        const { particle, velocity } = motion;
        particle.kind = rainKind;
        const visibleCount = Math.round(targetCount * (gentle ? .65 : 1));
        n.current.count = visibleCount;
        const previousCount = motion.visibleCount;
        motion.visibleCount = visibleCount;
        const { left: oldLeft, right: oldRight, bottom: oldFloor, top: oldCeiling } = motion.bounds;
        const resized = previousCount > 0 && (e.size?.width !== motion.width || e.size?.height !== motion.height);
        motion.width = e.size?.width;
        motion.height = e.size?.height;
        const { left: leftEdge, right: rightEdge, bottom: floor, top: ceiling } =
          precipitationBounds(e, n.current, f, motion.bounds, -O, O, w, b + x, -k);
        const spanX = rightEdge - leftEdge;
        const spanY = ceiling - floor;
        const useCatchSurface = tier < 2 || !fullCoverage || floor === w;
        const hail = rainKind === 'hail';
        const dropletScale = t ? .030 : .047;
        const wake = trailMesh.current;
        let trailCount = 0;
        if (
          (A.forEach((e, r) => {
            if (r >= visibleCount) return;
            particle.mass = e.mass;
            particle.phase = e.phase;
            particle.hailMm = hail ? hailParticleDiameter(maxHailMm, e.mass) : null;
            samplePrecipitationVelocity(wind, sampleTime, particle, velocity);
            if (r >= previousCount) {
              e.x = leftEdge + e.spawnX * spanX;
              e.y = floor + e.spawnY * (ceiling - floor);
            } else if (resized) {
              e.x = leftEdge + (e.x - oldLeft) * spanX / (oldRight - oldLeft);
              e.y = floor + (e.y - oldFloor) * (ceiling - floor) / (oldCeiling - oldFloor);
            }
            const lastY = e.y;
            e.y -= velocity.fallMps * step;
            e.x += velocity.crossMps * step;
            e.z += velocity.depthMps * step;
            if (e.z > k) e.z = -k + (e.z - k) % (2 * k);
            else if (e.z < -k) e.z = k - (-k - e.z) % (2 * k);
            if (useCatchSurface && lastY >= w && e.y < w && e.x > -O && e.x < O) I(e.x, e.z);
            // Recycle outside the frustum, preserving the distance flown past the edge.
            const verticalExit = e.y < floor || e.y > ceiling;
            if (verticalExit || e.x > rightEdge || e.x < leftEdge) {
              if (verticalExit) {
                e.x = leftEdge + Math.random() * spanX;
                e.y = e.y < floor ? ceiling - (floor - e.y) % spanY : floor + (e.y - ceiling) % spanY;
              } else {
                e.x = e.x > rightEdge ? leftEdge + (e.x - rightEdge) % spanX : rightEdge - (leftEdge - e.x) % spanX;
                e.y = floor + Math.random() * spanY;
              }
              e.z = (Math.random() - .5) * _ + y;
              e.phase = Math.random() * Math.PI * 2;
              e.mass = Math.random();
              if (hail) particle.hailMm = hailParticleDiameter(maxHailMm, e.mass);
            }
            const flatten = hail ? .82 + .16 * e.mass : rainKind === 'drizzle' ? 1 - e.mass * .04 : 1 - e.mass * .20;
            const size = hail
              ? hailScreenDiameter(particle.hailMm, .5 + e.z / (2 * k)) *
                (motion.bounds.radiusPerPixel ? Math.max(0, motion.bounds.cameraZ - e.z) * motion.bounds.radiusPerPixel : .008)
              : dropletScale * e.thickness * (.89 + e.mass * .24);
            const radius = size * precipitationDepthGain(e.z, k);
            (f.position.set(e.x, e.y, e.z),
              hail ? f.rotation.set(e.phase + sampleTime * 2, sampleTime * e.mass, e.roll * 20 + sampleTime * 3)
                : f.rotation.set(e.pitch + Math.atan2(velocity.depthMps, Math.abs(velocity.fallMps)) * 0.3,
                  0, e.roll + Math.atan2(velocity.crossMps, Math.abs(velocity.fallMps)) * 0.3),
              f.scale.set(radius, radius * e.roundness * flatten, hail ? radius * (.94 + e.pitch * 2) : radius),
              f.updateMatrix(),
              n.current.setMatrixAt(r, f.matrix));
            if (wake && r % 3 === 0 && e.mass > .42 && velocity.fallMps > 4.7) {
              const { transform, up, direction } = trail;
              const speed = Math.hypot(velocity.crossMps, velocity.fallMps, velocity.depthMps);
              // Fixed exposure in seconds, independent of the frame interval.
              const length = Math.min(3.95 * radius, speed * (gentle ? .005 : .013));
              direction.set(-velocity.crossMps, velocity.fallMps, -velocity.depthMps).divideScalar(speed);
              transform.position.copy(f.position).addScaledVector(direction, radius * .62);
              transform.quaternion.setFromUnitVectors(up, direction);
              transform.scale.set(radius * .21, length, radius * .21);
              transform.updateMatrix();
              wake.setMatrixAt(trailCount++, transform.matrix);
            }
          }),
          (n.current.instanceMatrix.needsUpdate = !0),
          wake && (wake.count = trailCount, wake.instanceMatrix.needsUpdate = !0),
          j.forEach((e, n) => {
            if (!e.active) {
              hideSplashInstance(r, n, p);
              for (let e = 0; e < D; e += 1) hideSplashInstance(i, n * D + e, m);
              return;
            }
            e.age += step;
            let o = e.age / e.duration;
            if (o >= 1) {
              ((e.active = !1), hideSplashInstance(r, n, p));
              for (let e = 0; e < D; e += 1) hideSplashInstance(i, n * D + e, m);
              return;
            }
            let s = (t ? 0.35 : 0.2) + o * (t ? 1.15 : 1) * e.size * e.energy * e.rippleWidth;
            (p.position.set(e.x, T, e.z),
              p.rotation.set(C, 0, e.rotation),
              p.scale.set(s, s, 1),
              p.updateMatrix(),
              r.current.setMatrixAt(n, p.matrix));
            for (let r = 0; r < D; r += 1) {
              let a = n * D + r,
                s = e.droplets[r],
                c = Math.min((o - s.lateFall) / 0.58, 1);
              if (c <= 0 || c >= 1) {
                hideSplashInstance(i, a, m);
                continue;
              }
              let l = Math.min(c * s.speedMul, 1),
                u = e.baseAngle + (r / D) * Math.PI * 2 + s.angleJitter,
                d = (t ? 0.05 : 0.06) + l * (t ? 0.3 : 0.26) * e.energy * e.rippleWidth * s.radiusMul,
                f = Math.sin(l * Math.PI),
                p = (l > 0.5 ? ((1 - l) * 2) ** 1.35 / 2 + 0.5 : f) * f * 0.28 * e.energy * e.crownLift * s.heightMul,
                h = Math.max((t ? 0.028 : 0.05) * (1 - l * 0.72) * s.sizeMul, PARTICLE_EPSILON),
                g = Math.max((t ? 0.086 : 0.12) * (1 - l * 0.64) * e.energy * s.sizeMul, PARTICLE_EPSILON);
              (m.position.set(e.x + Math.cos(u) * d, T + p, e.z + Math.sin(u) * d),
                m.rotation.set(0.18 + e.energy * 0.08 + l * 0.4, 0, u),
                m.scale.set(h, g, h),
                m.updateMatrix(),
                i.current.setMatrixAt(a, m.matrix));
            }
          }),
          (r.current.instanceMatrix.needsUpdate = !0),
          (i.current.instanceMatrix.needsUpdate = !0),
          t)
        ) {
          let e = 1 + Math.sin(c * 1.02) * 0.034 + Math.sin(c * 2.7) * 0.012,
            t = 1 + Math.cos(c * 1.24) * 0.028 + Math.cos(c * 3.1) * 0.01,
            n = Math.sin(c * 0.84) * 0.07;
          (s.current && s.current.scale.set(4.88 * e, 0.82 * (1 + Math.cos(c * 0.92) * 0.046), 1),
            l.current && l.current.scale.set(4.22 * t, 0.62 * (1 + Math.sin(c * 1.14) * 0.038), 1),
            u.current &&
              ((u.current.position.x = 0.68 + n),
              u.current.scale.set(1.87 * (1 + Math.sin(c * 1.46) * 0.06), 0.125, 1)),
            d.current && d.current.scale.set(5.16 * (1 + Math.cos(c * 0.78) * 0.026), 0.9, 1),
            o.current.forEach((e, t) => {
              let n = M[t];
              if (!e || !n) return;
              let r = (c * n.speed + n.phase) % 1,
                i = n.start + r * n.grow;
              ((e.position.x = n.offsetX + Math.sin(c * (0.46 + t * 0.08)) * 0.03),
                (e.position.z = n.offsetZ + Math.cos(c * (0.54 + t * 0.07)) * 0.015),
                (e.rotation.z = n.rotation + Math.sin(c * (0.4 + t * 0.06)) * 0.04),
                e.scale.set(i, i * n.flatten, 1),
                (e.material.opacity = (1 - r) * 0.05));
            }));
        }
      }),
      (0, jsxRuntime.jsxs)(`group`, {
        children: [
          t &&
            (0, jsxRuntime.jsxs)(`group`, {
              ref: a,
              position: [-0.46, S, -0.12],
              rotation: [C, 0, -0.035],
              children: [
                M.map((e, t) =>
                  (0, jsxRuntime.jsxs)(
                    `mesh`,
                    {
                      ref: e => {
                        o.current[t] = e;
                      },
                      position: [e.offsetX, 0.012, e.offsetZ],
                      rotation: [0, 0, e.rotation],
                      scale: [e.start, e.start * e.flatten, 1],
                      renderOrder: 0,
                      children: [
                        (0, jsxRuntime.jsx)(`ringGeometry`, { args: [0.76, 1, 40] }),
                        (0, jsxRuntime.jsx)(`meshBasicMaterial`, {
                          color: `#d4f0ff`,
                          transparent: !0,
                          opacity: 0,
                          depthWrite: !1,
                          depthTest: !1,
                          blending: 2,
                        }),
                      ],
                    },
                    `ambient-ripple-${t}`
                  )
                ),
                (0, jsxRuntime.jsxs)(`mesh`, {
                  ref: s,
                  scale: [4.88, 0.82, 1],
                  renderOrder: 0,
                  children: [
                    (0, jsxRuntime.jsx)(`circleGeometry`, { args: [1, 48] }),
                    (0, jsxRuntime.jsx)(`meshBasicMaterial`, {
                      color: `#274758`,
                      transparent: !0,
                      opacity: 0.12,
                      depthWrite: !1,
                      depthTest: !1,
                    }),
                  ],
                }),
                (0, jsxRuntime.jsxs)(`mesh`, {
                  ref: l,
                  position: [0.16, 0.008, 0.02],
                  scale: [4.22, 0.62, 1],
                  renderOrder: 0,
                  children: [
                    (0, jsxRuntime.jsx)(`circleGeometry`, { args: [1, 48] }),
                    (0, jsxRuntime.jsx)(`meshBasicMaterial`, {
                      color: `#4f86a7`,
                      transparent: !0,
                      opacity: 0.1,
                      depthWrite: !1,
                      depthTest: !1,
                    }),
                  ],
                }),
                (0, jsxRuntime.jsxs)(`mesh`, {
                  ref: u,
                  position: [0.68, 0.016, 0.05],
                  scale: [1.87, 0.125, 1],
                  renderOrder: 0,
                  children: [
                    (0, jsxRuntime.jsx)(`circleGeometry`, { args: [1, 40] }),
                    (0, jsxRuntime.jsx)(`meshBasicMaterial`, {
                      color: `#dff6ff`,
                      transparent: !0,
                      opacity: 0.12,
                      depthWrite: !1,
                      depthTest: !1,
                      blending: 2,
                    }),
                  ],
                }),
                (0, jsxRuntime.jsxs)(`mesh`, {
                  ref: d,
                  position: [-0.05, 0.004, 0.01],
                  scale: [5.16, 0.9, 1],
                  renderOrder: 0,
                  children: [
                    (0, jsxRuntime.jsx)(`ringGeometry`, { args: [0.78, 1, 48] }),
                    (0, jsxRuntime.jsx)(`meshBasicMaterial`, {
                      color: `#a9e7ff`,
                      transparent: !0,
                      opacity: 0.045,
                      depthWrite: !1,
                      depthTest: !1,
                      blending: 2,
                    }),
                  ],
                }),
              ],
            }),
          showTrails && (0, jsxRuntime.jsxs)(`instancedMesh`, {
            ref: trailMesh,
            args: [null, null, trailCapacity], count: 0, frustumCulled: false, renderOrder: 1,
            children: [
              (0, jsxRuntime.jsx)(`latheGeometry`, { args: [rainTrailProfile, 6] }),
              (0, jsxRuntime.jsx)(`shaderMaterial`, {
                vertexShader: rainTrailVertex, fragmentShader: rainTrailFragment,
                uniforms: waterUniforms, transparent: true, depthWrite: false,
              }),
            ],
          }),
          (0, jsxRuntime.jsxs)(`instancedMesh`, {
            ref: n,
            args: [null, null, capacity], frustumCulled: false, renderOrder: 1.1,
            children: [
              (0, jsxRuntime.jsx)(`sphereGeometry`, { args: [1, 8, 6] }),
              rainKind === 'hail' ? (0, jsxRuntime.jsx)(`meshPhongMaterial`, {
                color: `#b9c9d1`,
                specular: `#dce6eb`,
                shininess: 78,
                emissive: `#41515c`,
                emissiveIntensity: 0.15,
                transparent: !0,
                opacity: (t ? 0.38 : 0.46) * [1, 1, 1.12, 1.23][tier],
                depthWrite: !1,
              }) : (0, jsxRuntime.jsx)(`shaderMaterial`, {
                vertexShader: waterDropVertex, fragmentShader: waterDropFragment,
                uniforms: waterUniforms, transparent: true, depthWrite: false,
              }),
            ],
          }),
          (0, jsxRuntime.jsxs)(`instancedMesh`, {
            ref: r,
            args: [null, null, E],
            renderOrder: 1,
            children: [
              (0, jsxRuntime.jsx)(`ringGeometry`, { args: [0.48, 1.26, 32] }),
              (0, jsxRuntime.jsx)(`meshBasicMaterial`, {
                color: `#e8f8ff`,
                transparent: !0,
                opacity: t ? 0.55 : 0.32,
                depthWrite: !1,
                depthTest: !1,
                blending: 2,
              }),
            ],
          }),
          (0, jsxRuntime.jsxs)(`instancedMesh`, {
            ref: i,
            args: [null, null, E * D],
            renderOrder: 1,
            children: [
              (0, jsxRuntime.jsx)(`sphereGeometry`, { args: [1, 8, 8] }),
              (0, jsxRuntime.jsx)(`meshBasicMaterial`, {
                color: `#f4fcff`,
                transparent: !0,
                opacity: t ? 0.72 : 0.38,
                depthWrite: !1,
                depthTest: !1,
                blending: 2,
              }),
            ],
          }),
        ],
      })
    );
  },
  WeatherSnow = ({ count = 500, compact: t = !1 }) => {
    const { wind, kind, code, text } = useScenePrecipitation();
    const profile = snowPrecipitationProfile({ kind, code, text });
    const blizzard = profile === 'blizzard';
    const flakeRadius = t ? .038 : .05;
    const e = Math.round(count * (blizzard ? 1.85 : profile === 'heavy-snow' ? 2.2 : 1))
      * (blizzard ? blizzardVisual.density : 1);
    usePrecipitationCanvas();
    const reduced = React.useMemo(() => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), []);
    const motion = React.useMemo(() => ({ particle: {}, velocity: {}, bounds: {}, elapsed: 0 }), []);
    let n = (0, React.useRef)(),
      r = (0, React.useMemo)(() => new c(), []),
      i = t ? 8.2 : 20,
      a = t ? 5.8 : 20,
      o = t ? 4.6 : 20,
      s = t ? 0.78 : 10,
      l = t ? -2.34 : -1,
      u = (0, React.useMemo)(() => {
        let n = [];
        for (let r = 0; r < e; r++)
          n.push({
            x: (Math.random() - 0.5) * i,
            y: Math.random() * o + s,
            z: (Math.random() - 0.5) * a,
            mass: Math.random(),
            phase: Math.random() * Math.PI * 2,
            flatness: 0.27 + Math.random() * 0.49,
            spread: 0.68 + Math.random() * 0.48,
            spin: 0.6 + Math.random() * 2.1,
          });
        return n;
      }, [t, e, s, i, a, o]);
    return (
      P((frame, delta) => {
        if (!n.current) return;
        const gentle = reduced?.matches;
        const step = advancePrecipitationTime(motion, delta, (t ? .75 : 1) * (gentle ? .38 : blizzard ? blizzardVisual.speed : 1));
        const elapsed = motion.elapsed;
        const halfWidth = i / 2 + .25, halfDepth = a / 2 + .25;
        const { left, right, bottom, top } =
          precipitationBounds(frame, n.current, r, motion.bounds, -halfWidth, halfWidth, l, o + s, -halfDepth);
        const spanX = right - left, spanY = top - bottom;
        const steps = Math.max(1, Math.ceil(step * 10)), dt = step / steps;
        const { particle, velocity } = motion;
        n.current.count = Math.round(e * (gentle ? .65 : 1));
        const seedCoverage = motion.flakes !== u;
        motion.flakes = u;
        u.forEach((flake, index) => {
          if (seedCoverage) {
            flake.x = left + (flake.x / i + .5) * spanX;
            flake.y = bottom + (flake.y - s) / o * (top - bottom);
          }
          if (index >= n.current.count) return;
          particle.kind = profile === 'snow' && flake.mass < 0.33 ? 'fluffy-snow' : profile;
          particle.mass = flake.mass;
          particle.phase = flake.phase;
          for (let part = 0; part < steps; part++) {
            const time = elapsed - step + (part + .5) * dt;
            samplePrecipitationVelocity(wind, time, particle, velocity);
            flake.x += velocity.crossMps * dt;
            flake.y -= velocity.fallMps * dt;
            flake.z += velocity.depthMps * dt;
          }
          if (flake.x > right) flake.x = left + (flake.x - right) % spanX;
          else if (flake.x < left) flake.x = right - (left - flake.x) % spanX;
          if (flake.z > halfDepth) flake.z = -halfDepth + (flake.z - halfDepth) % (2 * halfDepth);
          else if (flake.z < -halfDepth) flake.z = halfDepth - (-halfDepth - flake.z) % (2 * halfDepth);
          if (flake.y < bottom || flake.y > top) {
            flake.y = flake.y < bottom ? top - (bottom - flake.y) % spanY : bottom + (flake.y - top) % spanY;
            flake.x = left + Math.random() * spanX;
            flake.z = (Math.random() - .5) * a;
          }
          const gain = precipitationDepthGain(flake.z, halfDepth);
          const size = blizzard ? blizzardFlakeScale((.59 + flake.mass * .78) * gain, flakeRadius, flake, motion.bounds)
            : snowSize(profile, flake.mass, flake.phase) * gain;
          const spin = elapsed * flake.spin + flake.phase;
          r.position.set(flake.x, flake.y, flake.z);
          if (blizzard) {
            r.rotation.set(.63 * Math.sin(spin * 1.19), 0, flake.spin < 1.6 ? spin : -spin);
            r.scale.set(size, size * (.58 + .5 * flake.flatness), size * flake.spread);
          } else {
            const wet = profile === 'wet-snow';
            const turn = snowTumble(profile, flake.mass, flake.phase, elapsed);
            const { cameraZ, radiusPerPixel } = motion.bounds;
            const limit = (wet ? 6.5 : 5.5) * Math.max(0, cameraZ - flake.z) * radiusPerPixel;
            const extent = radiusPerPixel ? Math.min(size, limit / flakeRadius) : size;
            r.rotation.set(turn * (wet ? .45 : .89), 0, flake.phase + turn * flake.spin * (wet ? .19 : .38));
            r.scale.set(extent, extent * (.54 + .52 * flake.flatness), extent * flake.spread);
          }
          r.updateMatrix();
          n.current.setMatrixAt(index, r.matrix);
        });
        n.current.instanceMatrix.needsUpdate = !0;
      }),
      (0, jsxRuntime.jsxs)(`instancedMesh`, {
        ref: n,
        args: [null, null, e],
        children: [
          (0, jsxRuntime.jsx)('planeGeometry', { args: [2 * flakeRadius, 2 * flakeRadius] }),
          (0, jsxRuntime.jsx)('shaderMaterial', {
            vertexShader: blowingSnowVertex, fragmentShader: blizzard ? blowingSnowFragment : fallingSnowFragment,
            transparent: true, depthWrite: false,
          }),
        ],
      })
    );
  },
  WeatherLightning = ({ compact: e = !1, externalRain = false, externalClouds = false }) => {
    let t = (0, React.useRef)(),
      n = (0, React.useRef)();
    const pulse = React.useRef(null), motion = React.useRef(null);
    return (
      P((_, delta) => {
        if (!n.current) return;
        motion.current ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? { matches: false };
        if (document.hidden || motion.current.matches) {
          pulse.current = null;
          n.current.intensity = 0;
          return;
        }
        const current = pulse.current ||= { elapsed: 0 };
        n.current.intensity = cloudMotion.advanceStormFlash(current, delta);
        if (n.current.intensity > 0) n.current.position.x = current.x;
      }),
      e
        ? (0, jsxRuntime.jsxs)(`group`, {
            children: [
              !externalClouds && (0, jsxRuntime.jsx)(`group`, {
                ref: t,
                renderOrder: 2,
                children: (0, jsxRuntime.jsxs)(h, {
                  material: d,
                  texture: cumulusTexture,
                  children: [
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 36,
                      bounds: [5.4, 1, 2.2],
                      volume: 4.5,
                      color: `#8A8A8A`,
                      fade: 30,
                      speed: 0.17,
                      opacity: 0.68,
                      position: [-0.94, 4.28, -2.28],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 30,
                      bounds: [4.15, 0.84, 2],
                      volume: 3.25,
                      color: `#9A9A9A`,
                      fade: 32,
                      speed: 0.14,
                      opacity: 0.62,
                      position: [1.72, 3.88, -2.86],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 28,
                      bounds: [3.45, 0.76, 1.8],
                      volume: 2.6,
                      color: `#777777`,
                      fade: 34,
                      speed: 0.16,
                      opacity: 0.58,
                      position: [-2.36, 3.62, -3.34],
                    }),
                  ],
                }),
              }),
              !externalRain && (0, jsxRuntime.jsx)(WeatherRain, { count: 210, capacity: 300, compact: !0 }),
              (0, jsxRuntime.jsx)(`pointLight`, {
                ref: n,
                position: [0, 4.82, -4.2],
                intensity: 0,
                color: `#e6d8b3`,
                distance: 18,
                decay: 0.85,
              }),
            ],
          })
        : (0, jsxRuntime.jsxs)(`group`, {
            children: [
              !externalClouds && (0, jsxRuntime.jsx)(`group`, {
                ref: t,
                renderOrder: 2,
                children: (0, jsxRuntime.jsxs)(h, {
                  material: d,
                  texture: cumulusTexture,
                  children: [
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [12, 3, 3],
                      volume: 10,
                      color: `#8A8A8A`,
                      fade: 100,
                      speed: 0.2,
                      opacity: 0.8,
                      position: [-3, 4, -2],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [12, 3, 3],
                      volume: 10,
                      color: `#9A9A9A`,
                      fade: 100,
                      speed: 0.15,
                      opacity: 0.7,
                      position: [3, 3, -1],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [10, 3, 3],
                      volume: 10,
                      color: `#7A7A7A`,
                      fade: 100,
                      speed: 0.25,
                      opacity: 0.9,
                      position: [0, 5, -3],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [8, 2, 2],
                      volume: 10,
                      color: `#8A8A8A`,
                      fade: 80,
                      speed: 0.18,
                      opacity: 0.6,
                      position: [-4, 3, -4],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [9, 2, 2],
                      volume: 10,
                      color: `#9A9A9A`,
                      fade: 80,
                      speed: 0.22,
                      opacity: 0.7,
                      position: [4, 4, -2],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [6, 2, 2],
                      volume: 10,
                      color: `#858585`,
                      fade: 60,
                      speed: 0.16,
                      opacity: 0.5,
                      position: [2, 6, -5],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [10, 3, 3],
                      volume: 10,
                      color: `#777777`,
                      fade: 70,
                      speed: 0.14,
                      opacity: 0.6,
                      position: [-5, 7, -3],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [9, 2.5, 2.5],
                      volume: 10,
                      color: `#888888`,
                      fade: 75,
                      speed: 0.19,
                      opacity: 0.7,
                      position: [5, 7.5, -4],
                    }),
                    (0, jsxRuntime.jsx)(WeatherCloudLayer, {
                      segments: 20,
                      bounds: [8, 2.5, 2.5],
                      volume: 10,
                      color: `#7A7A7A`,
                      fade: 65,
                      speed: 0.17,
                      opacity: 0.65,
                      position: [0, 7, -3.5],
                    }),
                  ],
                }),
              }),
              !externalRain && (0, jsxRuntime.jsx)(WeatherRain, { count: 2100, capacity: 3000 }),
              (0, jsxRuntime.jsx)(`pointLight`, {
                ref: n,
                position: [0, 6, -5.5],
                intensity: 0,
                color: `#e6d8b3`,
                distance: 30,
                decay: 0.8,
                castShadow: !0,
              }),
            ],
          })
    );
  },
  WeatherIcon = ({
    weatherData: e,
    isLoading: t,
    portalMode: n = !1,
    showConditionLabel: i = !0,
    variant: o = `default`,
    externalRain = false,
    externalMixed = false,
    externalClouds = false,
    cloudAppearance = cloudMotion.resolveCloudAppearance(e),
    isNight = false,
  }) => {
    let s = isNight,
      c = e?.current?.condition?.text,
      l = cloudAppearance.clearSky ? 'sunny' : e ? weatherConditionType(c, e, cloudAppearance) : null,
      particleDensity = cloudMotion.precipitationParticleDensity(e),
      u = o === `header`,
      d = o === `header-panel`,
      f = u;
    const renderClouds = props => externalClouds || cloudAppearance.clearSky ? null : (0, jsxRuntime.jsx)(WeatherClouds, props);
    return t || !e
      ? null
      : (0, jsxRuntime.jsx)(CloudMotionContext.Provider, { value: e, children: (0, jsxRuntime.jsxs)(`group`, {
          scale: n ? 0.4 : u ? [1.22, 1.22, 1] : d ? 0.88 : 1,
          position: n ? [0, -1.8, 0] : u ? [0, -0.48, 0.12] : d ? [-0.45, 0.1, 0] : [0, 0, 0],
          children: [
            (() => {
              let e = isPartlyCloudy(c) || l === `sunny` && cloudAppearance.coverage > 0;
              // The continuous overcast surface is composed by the lifecycle outside the canvas.
              if (cloudAppearance.condition === 'overcast' && l !== 'snowy') return null;
              if ((u || d) && cloudAppearance.condition === 'broken' && (cloudAppearance.measured || e || l === 'cloudy')) {
                return !externalClouds && cloudAppearance.opacity > 0 ? React.createElement(HeaderCloudBanks, { appearance: cloudAppearance, isNight: s }) : null;
              }
              return l === `sunny`
                ? e
                  ? (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                      children: [
                        s
                          ? (0, jsxRuntime.jsx)(LegacyMoonPlaceholder, { compact: f })
                          : (0, jsxRuntime.jsx)(LegacySunPlaceholder, { compact: f }),
                        renderClouds({
                          intensity: f ? 0.44 : 0.5,
                          speed: 0.1,
                          isPartlyCloudy: !0,
                          portalMode: n,
                          compact: f,
                        }),
                      ],
                    })
                  : s
                    ? (0, jsxRuntime.jsx)(LegacyMoonPlaceholder, { compact: f })
                    : (0, jsxRuntime.jsx)(LegacySunPlaceholder, { compact: f })
                : l === `cloudy`
                  ? e
                    ? (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                        children: [
                          s
                            ? (0, jsxRuntime.jsx)(LegacyMoonPlaceholder, { compact: f })
                            : (0, jsxRuntime.jsx)(LegacySunPlaceholder, { compact: f }),
                          renderClouds({
                            intensity: f ? 0.52 : 0.6,
                            speed: 0.1,
                            isPartlyCloudy: !0,
                            portalMode: n,
                            compact: f,
                          }),
                        ],
                      })
                    : renderClouds({
                        intensity: f ? 0.6 : 0.8,
                        speed: 0.1,
                        isPartlyCloudy: !1,
                        portalMode: n,
                        compact: f,
                      })
                  : l === `rainy`
                    ? (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                        children: [
                          renderClouds({
                            intensity: f ? 0.58 : 0.8,
                            speed: 0.15,
                            portalMode: n,
                            compact: f,
                          }),
                          !externalRain && (0, jsxRuntime.jsx)(WeatherRain, {
                            count: Math.round((f ? 220 : n ? 100 : 800) * particleDensity),
                            capacity: Math.round((f ? 220 : n ? 100 : 800) * 1.15), compact: f,
                          }),
                        ],
                      })
                    : l === `snowy`
                      ? (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                          children: [
                            renderClouds({
                              intensity: f ? 0.5 : 0.6,
                              speed: 0.05,
                              portalMode: n,
                              compact: f,
                            }),
                            !externalMixed && (0, jsxRuntime.jsx)(WeatherSnow, { count: Math.round((f ? 150 : n ? 50 : 400) * particleDensity), compact: f }),
                          ],
                        })
                      : l === `stormy`
                        ? (0, jsxRuntime.jsx)(WeatherLightning, { compact: f, externalRain, externalClouds })
                        : l === `foggy`
                          ? renderClouds({
                              intensity: f ? 0.56 : 0.9,
                              speed: 0.05,
                              portalMode: n,
                              compact: f,
                            })
                          : e
                            ? (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                                children: [
                                  s
                                    ? (0, jsxRuntime.jsx)(LegacyMoonPlaceholder, { compact: f })
                                    : (0, jsxRuntime.jsx)(LegacySunPlaceholder, { compact: f }),
                                  renderClouds({
                                    intensity: f ? 0.44 : 0.5,
                                    speed: 0.1,
                                    isPartlyCloudy: !0,
                                    portalMode: n,
                                    compact: f,
                                  }),
                                ],
                              })
                            : s
                              ? (0, jsxRuntime.jsx)(LegacyMoonPlaceholder, { compact: f })
                              : (0, jsxRuntime.jsx)(LegacySunPlaceholder, { compact: f });
            })(),
            !n &&
              i &&
              (0, jsxRuntime.jsx)(y, {
                position: [0, 2, 0],
                fontSize: 0.5,
                color: s ? `#FFFFFF` : `#333333`,
                anchorX: `center`,
                anchorY: `middle`,
                children: c,
              }),
          ],
        }) });
  };
j(k);

function forecastPortalWeather(slot, location) {
  const forecast = forecastSlotForPeriod({ ...slot, available: slot.available !== false }, 'day');
  const { day } = forecast;
  const weatherMeta = resolveForecastSceneMeta(null, forecast, location?.tz_id || location?.timezone);
  return {
    current: {
      temp_c: day.temp_c,
      temp_f: day.temp_f,
      condition: day.condition,
      is_day: 1,
      humidity: day.avghumidity,
      wind_kph: day.avgwind_kph ?? day.maxwind_kph,
      wind_mph: day.maxwind_mph,
      wind_degree: day.wind_degree,
      gust_kph: day.gust_kph,
      gust_mph: day.gust_mph,
      verticalWindMps: day.verticalWindMps,
      precipitationForm: day.precipitationForm ?? day.precipitationKind,
      hailDiameterMm: day.hailDiameterMm ?? day.hailSizeMm,
      largeHail: day.largeHail,
      feelslike_c: day.feelslike_c ?? null,
      feelslike_f: day.feelslike_f ?? null,
      vis_km: day.avgvis_km ?? null,
      vis_miles: day.avgvis_miles ?? null,
    },
    location: {
      name: location?.name || 'Unknown',
      region: location?.region || '',
      localtime: `${slot.date}T12:00`,
    },
    weatherMeta: { ...weatherMeta, weatherCode: day.weatherCode },
  };
}

var ForecastPortal = ({ position: e, dayData: t, index: n, isActive: r, isFullscreen: i, onEnter: a, location }) => {
    let s = (0, React.useRef)(),
      c = (0, React.useRef)();
    P(() => {
      if (c.current) {
        let e = i ? 1 : r ? 0.5 : 0;
        c.current.blend = o.lerp(c.current.blend || 0, e, 0.1);
      }
    });
    let l = e => {
        let [t, n, r] = e.split(`-`);
        return new Date(t, n - 1, r).toLocaleDateString(`en-US`, { weekday: `short` }).toUpperCase();
      },
      u = (0, React.useMemo)(() => forecastPortalWeather(t, location), [t, location]);
    return (0, jsxRuntime.jsxs)(`group`, {
      position: e,
      children: [
        (0, jsxRuntime.jsxs)(`mesh`, {
          ref: s,
          onClick: a,
          children: [
            (0, jsxRuntime.jsx)(`roundedPlaneGeometry`, { args: [2, 2.5, 0.15] }),
            (0, jsxRuntime.jsx)(T, {
              ref: c,
              blur: 0,
              resolution: 256,
              worldUnits: !1,
              children: (0, jsxRuntime.jsx)(
                () =>
                  (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                    children: [
                      (0, jsxRuntime.jsx)(`color`, { attach: `background`, args: [`#87CEEB`] }),
                      (0, jsxRuntime.jsx)(`ambientLight`, { intensity: 0.4 }),
                      (0, jsxRuntime.jsx)(`directionalLight`, { position: [10, 10, 5], intensity: 1 }),
                      (0, jsxRuntime.jsx)(WeatherIcon, { weatherData: u, isLoading: !1, portalMode: !0 }),
                      (0, jsxRuntime.jsx)(g, { preset: `city` }),
                    ],
                  }),
                {}
              ),
            }),
          ],
        }),
        !i &&
          (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
            children: [
              (0, jsxRuntime.jsx)(y, {
                position: [-0.8, 1, 0.1],
                fontSize: 0.18,
                color: `#FFFFFF`,
                anchorX: `left`,
                anchorY: `middle`,
                children: l(t.date, n),
              }),
              (0, jsxRuntime.jsxs)(y, {
                position: [0.8, 1, 0.1],
                fontSize: 0.15,
                color: `#FFFFFF`,
                anchorX: `right`,
                anchorY: `middle`,
                children: [Math.round(t.day.maxtemp_f), `° / `, Math.round(t.day.mintemp_f), `°`],
              }),
              (0, jsxRuntime.jsx)(y, {
                position: [-0.8, -1, 0.1],
                fontSize: 0.13,
                color: `#FFFFFF`,
                anchorX: `left`,
                anchorY: `middle`,
                maxWidth: 1.6,
                textAlign: `left`,
                children: u.current.condition?.text,
              }),
            ],
          }),
      ],
    });
  },
  ForecastPortals = ({ weatherData: e, isLoading: t, onPortalStateChange: n }) => {
    let [r, i] = (0, React.useState)(null),
      [a, s] = (0, React.useState)(!1),
      { camera: c, viewport: l } = N(),
      u = (0, React.useRef)({ x: 0, y: 1, z: 8 }),
      d = l.width < 6,
      f = d ? 0.7 : 1,
      p = d ? 2.2 : 3,
      m = d ? 0.5 : -0.5;
    if (
      (P(() => {
        if (r !== null && !a) {
          let e = u.current;
          Math.abs(c.position.x - e.x) + Math.abs(c.position.y - e.y) + Math.abs(c.position.z - e.z) > 0.1 &&
            ((c.position.x = o.lerp(c.position.x, e.x, 0.05)),
            (c.position.y = o.lerp(c.position.y, e.y, 0.05)),
            (c.position.z = o.lerp(c.position.z, e.z, 0.05)));
        }
      }),
      t || !e?.forecast?.forecastday)
    )
      return null;
    let h = e.forecast.forecastday.slice(0, 3),
      g = e => {
        if (!a) {
          if ((i(e), s(!0), n)) {
            let t = h[e];
            n(!0, t);
          }
          u.current = { x: 0, y: 0, z: 5 };
        }
      },
      _ = () => {
        (s(!1), i(null), n && n(!1, null), (u.current = { x: 0, y: 1, z: 8 }));
      };
    return (0, jsxRuntime.jsx)(`group`, {
      position: [0, m, 0],
      scale: [f, f, f],
      children: h.map((day, index) =>
        (0, jsxRuntime.jsx)(
          ForecastPortal,
          {
            position: [-p + index * p, 0, 0],
            dayData: day,
            location: e.location,
            index,
            isActive: r === index,
            isFullscreen: a,
            onEnter: () => g(index),
            onExit: _,
          },
          day.date
        )
      ),
    });
  },
  LENS_DIRT_TEXTURE_URL = new URL(
    `` + new URL(`assets/lensDirtTexture-Dmo413_7.jpg`, import.meta.url).href,
    `` + import.meta.url
  ).href,
  SceneBackground = ({ backgroundColor: e }) => {
    let { scene: t } = N();
    return (
      (0, React.useEffect)(() => {
        t.background = new u(e);
      }, [t, e]),
      null
    );
  },
  AnimationFrameLimiter = ({ targetFps: e = 30, continuous = true, weatherMotion = false }) => {
    let { invalidate: t, gl: n } = N(),
      r = React.useRef({ last: 0 });
    return (
      React.useEffect(() => {
        const interval = 1e3 / e;
        const canvas = n.domElement;
        const host = canvas.getRootNode?.().host;
        const header = host?.closest?.('header.header');
        const region = header?.querySelector?.('.top-row') || header || canvas;
        const viewport = header && window.matchMedia('(max-width: 900px)');
        const reducedPrecipitation = window.matchMedia('(prefers-reduced-motion: reduce)');
        let precipitationSlot = null;
        const compact = canvas.closest('.weather-header-preview');
        const panel = canvas.closest('.weather-header-dropdown');
        let frame = 0;
        let visible = true;
        let disposed = false;
        const curtainPausesScene = () => viewport?.matches && (compact
          ? host.dataset.weatherExpanded === 'true' || host.hasAttribute('data-weather-panel-retained')
          : panel && host.dataset.weatherExpanded !== 'true');
        const active = () => !disposed && !document.hidden && visible && canvas.isConnected !== false &&
          !curtainPausesScene() &&
          (!header || (!document.body?.classList?.contains('hide-header') &&
            !document.documentElement?.classList?.contains('site-loading')));
        const tick = timestamp => {
          frame = 0;
          if (!active()) return;
          if (weatherMotion || canvas.dataset?.weatherPrecipitationMotion === 'active') {
            // Moving weather follows the browser. Keep the low-cost clock for
            // reduced motion and leave star-only repaints on their own budget.
            const period = reducedPrecipitation.matches ? 1000 / 30 : 0;
            const due = precipitationSlot === null ? timestamp : precipitationSlot + period;
            if (!period || timestamp + .75 >= due) {
              precipitationSlot = !period || timestamp >= due + period ? timestamp : due;
              r.current.last = timestamp;
              t();
            }
          } else {
            precipitationSlot = null;
            if (timestamp - r.current.last >= interval) { r.current.last = timestamp; t(); }
          }
          frame = window.requestAnimationFrame(tick);
        };
        // A transparent canvas still needs a clean frame on handoff and
        // resume, but no polling while separate layers provide all motion.
        let presented = false;
        const sync = () => {
          if (active()) {
            if (continuous) {
              if (!frame) frame = window.requestAnimationFrame(tick);
            } else if (!presented) {
              presented = true;
              t();
            }
          } else {
            window.cancelAnimationFrame(frame);
            frame = 0;
            precipitationSlot = null;
            presented = false;
          }
        };
        const restore = () => { presented = false; sync(); };
        const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
          visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio > 0);
          sync();
        }, { threshold: [0, 0.01] }) : null;
        observer?.observe(region);
        const headerState = header && document.body && typeof MutationObserver === 'function' ? new MutationObserver(sync) : null;
        headerState?.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        if (headerState && document.documentElement) headerState.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        if (headerState) headerState.observe(host, { attributes: true, attributeFilter: ['data-weather-expanded', 'data-weather-panel-retained'] });
        viewport?.addEventListener('change', sync);
        document.addEventListener('visibilitychange', sync);
        window.addEventListener('pageshow', restore);
        canvas.addEventListener?.('webglcontextrestored', restore);
        sync();
        return () => {
          disposed = true;
          observer?.disconnect();
          headerState?.disconnect();
          viewport?.removeEventListener('change', sync);
          document.removeEventListener('visibilitychange', sync);
          window.removeEventListener('pageshow', restore);
          canvas.removeEventListener?.('webglcontextrestored', restore);
          window.cancelAnimationFrame(frame);
        };
      }, [t, e, n, continuous, weatherMotion]),
      null
    );
  },
  SceneReady = ({ weatherData, onSceneReady, recoveryVersion }) => {
    const firstFrame = React.useRef(null);
    const announced = React.useRef(false);
    const requestFrame = N(state => state.invalidate);
    React.useEffect(() => {
      firstFrame.current = null;
      announced.current = false;
      requestFrame();
    }, [weatherData, recoveryVersion, requestFrame]);
    // Inside the asset Suspense boundary: acknowledge only after a real, healthy rendered frame.
    P(({ gl, invalidate }) => {
      if (!weatherData?.current || gl.getContext().isContextLost()) return;
      const frame = gl.info.render.frame;
      if (firstFrame.current === null) { firstFrame.current = frame; invalidate(); return; }
      if (announced.current || frame <= firstFrame.current) return;
      announced.current = true;
      onSceneReady?.(weatherData);
    });
    return null;
  },
  useVisibleSun = (e, t) => React.useMemo(() => (t || !e ? !1 : shouldShowSun(e)), [t, e]),
  ScenePostprocessing = ({ showLensFlare: e, isPortalMode: t = !1, variant: n = `default` }) => {
    let r = n === `header`,
      i = t
        ? {
            positionX: 0,
            positionY: 3,
            positionZ: 0,
            opacity: 1,
            glareSize: 1.68,
            starPoints: 2,
            animated: !1,
            followMouse: !1,
            anamorphic: !1,
            colorGain: `#38150b`,
            flareSpeed: 0.1,
            flareShape: 0.81,
            flareSize: 1.68,
            secondaryGhosts: !0,
            ghostScale: 0.03,
            aditionalStreaks: !0,
            starBurst: !1,
            haloScale: 3.88,
          }
        : r
          ? {
              positionX: -1.45,
              positionY: 4.25,
              positionZ: 0,
              opacity: 0.92,
              glareSize: 1.22,
              starPoints: 2,
              animated: !1,
              followMouse: !1,
              anamorphic: !1,
              colorGain: `#3f1f0f`,
              flareSpeed: 0.08,
              flareShape: 0.76,
              flareSize: 1.28,
              secondaryGhosts: !0,
              ghostScale: 0.022,
              aditionalStreaks: !0,
              starBurst: !1,
              haloScale: 2.8,
            }
          : n === `header-panel`
            ? {
                positionX: -0.9,
                positionY: 4.2,
                positionZ: 0,
                opacity: 0.95,
                glareSize: 1.34,
                starPoints: 2,
                animated: !1,
                followMouse: !1,
                anamorphic: !1,
                colorGain: `#3c1b0d`,
                flareSpeed: 0.08,
                flareShape: 0.78,
                flareSize: 1.36,
                secondaryGhosts: !0,
                ghostScale: 0.025,
                aditionalStreaks: !0,
                starBurst: !1,
                haloScale: 3.05,
              }
            : {
                positionX: 0,
                positionY: 5,
                positionZ: 0,
                opacity: 1,
                glareSize: 1.68,
                starPoints: 2,
                animated: !1,
                followMouse: !1,
                anamorphic: !1,
                colorGain: `#38150b`,
                flareSpeed: 0.1,
                flareShape: 0.81,
                flareSize: 1.68,
                secondaryGhosts: !0,
                ghostScale: 0.03,
                aditionalStreaks: !0,
                starBurst: !1,
                haloScale: 3.88,
              },
      a = t ? { bloomIntensity: 0.97, bloomThreshold: 0.85 } : { bloomIntensity: 0.3, bloomThreshold: 0.9 };
    return !e || r
      ? null
      : (0, jsxRuntime.jsxs)(w, {
          children: [
            (0, jsxRuntime.jsx)(LensFlare, {
              position: [i.positionX, i.positionY, i.positionZ],
              opacity: i.opacity,
              glareSize: i.glareSize,
              starPoints: i.starPoints,
              animated: i.animated,
              followMouse: i.followMouse,
              anamorphic: i.anamorphic,
              colorGain: new u(i.colorGain),
              flareSpeed: i.flareSpeed,
              flareShape: i.flareShape,
              flareSize: i.flareSize,
              secondaryGhosts: i.secondaryGhosts,
              ghostScale: i.ghostScale,
              aditionalStreaks: i.aditionalStreaks,
              starBurst: i.starBurst,
              haloScale: i.haloScale,
              dirtTextureFile: LENS_DIRT_TEXTURE_URL,
            }),
            (0, jsxRuntime.jsx)(D, { intensity: a.bloomIntensity, threshold: a.bloomThreshold }),
          ],
        });
  },
  Scene3D = ({
    weatherData: e,
    isLoading: t,
    embedded: n = !1,
    variant: r = `default`,
    onPortalModeChange: i,
    onSetExitPortalFunction: a,
    onPortalWeatherDataChange: o,
    onSceneReady,
    sceneRecoveryVersion,
    externalClouds = false,
    now = Date.now,
    getSolarPhase,
  }) => {
    let s = n && r === `header`,
      c = n && r === `header-panel`,
      rainRoot = React.useRef(null),
      [l, u] = React.useState(!1),
      [d, p] = React.useState(null),
      h = React.useCallback(() => {
        (u(!1), p(null), i?.(!1), o?.(null));
      }, [i, o]),
      g = (t, n) => {
        if (!s)
          if ((u(t), i?.(t), t && n)) {
            const t = forecastPortalWeather(n, e?.location);
            (p(t), o?.(t));
          } else (p(null), o?.(null));
      };
    React.useEffect(() => {
      a?.(() => h);
    }, [a, h]);
    const timeMs = now();
    let phase = resolveWeatherScenePhase(e, timeMs, getSolarPhase?.()),
      lightPosition = resolveWeatherSceneLightPosition(e, timeMs),
      x = phase.starOpacity > 0.02,
      C = phase.phase === 'sunset' ? 'dusk' : phase.phase,
      w = useVisibleSun(e, x),
      T = useVisibleSun(d, !1),
      D = !s && !c && l,
      O = !s;
    // The header Sun, Moon and procedural clouds have their own canvases.
    // Keep WebGL running for the actual stars, internal banks and weather effects.
    const appearance = s || c ? cloudMotion.resolveCloudAppearance(e) : undefined;
    const text = e?.current?.condition?.text;
    const kind = appearance && e ? weatherConditionType(text, e, appearance) : null;
    const nativePrecipitation = useHeaderNativeRain(rainRoot, s || c, true,
      Boolean(c && externalClouds && kind === 'rainy' && !t && e?.current));
    const weatherMotion = Boolean(!t && e && appearance && !appearance.clearSky &&
      (appearance.condition !== 'overcast' || kind === 'snowy') && (!externalClouds || kind === 'stormy' ||
        (kind === 'rainy' && !nativePrecipitation) || (kind === 'snowy' && nativePrecipitation !== 'mixed' && nativePrecipitation !== 'hail')));
    const continuous = (s && x) || weatherMotion;
    const pending = c && (t || !e?.current || (kind === 'rainy' && nativePrecipitation === null));
    const externalOnly = panelUsesOnlyExternalLayers(c, externalClouds, kind, nativePrecipitation);
    return (0, jsxRuntime.jsx)(`div`, {
      ref: rainRoot,
      style: {
        width: `100%`,
        height: n ? `100%` : `100vh`,
        minHeight: n ? `100%` : `100vh`,
        position: `relative`,
        pointerEvents: s || c ? `none` : `auto`,
      },
      children: [
        pending ? null : externalOnly
          ? (0, jsxRuntime.jsx)(ExternalPanelReady, { weatherData: e, onSceneReady, recoveryVersion: sceneRecoveryVersion })
          : (0, jsxRuntime.jsxs)(f, {
          dpr: [1, 2],
          // The embedded skies have no interactive 3D targets or pointer bindings.
          events: s || c ? createDecorativeSceneEvents : undefined,
          // Header scenes keep a fixed camera; only actual size changes need measurement.
          resize: s || c ? { scroll: false } : undefined,
          frameloop: s || c ? `demand` : `always`,
          camera: { position: s ? [0, 1.12, 11] : c ? [0, 1.15, 10.4] : [0, 1, 10], fov: s || c ? 56 : 60 },
          gl: { alpha: s || c, antialias: !0, powerPreference: `high-performance`, stencil: !1, depth: !0 },
          onCreated: ({ gl: e }) => {
            (s || c) && e.setClearColor(0, 0);
          },
          style: { width: `100%`, height: `100%`, background: `transparent` },
          children: [
            (s || c) && (0, jsxRuntime.jsx)(AnimationFrameLimiter, { targetFps: 30, continuous, weatherMotion }),
            (0, jsxRuntime.jsxs)(React.Suspense, {
              fallback: null,
              children: [
                (0, jsxRuntime.jsx)(SceneReady, { weatherData: e, onSceneReady, recoveryVersion: sceneRecoveryVersion }),
                O &&
                  D &&
                  (0, jsxRuntime.jsx)(
                    SceneBackground,
                    {
                      backgroundColor: (() => {
                        if (x) return `#0A1428`;
                        if (C === `dawn`) return `#2D1B3D`;
                        if (C === `dusk`) return `#3D2914`;
                        if (!e?.current?.condition) return `#0D7FDB`;
                        let t = e.current.condition.text.toLowerCase();
                        return t.includes(`storm`)
                          ? `#263238`
                          : t.includes(`rain`) || t.includes(`overcast`)
                            ? `#546E7A`
                            : t.includes(`cloudy`)
                              ? `#1E88E5`
                              : `#0D7FDB`;
                      })(),
                    },
                    `bg-${C}-${D}`
                  ),
                O && !D && !c && x && (0, jsxRuntime.jsx)(SceneBackground, { backgroundColor: `#000000` }, `bg-night`),
                O &&
                  !c &&
                  C !== `night` &&
                  (0, jsxRuntime.jsx)(
                    A,
                    {
                      sunPosition: C === `dawn` ? [100, -5, 100] : C === `dusk` ? [-100, -5, 100] : [100, 20, 100],
                      inclination: C === `dawn` || C === `dusk` ? 0.6 : 0.9,
                      turbidity: C === `dawn` || C === `dusk` ? 8 : 2,
                    },
                    `main-sky-${C}-${D}`
                  ),
                (0, jsxRuntime.jsx)(`ambientLight`, {
                  intensity: C === `dawn` || C === `dusk` ? 0.25 : x ? 0.2 : 0.4,
                }),
                (0, jsxRuntime.jsx)(`directionalLight`, {
                  position: lightPosition,
                  intensity: C === `dawn` || C === `dusk` ? 0.6 : x ? 0.5 : 1,
                  color: C === `dawn` ? `#9B59B6` : C === `dusk` ? `#E67E22` : C === `night` ? `#4169E1` : `#FFFFFF`,
                }),
                (0, jsxRuntime.jsx)(`pointLight`, { position: [-10, -10, -10], intensity: 0.3 }),
                D
                  ? (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                      children: [
                        (0, jsxRuntime.jsx)(SceneBackground, { backgroundColor: `#0D7FDB` }),
                        (0, jsxRuntime.jsx)(A, {
                          sunPosition: [100, 20, 100],
                          inclination: 0.9,
                          turbidity: 2,
                        }),
                        (0, jsxRuntime.jsx)(`ambientLight`, { intensity: 0.4 }),
                        (0, jsxRuntime.jsx)(`directionalLight`, {
                          position: [10, 10, 5],
                          intensity: 1,
                          color: `#FFFFFF`,
                        }),
                        (0, jsxRuntime.jsx)(`group`, {
                          position: [0, -1, 0],
                          children: (0, jsxRuntime.jsx)(WeatherIcon, {
                            weatherData: d,
                            isLoading: !1,
                            portalMode: !1,
                            showConditionLabel: !n,
                          }),
                        }),
                        (0, jsxRuntime.jsx)(ScenePostprocessing, { showLensFlare: T, isPortalMode: !0 }),
                      ],
                    })
                  : (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                      children: [
                        (O || s) &&
                          !c &&
                          x &&
                          (0, jsxRuntime.jsx)(S, {
                            radius: s ? 24 : 100,
                            depth: s ? 12 : 50,
                            count: s ? 360 : 5e3,
                            factor: s ? 1.5 : 4,
                            saturation: 0,
                            fade: !0,
                            speed: s ? 0.35 : 1,
                          }),
                        (0, jsxRuntime.jsx)(WeatherIcon, {
                          weatherData: e,
                          isLoading: t,
                          showConditionLabel: !n,
                          variant: r,
                          isNight: x,
                          externalRain: Boolean(nativePrecipitation),
                          externalMixed: nativePrecipitation === 'mixed' || nativePrecipitation === 'hail',
                          externalClouds: externalClouds && (s || c),
                          cloudAppearance: appearance,
                        }),
                        !s &&
                          !c &&
                          (0, jsxRuntime.jsx)(
                            ({ isNight: e, isLoading: t }) => {
                              let { viewport: n } = N(),
                                r = n.width < 6,
                                i = r ? 0.7 : 1,
                                a = r ? [0, -0.6, 0] : [0, -2.1, 0];
                              return t
                                ? null
                                : (0, jsxRuntime.jsx)(y, {
                                    position: a,
                                    fontSize: 0.2 * i,
                                    color: e ? `#FFFFFF` : `#333333`,
                                    anchorX: `center`,
                                    anchorY: `middle`,
                                    letterSpacing: 0.7,
                                    children: `THREE DAY FORECAST`,
                                  });
                            },
                            { isNight: x, isLoading: t }
                          ),
                        !s &&
                          !c &&
                          (0, jsxRuntime.jsx)(ForecastPortals, {
                            weatherData: e,
                            isLoading: t,
                            onPortalStateChange: g,
                          }),
                        (0, jsxRuntime.jsx)(ScenePostprocessing, {
                          showLensFlare: c ? !1 : w,
                          isPortalMode: !1,
                          variant: r,
                        }),
                      ],
                    }),
                !s &&
                  (0, jsxRuntime.jsx)(E, {
                    enablePan: !1,
                    enableZoom: !1,
                    enableRotate: !0,
                    target: [0, 2, 0],
                    maxPolarAngle: Math.PI / 1.8,
                    minPolarAngle: Math.PI / 4,
                    maxAzimuthAngle: c ? (Math.PI * 36) / 180 : (Math.PI * 70) / 180,
                    minAzimuthAngle: c ? (-Math.PI * 36) / 180 : (-Math.PI * 70) / 180,
                    minDistance: 3,
                    maxDistance: c ? 12 : 20,
                  }),
              ],
            }),
          ],
        }),
      ],
    });
  };
export { Scene3D as default };
