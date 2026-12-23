const MAX_VOLUME_WIDTH = 2304;
const MAX_VOLUME_HEIGHT = 1920;
const MAX_VOLUME_PIXELS = 1536 * 768;
const WORKER_RETRY_MS = 30000;
const WORKER_STALL_MS = 5000;
const fitsVolume = (width, height) => width <= MAX_VOLUME_WIDTH && height <= MAX_VOLUME_HEIGHT &&
  width * height <= MAX_VOLUME_PIXELS;
const VIEW_TILT = Math.SQRT1_2;
const ROW_PERIOD = 1.15;
const painters = new WeakMap();
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const degrees = Math.PI / 180;
const mix = (a, b, weight) => a + (b - a) * weight;
const smooth = value => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };


function skyDirection(position) {
  const azimuth = position.azimuthDeg * degrees;
  const elevation = position.elevationDeg * degrees;
  const up = Math.sin(elevation);
  const north = Math.cos(azimuth) * Math.cos(elevation);
  return [Math.sin(azimuth) * Math.cos(elevation), (north - up) * VIEW_TILT, (north + up) * VIEW_TILT];
}

/** Project actual sky directions into the north-facing view. Ambient twilight is independent of the direct beam. */
export function proceduralCloudLight(sun, moon, night = false, twilight = null) {
  const hasDirection = body => Number.isFinite(body?.elevationDeg) && Number.isFinite(body?.azimuthDeg);
  const hasSun = hasDirection(sun);
  const hasMoon = hasDirection(moon) && moon.elevationDeg > 0;
  const daylight = hasSun ? smooth((sun.elevationDeg + 10) / 19) : Number(!night);
  const solar = skyDirection(hasSun ? sun : { azimuthDeg: 300, elevationDeg: 37 });
  const lunar = hasMoon ? skyDirection(moon) : solar;
  const sunKey = hasSun ? smooth((sun.elevationDeg + 0.833) / 8) : Number(!night);
  // The Sun–Moon angle is an approximation to the visible lunar phase.
  const elongation = solar[0] * lunar[0] + solar[1] * lunar[1] + solar[2] * lunar[2];
  const illuminated = hasSun ? clamp((1 - elongation) / 2, 0, 1) : 0.5;
  const moonKey = hasMoon ? 0.24 * illuminated * smooth(moon.elevationDeg / 14) * (1 - daylight) : 0;
  const key = sunKey + moonKey;
  const lunarShare = key > 0 ? moonKey / key : 0;
  const beam = solar.map((component, index) => mix(component, lunar[index], lunarShare));
  const magnitude = Math.hypot(...beam);
  const warmth = hasSun && sunKey > 0 ? clamp((15 - sun.elevationDeg) / 22, 0, 1) : 0;
  return {
    direction: magnitude > 0.001 ? beam.map(value => value / magnitude) : solar,
    daylight,
    intensity: Math.min(1, key),
    twilight,
    warmth,
    tint: [mix(1, 0.54, lunarShare), mix(mix(0.97, 0.66, warmth), 0.67, lunarShare),
      mix(mix(0.91, 0.42, warmth), 0.91, lunarShare)],
  };
}

export function projectCloudDrift(tracks, width, height, projectionScale = 1) {
  return [0, 1, 2].flatMap(index => [
    (tracks?.[index]?.crossProjected || 0) * projectionScale,
    (tracks?.[index]?.depthProjected || 0) * -VIEW_TILT * width / height * projectionScale,
  ]);
}

/** A new procedural row enters upstream instead of snapping an old bank back into the viewport. */
export function cloudVolumeRow(worldY, center) {
  return Math.floor((worldY - center + ROW_PERIOD * 0.5) / ROW_PERIOD);
}

// The volume is measured in sky heights. Limit its optical fringe in output
// pixels so a Retina menu resolves the same fine contours as a small tile.
function cloudEdgeWidths(height, icon) {
  const pixel = 1 / height;
  const crest = Math.min(icon ? 0.026 : 0.018, 3.2 * pixel) + 2.2 * pixel;
  return [crest, icon ? 0 : Math.min(0.018, 5 * pixel), Math.min(0.01, 3 * pixel)];
}

function frameOptions(options, width, height) {
  const { appearance, tracks, variant } = options;
  const coverage = clamp(appearance.coverage / 100 || 0, 0, 1);
  const icon = variant === 'icon';
  const cover = appearance.bandCoverage
    ? appearance.bandCoverage.map(value => value === null ? coverage * 0.45 : clamp(value / 100, 0, 1))
    : [coverage, coverage * (icon ? 0.37 : 0.62), coverage * (icon ? 0.14 : 0.31)];
  const { condition } = appearance;
  const wet = ['rain', 'storm', 'snow'].includes(condition);
  if (wet && !appearance.bandCoverage) cover[0] = Math.max(0.53, cover[0]);
  const frame = {
    cover,
    stratus: icon ? 0 : appearance.stratus ?? 0,
    // Artistic depth for the ice shader. Coverage remains a separate input.
    iceGain: Number.isFinite(appearance.attenuation) ? Math.max(1.38, 6.8 * appearance.attenuation) : 1.35,
    seed: ((options.seed >>> 0) % 9419) / 151,
    time: Math.max(0, options.time || 0),
    extraMixing: options.extraMixing ?? 0,
    mixing: cover.map((_, band) => icon ? 0 : tracks?.[band]?.mixing ?? 0),
    bankLift: variant === 'compact' || variant === 'menu' ? options.bankLift ?? 0 : 0,
    aspect: width / height,
    deck: condition === 'broken' ? 0 : condition === 'storm' ? 0.24 : condition === 'fog' ? 1 :
      condition === 'rain' ? 0.91 : 0.77,
    storm: condition === 'storm' ? 0.79 : condition === 'rain' ? 0.43 : condition === 'snow' ? 0.16 : 0,
    drift: projectCloudDrift(tracks, width, height, options.projectionScale),
    // Visibility and size changes can restart playback without a preview.
    rate: !icon && tracks?.some(track => track?.rate)
      ? projectCloudDrift(tracks.map(track => track?.rate), width, height, options.projectionScale) : null,
    // Use shear only when both adjacent levels have a valid wind.
    shear: [0, 1, 2].map(index => {
      const current = tracks?.[index]?.rate?.crossMps, above = tracks?.[index + 1]?.rate?.crossMps;
      // Use physical velocities here. Perspective already moves higher layers more slowly.
      if (icon || !Number.isFinite(current) || !Number.isFinite(above)) return 0;
      return clamp((above - current) * 0.012, -0.24, 0.24);
    }),
    light: options.light ?? proceduralCloudLight(),
    icon,
    tile: variant === 'tile',
    budget: options.budget,
  };
  if (options.compositor) {
    // Movement is expressed in viewport fractions. Convert both the sampled
    // positions and their derivatives into coordinates of the overscanned
    // plane. Otherwise CSS enlargement accelerates the entire cloud field.
    const [x, y] = frame.rate ? transport(frame, frame.rate) : [0, 0];
    // Keep the same framing on the first paint and across performance tiers.
    // Varying the travel reserve rescales the clouds during a handoff.
    const travelSeconds = 12;
    const margin = [
      clamp(Math.abs(x) * travelSeconds, .018, .12),
      clamp(Math.abs(y) * travelSeconds, .024, .12),
    ];
    frame.margin = margin;
    for (let i = 0; i < frame.drift.length; i++) {
      const stretch = 1 + 2 * margin[i % 2];
      frame.drift[i] /= stretch;
      if (frame.rate) frame.rate[i] /= stretch;
    }
  }
  // Protect the visible opening even at the last translated frame. Tiles
  // have a separate, at most 5% per-side, canvas playback margin.
  const padY = frame.margin?.[1] ?? (options.replace ? .05 : 0);
  frame.rim = icon ? 0 : (2 * padY + .025) / (1 + 2 * padY);
  // One canvas can contain a panel-sized sheet and hero-sized banks.
  // Convert the opening to texture coordinates after allowing for overscan.
  const opening = options.bankWindow;
  frame.bankHeight = opening?.height || 1;
  frame.bankTop = opening ? (opening.top + padY * (1 - frame.bankHeight)) / (1 + 2 * padY) : 0;
  const veil = frame.stratus === 1 && frame.light.veil;
  if (veil) frame.veil = [veil.x, veil.y * (options.skyFraction || 1), veil.strength, 1 / (options.skyFraction || 1)];
  const glow = !icon && frame.light.twilight;
  if (glow?.strength > 0) {
    frame.twilight = [glow.strength, glow.x, glow.evening, 1 / (options.skyFraction || 1)];
  }
  return frame;
}


// A tileable gradient field, generated once. It stores turbulence, not cloud
// outlines. Each band samples different oblique cuts through that field.
const SIZE = 256;
let turbulence, taps, diffuseTaps;
function random(index) {
  let n = Math.imul(index ^ (index >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function makeTurbulence() {
  if (turbulence) return turbulence;
  const sum = new Float32Array(SIZE * SIZE);
  for (let cells = 8, weight = 1; cells <= 128; cells *= 2, weight *= 0.5) {
    const gx = new Float32Array(cells * cells), gy = new Float32Array(gx.length);
    for (let i = 0; i < gx.length; i++) {
      const angle = random(i + cells * 951) * 2 * Math.PI;
      gx[i] = Math.cos(angle);
      gy[i] = Math.sin(angle);
    }
    const scale = cells / SIZE;
    for (let y = 0; y < SIZE; y++) {
      const iy = Math.floor(y * scale), v = y * scale - iy;
      const row = iy * cells, next = (iy + 1) % cells * cells;
      const sy = smooth(v);
      for (let x = 0; x < SIZE; x++) {
        const ix = Math.floor(x * scale), u = x * scale - ix;
        const j = (ix + 1) % cells, sx = smooth(u);
        const a = row + ix, b = row + j, c = next + ix, d = next + j;
        const top = mix(gx[a] * u + gy[a] * v, gx[b] * (u - 1) + gy[b] * v, sx);
        const bottom = mix(gx[c] * u + gy[c] * (v - 1), gx[d] * (u - 1) + gy[d] * (v - 1), sx);
        sum[y * SIZE + x] += mix(top, bottom, sy) * weight;
      }
    }
  }
  diffuseTaps = packNoise(sum);
  // Large rolls shape the body. The finer structure is sampled separately at
  // the crests, so it does not punch repeated dimples through dense layers.
  const roll = new Float32Array(sum.length);
  for (let octave = 0; octave < 2; octave++) {
    roll.fill(0);
    const count = 124 << (2 * octave);
    for (let i = 0; i < count; i++) {
      const key = i * 5 + octave * 17389;
      const x = random(key + 9) * SIZE, y = random(key + 10) * SIZE;
      const rx = (12 + random(key + 11) * 14) / (1 << octave);
      const ry = rx * (0.56 + random(key + 12) * 0.6);
      const amplitude = 0.54 + random(key + 13) * 0.46;
      for (let v = Math.ceil(y - ry); v <= y + ry; v++) {
        const h = 1 - ((v - y) / ry) ** 2;
        for (let u = Math.ceil(x - rx); u <= x + rx; u++) {
          const index = (v & 255) * SIZE + (u & 255);
          const dome = amplitude * (h - ((u - x) / rx) ** 2);
          roll[index] = Math.max(roll[index], dome);
        }
      }
    }
    const gain = 0.69 * 0.43 ** octave;
    for (let i = 0; i < sum.length; i++) sum[i] += (roll[i] - 0.45) * gain;
  }
  turbulence = new Uint8Array(sum.length);
  taps = packNoise(sum, turbulence);
  return turbulence;
}

// Four neighbouring texels in one load for the CPU sampler.
function packNoise(sum, texture = new Uint8Array(sum.length)) {
  for (let i = 0; i < sum.length; i++) texture[i] = clamp(Math.round(sum[i] * 143 + 128), 0, 255);
  const packed = new Uint32Array(sum.length);
  for (let i = 0; i < sum.length; i++) {
    const next = (i & 0xff00) | ((i + 1) & 255);
    packed[i] = texture[i] | (texture[next] << 8) | (texture[(i + 256) & 65535] << 16) |
      (texture[(next + 256) & 65535] << 24);
  }
  return packed;
}

function vapor(x, y, field = taps) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const pixel = field[((yi & 255) << 8) | (xi & 255)];
  const u = x - xi, v = y - yi;
  const a = pixel & 255, b = (pixel >>> 16) & 255;
  const top = a + (((pixel >>> 8) & 255) - a) * u;
  const bottom = b + ((pixel >>> 24) - b) * u;
  return (top + (bottom - top) * v) / 255 - 0.5;
}

// Shape time is artistic. Keep transport, worker timestamps and icon timing
// on the original clock, including when a surface has no wind reports.
function volumeAge(input, band) {
  const phase = input.time + (input.extraMixing ?? 0) + (input.mixing?.[band] ?? 0);
  return phase * (input.icon ? .6 : .22 - .16 * input.stratus) * (.225 - band * .04);
}

// Each updraft has a stable phase and a slower growth/decay envelope. Eddies
// reshape its flanks locally; translation comes only from the layer tracks.
function thermalGroup(seed, index, cover, age, storm, icon, shear) {
  const key = seed + Math.imul(index, 193);
  const rand = n => random(key + n);
  const spread = icon ? 0.39 : 0.225 + 0.27 * cover + rand(2) * 0.19;
  const origin = icon ? 0.5 : index + 0.125 + rand(1) * 0.75;
  const peak = icon ? 0.48 : 0.32 + rand(3) * 0.36 + storm * 0.18;
  const count = 7 + Math.floor(rand(4) * 6);
  const axis = (rand(5) - 0.5) * 0.9;
  const plumes = [];
  for (let i = 0; i < count; i++) {
    const s = 6 + i * 8;
    const branch = i ? rand(s) * 2 - 1 : axis;
    const phase = age * (0.66 + rand(s + 1) * 0.74) + rand(s + 2) * 2 * Math.PI;
    const growth = 0.72 * Math.sin(phase) + 0.28 * Math.sin(phase * 1.83 + branch * 3);
    const curl = Math.cos(phase * 0.81 + rand(s + 7) * 6);
    const reach = 1 - Math.abs(branch - axis) * 0.61;
    const width = i ? 0.155 + rand(s + 3) * 0.30 : 0.51;
    const height = peak * (i ? Math.max(0.17, reach) * (0.62 + rand(s + 4) * 0.57) : 1);
    plumes.push({
      x: origin + spread * (branch * 0.86 + curl * 0.072 + shear * height),
      radius: spread * width * (1 + growth * 0.145),
      height: height * (1 + growth * 0.16),
      lean: rand(s + 5) * 0.48 - 0.24 + curl * 0.085,
      power: 0.46 + rand(s + 6) * 0.22,
    });
  }
  return plumes;
}

// A row descriptor is shared by the software and GPU volume integrators.
// At each x it stores base height, depth of the cloud, shear and crest slope.
function cloudColumns(input, width, pad) {
  makeTurbulence();
  const stride = width + pad * 2;
  const columns = new Float32Array(stride * 6 * 4);
  const { icon, deck, storm } = input;
  const aspect = input.aspect / input.bankHeight;
  for (let band = 0; band < 3; band++) {
    const cover = input.cover[band];
    if (cover <= 0.001) continue;
    const center = icon ? 0.4 : 0.54 - band * 0.158;
    const drift = input.drift[band * 2 + 1] / input.bankHeight;
    const first = icon ? 0 : cloudVolumeRow(-drift, center);
    const last = icon ? 0 : cloudVolumeRow(1 - drift, center);
    const age = volumeAge(input, band);
    const lift = (input.bankLift || 0) * (1 - band * .5);
    const shear = input.shear[band];
    const step = icon ? 1 : aspect * (0.77 + band * 0.4 + random(band * 133 + Math.floor(input.seed * 151)) * 0.34);
    for (let row = first; row <= last; row++) {
      const key = Math.floor(input.seed * 151) + band * 17791 + Math.imul(row, 32831);
      const axis = center + drift + row * ROW_PERIOD;
      // Compress only the approach to a boundary, leaving the central
      // flight path linear. The projected row never reverses direction.
      const above = Math.max(0, .36 - axis);
      const below = Math.max(0, axis - .69);
      const shift = above * above / (above + .15) - below * below / (below + .08);
      // Raise the lobes along with their bases. Preserve the edge fade and
      // the original row coordinates used by the CPU and the GPU.
      const headroom = Math.min(.34 + lift * .7, axis - input.rim - (lift ? .035 : .095));
      const phase = random(key + 77) * 239;
      const start = (band * 2 + (row & 1)) * stride;
      const groups = new Map();
      for (let i = 0; i < stride; i++) {
        const screen = (i - pad + 0.5) / width;
        const x = icon ? screen : (screen - input.drift[band * 2]) * step;
        const localX = icon ? x - input.drift[band * 2] : x;
        const ripple = vapor(localX * 65 + phase, phase + age * 2);
        const swell = vapor(localX * 21 - phase, 39 + age * 3);
        const column = Math.floor(x);
        let rise = 0;
        if (band < 2 || icon) {
          for (let cell = icon ? 0 : column - 2; cell <= (icon ? 0 : column + 2); cell++) {
            if (!groups.has(cell)) groups.set(cell, thermalGroup(key, cell, cover, age, storm, icon, shear));
            for (const plume of groups.get(cell)) {
              let u = (x - plume.x) / plume.radius;
              if (Math.abs(u) >= 1) continue;
              u += (1 - u * u) * plume.lean;
              rise = Math.max(rise, plume.height * Math.pow(Math.max(0, 1 - u * u), plume.power));
            }
          }
        }
        let base, depth;
        if (icon) {
          base = 0.232 + ripple * 0.078 - band * 0.054;
          const core = 1 - ((x - 0.5) / 0.375) ** 2;
          // Advect billows through the bounded opening, leaving precipitation clear.
          const billow = vapor(localX * 100 + phase, 22 + age * 3 - drift * 80);
          depth = (Math.max(0.28 * core, rise * 0.79 + 0.10 * core) + ripple * 0.048 + billow * 0.105) * (1 - band * 0.175);
        } else if (band === 2) {
          // Cirrus at full sky coverage spreads into uneven fibrous veils.
          // Vary their depth along the wind track, keeping clear gaps between filaments.
          const veil = input.iceGain > 1.35 ? cover : 0;
          const fold = veil ? vapor(localX * 5 + phase, 10 + age * 1.4) : 0;
          base = 0.071 + swell * 0.31 + ripple * 0.079 + veil * (.16 + .28 * fold);
          depth = 0.006 + cover * 0.084 + swell * 0.24 + ripple * 0.064 + veil * (.19 + .43 * fold);
        } else {
          const sheet = clamp(deck + band * 0.44, 0, 1);
          const baseLevel = (0.18 - band * 0.051) + (random(key + 96) - 0.5) * 0.16;
          const rolling = swell * 0.255 + ripple * 0.088;
          base = baseLevel + rolling * (0.46 + sheet * 0.72) + storm * 0.035;
          // Small turrets grow out of the parent bank, never out of clear sky.
          const turret = vapor(x * 143 + phase, 77 + age * 3.2);
          const towers = rise * (0.70 + cover * 0.49 + turret * 0.16) - (1 - cover) * 0.125;
          const blanket = 0.072 + cover * 0.37 + rolling * 0.77 + ripple * 0.19 + (random(key + 12) - 0.5) * 0.13;
          depth = mix(towers, blanket, sheet * smooth(cover * 1.48) * 0.81) * (1 - band * 0.34);
        }
        // Protect the rounded silhouette without moving its base or changing
        // the translation speed. Keep local texture and smaller lobes intact.
        if (!icon) base += shift - lift;
        if (!icon && depth > 0) {
          const room = Math.max(.01, headroom + base);
          const ratio = depth / room;
          depth /= Math.sqrt(Math.sqrt(1 + ratio ** 4));
        }
        const offset = (start + i) * 4;
        columns[offset] = clamp(128 + base * 310, 0, 255);
        columns[offset + 1] = clamp((depth + 0.12) * 255, 0, 255);
        columns[offset + 2] = clamp(128 + ripple * 187 + swell * 112, 0, 255);
      }
      const dx = Math.max(1, Math.round(width * 0.053 / aspect));
      for (let i = 0; i < stride; i++) {
        const left = (start + Math.max(0, i - dx)) * 4;
        const right = (start + Math.min(stride - 1, i + dx)) * 4;
        const delta = (columns[right] - columns[left]) / 310 - (columns[right + 1] - columns[left + 1]) / 255;
        columns[(start + i) * 4 + 3] = clamp(128 + delta * 530, 0, 255);
      }
    }
  }
  return columns;
}

// Retain fractional contour heights for the CPU sampler. For WebGL 1 split
// each value into adjacent planes so bilinear filtering reconstructs the same
// smooth profile without requiring float texture extensions.
function profileTexture(columns) {
  const bytes = new Uint8Array(columns.length * 2);
  for (let i = 0; i < columns.length; i++) {
    bytes[i] = columns[i];
    bytes[i + columns.length] = Math.round((columns[i] - bytes[i]) * 255);
  }
  return bytes;
}

const VERTEX = `
attribute vec2 aPoint;
varying vec2 vPoint;
void main() {
  vPoint = vec2(aPoint.x * 0.5 + 0.5, 0.5 - aPoint.y * 0.5);
  gl_Position = vec4(aPoint, 0.0, 1.0);
}`;

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vPoint;
uniform sampler2D uNoise;
uniform vec3 uLight, uCover, uEdge;
uniform vec2 uDrift[3];
uniform vec2 uPixelSize, uBankWindow;
uniform vec3 uTint;
uniform vec3 uAge;
uniform float uSeed, uAspect, uDeck, uStorm, uDay, uKey, uIcon, uIceGain;

uniform sampler2D uColumns;
uniform float uStride, uRim;

float vapor(vec2 p) {
  return texture2D(uNoise, (p + 0.5) / 256.0).r - 0.5;
}

vec4 readColumn(vec2 point) {
  return texture2D(uColumns, point) * 255.0 + texture2D(uColumns, point + vec2(0.0, 0.5));
}

vec4 ray(float band, float cover, vec2 drift, float age) {
  if (cover <= 0.001) return vec4(0.0);
  bool icon = uIcon > 0.5;
  bool ice = band > 1.5 && !icon;
  float sheet = icon ? 0.0 : clamp(uDeck + band * 0.44, 0.0, 1.0);
  float center = icon ? 0.4 : 0.54 - band * 0.158;
  float screenY = (vPoint.y - uBankWindow.x) / uBankWindow.y;
  float worldY = screenY - (icon ? 0.0 : drift.y / uBankWindow.y);
  float row = icon ? 0.0 : floor((worldY - center) / 1.15 + 0.5);
  float local = worldY - center - row * 1.15;
  float rowAlpha = 1.0 - smoothstep(0.48, 0.575, abs(local));
  // Fade each departing bank, not the underlying sky or the glass.
  if (!icon) {
    float marginY = min(screenY, 1.0 - screenY);
    rowAlpha *= smoothstep(uRim, uRim + 0.11, marginY);
    float axis = screenY - local;
    rowAlpha *= smoothstep(-0.2, 0.1, axis) * (1.0 - smoothstep(0.8, 1.18, axis));
  }
  vec2 clip = vec2((vPoint.x - 0.5) / 0.425, local / 0.34);
  float crop = icon ? 1.0 - smoothstep(0.76, 1.0, dot(clip, clip)) : 1.0;
  if (rowAlpha * crop <= 0.0) return vec4(0.0);

  vec2 column = vec2(0.5 + (vPoint.x - 0.5) / (uPixelSize.x * uStride),
    (band * 2.0 + mod(row, 2.0) + 0.5) / 12.0);
  vec4 profile = readColumn(column);
  float below = (profile.r - 128.0) / 310.0 - local;
  // Same conservative empty-air bound as the CPU integrator. Only reject
  // pixels whose density is zero even at the largest possible noise value.
  float erosion = (icon ? 0.066 : 0.138 + sheet * 0.047) * (1.0 - band * 0.18);
  float halfEdge = (uEdge.x + uEdge.y + band * uEdge.z) * 0.5;
  float maxShape = (erosion + 0.038 + 0.126 + 0.012) * 0.5;
  float floorLimit = min(0.22, maxShape * (0.29 + sheet * 0.63) + 0.12 * 0.09 + 0.035 + halfEdge);
  if (below < -floorLimit || below > (ice ? 0.42 : 0.94)) return vec4(0.0);
  float shear = (profile.b - 128.0) / 255.0;
  float slope = (profile.a - 128.0) / 128.0;
  float seed = uSeed + band * 31.37 + row * 11.73;
  vec2 span = icon ? vec2(66.0, 81.0) : ice ? vec2(34.0, 318.0) : vec2(106.0 + band * 25.0, 111.0 + sheet * 62.0);
  vec2 uv = vec2((vPoint.x - drift.x) * uAspect / uBankWindow.y, local - (icon ? drift.y : 0.0)) * span + seed * vec2(9.31, 7.43);
  float flow = vapor(uv * vec2(0.57, 0.47) + age * vec2(3.2, -4.1)) * (icon ? 0.36 : 1.0);
  vec2 eddy = uv + flow * vec2(8.0, 4.0) + vec2(shear * 4.0, ice ? uv.x * 0.41 : shear * 2.0) + age * vec2(1.33, -1.78);
  vec2 detail = mat2(4.12, 2.71, -2.71, 4.12) * eddy + age * vec2(4.0, -2.0);
  float fine = vapor(detail) * (icon ? 0.36 : 1.0);
  float fold = ice || icon ? 0.0 : vapor(mat2(1.83, -0.59, 0.59, 1.83) * detail + vec2(age * 3.0, 0.0));
  float bend = clamp(flow * 0.126 + fine * 0.028 + 0.055 * shear, -0.15, 0.15);
  float unit = 1.0 / (uPixelSize.y * uStride);
  column.x += bend * unit;
  float depth = readColumn(column).g / 255.0 - 0.12;
  if (below > depth + 0.36) return vec4(0.0);
  float altitude = clamp(below / max(0.12, depth), 0.0, 1.0);
  vec2 light = mix(vec2(0.0, -0.84), uLight.xy, uKey);
  vec2 beam = light * vec2(9.2, 10.3);
  float filaments = icon ? fine : fine - vapor(detail + mat2(0.68, 0.45, -0.45, 0.68) * beam);
  float surfaceLight = 0.395 + altitude * 0.37 + slope * light.x * 0.30 - light.y * (altitude - 0.42) * 0.56;
  float optical = (icon ? 14.0 : ice ? uIceGain : 7.0 + cover * 7.5) / 6.0;
  float transition = uEdge.x + (1.0 - smoothstep(0.0, 1.0, altitude * 3.0)) * uEdge.y + band * uEdge.z;
  float remaining = 1.0, scattered = 0.0, ambient = 0.0;
  for (int k = 0; k < 6; k++) {
    float z = (float(k) + 0.5) / 3.0 - 1.0;
    float thickness = readColumn(column + vec2(z * unit * (icon ? 0.026 : 0.078), 0.0)).g / 255.0 - 0.12;
    if (thickness - below + 0.5 * erosion + fine * 0.038 + flow * 0.126 + fold * 0.012
        - thickness * 0.39 * z * z + z * 0.058 < -0.5 * transition) continue;
    vec2 p = eddy + z * vec2(21.0 + shear * 13.0, 12.0 + z * 5.0);
    float mass = vapor(p);
    float shape = mass * erosion + fine * 0.038 + flow * 0.126 + fold * 0.012;
    float top = thickness - below + shape - thickness * 0.39 * z * z + z * 0.058;
    float bottom = below + shape * (0.29 + sheet * 0.63) - depth * 0.09 * z * z - z * 0.035;
    float boundary = min(min(top, bottom), thickness * 0.55 + shape * 0.65);
    float density = smoothstep(0.0, 1.0, 0.5 + boundary / transition);
    if (ice && uIceGain > 1.35) density *= smoothstep(-0.3, 0.29, flow + fine * 0.43 + mass * 0.54);
    if (density > 0.0) {
      float extinction = optical * density * (0.50 + mass * 0.54 + altitude * 0.095);
      float absorbed = remaining * extinction / (1.0 + extinction);
      float shade = mass - vapor(p + beam);
      float edge = 1.0 - smoothstep(0.0, 0.15, top);
      float relief = ice ? 1.0 : 0.25 + 0.62 * edge + 0.13 * (1.0 - density);
      float sunlit = clamp(surfaceLight + shade * (0.91 + 0.21 * relief) + (fine * 0.19 + fold * 0.12) * relief, 0.0, 1.25);
      float through = 0.32 + 0.68 * smoothstep(0.0, 0.31, thickness);
      scattered += absorbed * (0.07 + sunlit * 0.42) * (0.52 + 0.18 * edge + altitude * 0.22) * through;
      ambient += absorbed * (0.67 + altitude * 0.30 + shade * (0.36 + relief * 0.08) + flow * 0.20 +
        (fine * 0.15 + filaments * 0.35 + fold * 0.13) * relief);
      remaining -= absorbed;
      if (remaining < 0.012) break;
    }
  }
  float alpha = 1.0 - remaining;
  float sunPath = vapor(uv * vec2(0.57, 0.47) + age * vec2(3.2, -4.1) + beam * 1.6);
  float canopy = clamp(0.95 + (flow - sunPath) * 0.52 + (altitude - 0.42) * 0.24, 0.70, 1.125);
  float sky = ambient *
    (0.94 - uStorm * 0.34 + band * 0.07) * (0.335 + 0.665 * uDay);
  float sun = scattered * uKey * (1.0 - uStorm * 0.64) * (1.0 - sheet * 0.22) * (1.0 - band * 0.14);
  vec3 radiance = sky * mix(vec3(0.31, 0.45, 0.72), vec3(0.406, 0.5, 0.62), uDay) + sun * uTint;
  float weight = crop * rowAlpha * (ice ? 0.78 : 1.0) * (icon ? 1.0 : smoothstep(0.0, 0.22, cover));
  return vec4(clamp(radiance * canopy, 0.0, alpha), alpha) * weight;
}

// Full cover has no silhouette to ray march. Sample the same continuous
// density field as renderStratus; retain separate winds and moonlight.
uniform sampler2D uDiffuse;
uniform float uSheet, uStratus;
uniform vec4 uFold;
uniform vec4 uTwilight, uVeil;
uniform vec2 uSkyScale;

float noiseAt(vec2 p) {
  return texture2D(uDiffuse, (p + 0.5) / 256.0).r - 0.5;
}

vec3 cloudSheet() {
  float low = uCover.x / max(0.00001, uCover.x + uCover.y);
  float span = (104.0 + mod(uSeed, 37.0)) * clamp(uAspect / 4.0, 1.0, 1.75);
  vec2 scale = vec2(span, span * 1.38 / min(uAspect, 5.0));
  vec2 a = (vPoint - uDrift[0]) * scale + uSeed * vec2(12.31, 5.41);
  vec2 c = (vPoint - uDrift[1]) * scale + uSeed * vec2(3.17, 17.73);
  vec2 f = mix(c, a, low);
  float curl = noiseAt(vec2(f.x * 1.9, f.y * 2.45 - f.x * 0.38) + uFold.xy);
  vec2 bend = curl * uFold.zw;
  float upper = noiseAt(vec2(c.x * 0.65 + c.y * 0.18, c.y * 0.73) + bend);
  float lower = noiseAt(vec2(a.x * 0.88 - a.y * 0.27, a.y * 1.06) + vec2(-bend.y, bend.x));
  float bank = mix(upper, lower, low);
  float roll = noiseAt(f * vec2(4.7, 5.1) + vec2(curl * 13.0, bank * 16.0) - uFold.yx);
  float density = bank * 0.60 + curl * 0.24 + roll * 0.16;
  float diffuse = 0.5 + dot(vPoint - 0.5, uLight.xy);
  float beam = uKey * clamp(0.52 + diffuse * 0.34 - density, 0.0, 1.0);
  float scatter = (1.0 - vPoint.y) * 24.0 - density * 102.0;
  float relief = smoothstep(0.0, 1.0, 0.43 - density * 2.55 + beam * 0.18);
  vec3 day = vec3(98.0, 149.0, 201.0) + scatter + beam * vec3(25.0, 22.0, 16.0) * uTint;
  vec3 night = vec3(14.0, 25.0, 39.0) + vec3(52.0, 62.0, 70.0) * relief;
  vec3 color = mix(night, day, uDay) * uSheet;
  if (uVeil.z > 0.0) {
    vec2 delta = ((vPoint - 0.5) * uSkyScale + 0.5 - uVeil.xy) * vec2(uAspect, 1.0) * uVeil.w;
    float rr = dot(delta, delta);
    float opening = clamp(0.82 - 1.8 * density - roll * 0.46, 0.20, 1.0);
    float scatterLight = opening / (1.0 + rr * 14.0);
    float core = opening * (1.0 - smoothstep(0.0007, 0.0040, rr));
    float above = 1.0 - smoothstep(0.5, 1.7, delta.y);
    color += uVeil.z * above * (vec3(57.0, 37.0, 16.0) + vec3(120.0, 89.0, 55.0) * scatterLight + vec3(140.0, 123.0, 92.0) * core);
  }
  return color / 255.0;
}

// Indirect light through the far cloud bank. Its folds advect with the
// middle deck while the colour field stays centred on the solar azimuth.
vec4 twilight(vec4 color) {
  if (uTwilight.x <= 0.0 || color.a < 0.001) return color;
  vec2 p = (vPoint - 0.5) * uSkyScale + 0.5;
  float y = p.y * uTwilight.w;
  if (y > 1.24) return color;
  float dx = p.x - uTwilight.y;
  float evening = uTwilight.z;
  vec2 bank = (vPoint - uDrift[1]) * vec2(160.0, 294.0 * uTwilight.w) + uSeed;
  float fold = noiseAt(bank);
  float fibres = noiseAt(bank * vec2(2.4, 3.8) + fold * 3.0);
  vec3 base = color.rgb * (255.0 / color.a);
  float opening = clamp(0.53 + (base.g - 64.0) * 0.009 - fold * 2.4 - fibres, 0.0, 1.0);
  float reach = max(0.0, 1.0 - dx * dx * 1.55);
  float core = max(0.0, 1.0 - dx * dx * 9.0);
  float h = y + fold * 0.15 + fibres * 0.032;
  float rim = max(0.0, 1.0 - abs(h - 0.83) * 9.0);
  float gap = max(0.0, 1.0 - abs(h - 0.65) * 3.7);
  float rose = max(0.0, 1.0 - abs(h - 0.14) * 3.5);
  float soft = reach * (0.25 + 0.75 * opening);
  vec3 light = vec3(19.0, 17.0, 18.0) + opening * 38.0 + vec3(59.0, 22.0, 20.0) * (rose * soft);
  light += vec3(175.0, 164.0, 128.0) * (gap * gap * soft * (0.22 + 0.78 * core));
  light += vec3(274.0, 101.0 - evening * 54.0, -16.0) * (rim * reach * (0.24 + 0.76 * opening));
  light += vec3(191.0, 199.0, 25.0) * (rim * rim * core * opening);
  float weight = uTwilight.x * (1.0 - smoothstep(0.94, 1.24, y));
  return vec4(min(vec3(255.0), base + light * weight) * (color.a / 255.0), color.a);
}

void main() {
  if (uStratus >= 1.0) {
    gl_FragColor = twilight(vec4(cloudSheet(), 1.0));
    return;
  }
  vec4 color = ray(0.0, uCover.x, uDrift[0], uAge.x);
  color += ray(1.0, uCover.y, uDrift[1], uAge.y) * (1.0 - color.a);
  color += ray(2.0, uCover.z, uDrift[2], uAge.z) * (1.0 - color.a);
  // ray() returns premultiplied colour. Match renderStratus even where
  // the banks are translucent and the continuous deck is only partial.
  if (uStratus > 0.0) color = mix(color, vec4(cloudSheet(), 1.0), uStratus);
  gl_FragColor = twilight(color);
}`;

function compile(gl, kind, source) {
  const shader = gl.createShader(kind);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  // LINK_STATUS also covers compilation errors. Submit both shaders before
  // querying the driver, otherwise the first status read serializes them.
  return shader;
}

// Share one backing store across icons, tiles and the header. Keep the
// existing pixel budget even when rotating from a wide to a tall surface.
function sizeVolumeCanvas(canvas, width, height) {
  // transferToImageBitmap hands over the *entire* backing store. A small
  // forecast tile must not retain a panel-sized bitmap until its next fade.
  // Shrink first when switching between a wide header and a tall panel.
  const transfer = typeof canvas.transferToImageBitmap === 'function';
  if (!transfer && canvas.width >= width && canvas.height >= height) return;
  if (transfer || Math.max(canvas.width, width) * Math.max(canvas.height, height) > MAX_VOLUME_PIXELS) {
    if (canvas.width > width) canvas.width = width;
    if (canvas.height > height) canvas.height = height;
  }
  if (canvas.width < width) canvas.width = width;
  if (canvas.height < height) canvas.height = height;
}

async function waitForCloudProgram(gl, program, parallel) {
  const deadline = globalThis.performance.now() + WORKER_STALL_MS;
  while (!gl.isContextLost()) {
    if (gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return true;
    if (globalThis.performance.now() >= deadline) break;
    await new Promise(resolve => globalThis.setTimeout(resolve, 16));
  }
  return false;
}

function createVolumeRenderer(canvas, onStage) {
  const gl = canvas.getContext('webgl', {
    alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const parallel = onStage && gl.getExtension('KHR_parallel_shader_compile');
  onStage?.('context');
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (vertex && fragment && program) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  if (vertex) gl.deleteShader(vertex);
  if (fragment) gl.deleteShader(fragment);
  if (!program || !vertex || !fragment) {
    if (program) gl.deleteProgram(program);
    return null;
  }
  function finish(complete) {
    if (!complete || gl.isContextLost() || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    onStage?.('linked');
    return bindVolumeRenderer(canvas, gl, program, maxTextureSize);
  }
  // Direct draws are synchronous. Only the worker may yield between polls.
  return parallel ? waitForCloudProgram(gl, program, parallel).then(finish) : finish(true);
}

function bindVolumeRenderer(canvas, gl, program, maxTextureSize) {
  gl.useProgram(program);
  const point = gl.getAttribLocation(program, 'aPoint');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);

  // Channel 0 repeats in both axes. The weather columns include a small
  // upstream margin so a tilted ray never wraps to the other edge.
  function texture(unit, wrap) {
    gl.activeTexture(unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  }
  texture(gl.TEXTURE0, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, SIZE, SIZE, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, makeTurbulence());
  texture(gl.TEXTURE2, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, SIZE, SIZE, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array(diffuseTaps));
  gl.uniform1i(gl.getUniformLocation(program, 'uDiffuse'), 2);
  texture(gl.TEXTURE1, gl.CLAMP_TO_EDGE);
  // All samplers must be complete, even on a first frame without columns.
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.uniform1i(gl.getUniformLocation(program, 'uColumns'), 1);
  const locations = Object.fromEntries([
    'uCover', 'uDrift[0]', 'uPixelSize', 'uBankWindow', 'uAge', 'uSeed', 'uAspect', 'uDeck', 'uStorm', 'uLight', 'uTint',
    'uDay', 'uKey', 'uIcon', 'uIceGain', 'uStride', 'uRim', 'uEdge', 'uSheet', 'uStratus', 'uFold', 'uTwilight', 'uVeil', 'uSkyScale',
  ].map(name => [name, gl.getUniformLocation(program, name)]));
  return (width, height, input) => {
    const bankHeight = height * input.bankHeight;
    const pad = Math.ceil(bankHeight * 0.23) + 2;
    const stride = width + pad * 2;
    if (gl.isContextLost() || stride > maxTextureSize || height > maxTextureSize) return false;
    sizeVolumeCanvas(canvas, width, height);
    // Mobile implementations may allocate a smaller buffer under memory pressure.
    if (gl.drawingBufferWidth !== canvas.width || gl.drawingBufferHeight !== canvas.height) return false;
    gl.viewport(0, 0, width, height);
    gl.uniform3fv(locations.uCover, input.cover);
    gl.uniform3fv(locations.uEdge, cloudEdgeWidths(bankHeight, input.icon));
    gl.uniform2f(locations.uBankWindow, input.bankTop, input.bankHeight);
    gl.uniform2fv(locations['uDrift[0]'], input.drift);
    gl.uniform2f(locations.uPixelSize, 1 / width, 1 / bankHeight);
    gl.uniform3fv(locations.uLight, input.light.direction);
    gl.uniform3fv(locations.uTint, input.light.tint || [1, 0.97, 0.91]);
    gl.uniform3fv(locations.uAge, [volumeAge(input, 0), volumeAge(input, 1), volumeAge(input, 2)]);
    gl.uniform1f(locations.uSeed, input.seed);
    gl.uniform1f(locations.uAspect, input.aspect);
    gl.uniform1f(locations.uDeck, input.deck);
    gl.uniform1f(locations.uStorm, input.storm);
    gl.uniform1f(locations.uDay, input.light.daylight);
    gl.uniform1f(locations.uKey, input.light.intensity);
    gl.uniform1f(locations.uIceGain, input.iceGain);
    gl.uniform1f(locations.uIcon, Number(input.icon));
    gl.uniform1f(locations.uStride, stride);
    gl.uniform1f(locations.uRim, input.rim);
    gl.uniform1f(locations.uStratus, input.stratus);
    gl.uniform4fv(locations.uTwilight, input.twilight || [0, 0, 0, 1]);
    gl.uniform4fv(locations.uVeil, input.veil || [0, 0, 0, 1]);
    if (input.twilight || input.veil) gl.uniform2f(locations.uSkyScale, 1 + 2 * (input.margin?.[0] || 0), 1 + 2 * (input.margin?.[1] || 0));
    gl.uniform1f(locations.uSheet, input.stratus > 0 ? sheetExposure(input) : 0);
    if (input.stratus > 0) gl.uniform4fv(locations.uFold, sheetFold(input));
    if (input.stratus < 1) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, stride, 12, 0, gl.RGBA, gl.UNSIGNED_BYTE, profileTexture(cloudColumns(input, width, pad)));
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return !gl.isContextLost();
  };
}

const sheetExposure = input => input.tile ? 0.76 : 0.68;

// A bounded eddy bends neighbouring patches in opposite directions. Only
// measured layer drift can carry a bank across the sky. Evaluate once per
// sample for both renderers, retaining the four existing noise lookups.
function sheetFold({ seed, time: seconds, extraMixing = 0, mixing, cover }) {
  // Local mixing in a closed sheet is slow. Faster ripples can appear
  // to reverse the apparent wind direction between two density samples.
  const low = cover[0] / (cover[0] + cover[1] || 1);
  const mixingTime = mixing ? mix(mixing[1], mixing[0], low) : 0;
  const time = (seconds + extraMixing + mixingTime) * .055;
  return [
    10 * Math.sin(seed + time * 0.34), 12 * Math.cos(seed * 1.17 + time * 0.29),
    10 * Math.sin(seed * 2.33 + time * 0.53), 12 * Math.cos(seed * 1.61 + time * 0.47),
  ];
}

// A continuous ceiling is seen from below. Sample the gradient field before
// adding the domes used for cumulus. Use the same light and wind as the banks.
function renderStratus(pixels, input, start, end) {
  const { data, width, height } = pixels;
  const { seed, drift, cover, light, stratus, veil, aspect } = input;
  const stretchX = 1 + 2 * (input.margin?.[0] || 0), stretchY = 1 + 2 * (input.margin?.[1] || 0);
  const [eddyX, eddyY, bendX, bendY] = sheetFold(input);
  const [lx, ly] = light.direction;
  const day = light.daylight, beam = light.intensity;
  const tint = light.tint ?? [1, 0.97, 0.91];
  const low = cover[0] / (cover[0] + cover[1] || 1);
  // A continuous ceiling is still opaque at night. Expose cloud relief
  // separately from the daylight colour, including unlit middle decks.
  // A wide, shallow header needs more than a single soft roll across its
  // height. Match cloudSheet without adding a fifth noise sample.
  const scale = (104 + seed % 37) * clamp(aspect / 4, 1, 1.75);
  const vertical = scale * 1.38 / Math.min(input.aspect, 5);
  const xLow = seed * 12.31 - drift[0] * scale;
  const yLow = seed * 5.41 - drift[1] * vertical;
  const xMid = seed * 3.17 - drift[2] * scale;
  const yMid = seed * 17.73 - drift[3] * vertical;
  const xDeck = mix(xMid, xLow, low), yDeck = mix(yMid, yLow, low);
  const from = 1 - stratus;
  const exposure = sheetExposure(input);
  const radiance = exposure * day, dusk = exposure * (1 - day);
  for (let y = start; y < end; y++) {
    const sy = (y + 0.5) / height;
    const v = sy * vertical;
    const lightY = veil ? ((sy - .5) * stretchY + .5 - veil[1]) * veil[3] : 0;
    const strength = veil ? veil[2] * (1 - smooth((lightY - .5) / 1.2)) : 0;
    const b = v + yLow, d = v + yMid, fy = v + yDeck;
    for (let x = 0; x < width; x++) {
      const sx = (x + 0.5) / width;
      const u = sx * scale;
      const a = u + xLow, c = u + xMid, fx = u + xDeck;
      const curl = vapor(fx * 1.9 + eddyX, fy * 2.45 - fx * 0.38 + eddyY, diffuseTaps);
      const dx = curl * bendX, dy = curl * bendY;
      const upper = low === 1 ? 0 : vapor(c * 0.65 + d * 0.18 + dx, d * 0.73 + dy, diffuseTaps);
      const lower = low === 0 ? 0 : vapor(a * 0.88 - b * 0.27 - dy, b * 1.06 + dx, diffuseTaps);
      const bank = mix(upper, lower, low);
      const roll = vapor(fx * 4.7 + curl * 13 - eddyY, fy * 5.1 + bank * 16 - eddyX, diffuseTaps);
      const density = bank * 0.60 + curl * 0.24 + roll * 0.16;
      const diffuse = 0.5 + (sx - 0.5) * lx + (sy - 0.5) * ly;
      const transmitted = beam * clamp(0.52 + diffuse * 0.34 - density, 0, 1);
      const scatter = (1 - sy) * 24 - density * 102;
      const relief = smooth(0.43 - density * 2.55 + transmitted * 0.18);
      let red = (98 + scatter + transmitted * 25 * tint[0]) * radiance + (14 + 52 * relief) * dusk;
      let green = (149 + scatter + transmitted * 22 * tint[1]) * radiance + (25 + 62 * relief) * dusk;
      let blue = (201 + scatter + transmitted * 16 * tint[2]) * radiance + (39 + 70 * relief) * dusk;
      if (strength) {
        const lightX = ((sx - .5) * stretchX + .5 - veil[0]) * aspect * veil[3];
        const rr = lightX * lightX + lightY * lightY;
        const opening = clamp(.82 - 1.8 * density - roll * .46, .2, 1);
        const scatterLight = opening / (1 + rr * 14);
        const core = opening * (1 - smooth((rr - .0007) / .0033));
        red += strength * (57 + 120 * scatterLight + 140 * core);
        green += strength * (37 + 89 * scatterLight + 123 * core);
        blue += strength * (16 + 55 * scatterLight + 92 * core);
      }
      // Preserve coverage when blending from a broken sky. The thickest
      // layers hide the solar/lunar disc, including at the frame edges.
      const i = (y * width + x) * 4;
      if (!from) {
        data[i] = red;
        data[i + 1] = green;
        data[i + 2] = blue;
        data[i + 3] = 255;
        continue;
      }
      const below = from * data[i + 3] / 255;
      const alpha = below + stratus;
      const w = stratus / alpha;
      data[i] = mix(data[i], red, w);
      data[i + 1] = mix(data[i + 1], green, w);
      data[i + 2] = mix(data[i + 2], blue, w);
      data[i + 3] = 255 * alpha;
    }
  }
}

// Canvas fallback for twilight(). Work only on the visible sky rows.
// Straight RGB here corresponds to the shader's unpremultiplied base.
function tintTwilight({ data, width, height }, input, start, end) {
  const [strength, center, evening, scale] = input.twilight;
  const [mx, my] = input.margin || [0, 0];
  const { drift, seed } = input;
  for (let y = start; y < end; y++) {
    const sy = (y + .5) / height;
    const v = (sy * (1 + 2 * my) - my) * scale;
    if (v > 1.24) break;
    const weight = strength * (1 - smooth((v - .94) / .30));
    const by = (sy - drift[3]) * 294 * scale + seed;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!data[i + 3]) continue;
      const sx = (x + .5) / width;
      const dx = sx * (1 + 2 * mx) - mx - center;
      const bx = (sx - drift[2]) * 160 + seed;
      const fold = vapor(bx, by, diffuseTaps);
      const fibres = vapor(bx * 2.4 + fold * 3, by * 3.8 + fold * 3, diffuseTaps);
      const opening = clamp(.53 + (data[i + 1] - 64) * .009 - fold * 2.4 - fibres, 0, 1);
      const reach = Math.max(0, 1 - dx * dx * 1.55);
      const core = Math.max(0, 1 - dx * dx * 9);
      const h = v + fold * .15 + fibres * .032;
      const rim = Math.max(0, 1 - Math.abs(h - .83) * 9);
      const gap = Math.max(0, 1 - Math.abs(h - .65) * 3.7);
      const soft = reach * (.25 + .75 * opening);
      const rose = Math.max(0, 1 - Math.abs(h - .14) * 3.5) * soft;
      const pearl = gap * gap * soft * (.22 + .78 * core);
      const amber = rim * reach * (.24 + .76 * opening);
      const gold = rim * rim * core * opening;
      data[i] += (19 + opening * 38 + 59 * rose + 175 * pearl + 274 * amber + 191 * gold) * weight;
      data[i + 1] += (17 + opening * 38 + 22 * rose + 164 * pearl + (101 - evening * 54) * amber + 199 * gold) * weight;
      data[i + 2] += (18 + opening * 38 + 20 * rose + 128 * pearl - 16 * amber + 25 * gold) * weight;
    }
  }
}

// Trace a short ray front-to-back. The coverage is independent of the light.
// Changing the light can reveal a crest, but must never move its outline.
function renderProfile(frame, start = 0, end = frame.height) {
  const { width, height, input, steps } = frame;
  const bankHeight = height * input.bankHeight;
  const pad = Math.ceil(bankHeight * 0.23) + 2;
  const stride = width + pad * 2;
  const pixels = frame.pixels ??= { width, height, data: new Uint8ClampedArray(width * height * 4) };
  if (input.stratus === 1) {
    makeTurbulence();
    renderStratus(pixels, input, start, end);
    if (input.twilight) tintTwilight(pixels, input, start, end);
    return { pixels };
  }
  const columns = frame.columns ??= cloudColumns(input, width, pad);
  const out = pixels.data;
  const { light, storm, deck, icon } = input;
  const aspect = input.aspect / input.bankHeight;
  const { intensity, daylight, tint = [1, 0.97, 0.91], direction } = light;
  const lx = direction[0] * intensity, ly = direction[1] * intensity - (1 - intensity) * 0.84;
  const beamX = lx * 9.2, beamY = ly * 10.3;
  const [edgeWidth, baseWidth, bandWidth] = cloudEdgeWidths(bankHeight, icon);
  const samples = icon ? 4 : steps;
  for (let band = 0; band < 3; band++) {
    const cover = input.cover[band];
    if (cover <= 0.001) continue;
    const ice = band === 2 && !icon;
    const sheet = icon ? 0 : clamp(deck + band * 0.44, 0, 1);
    const center = icon ? 0.4 : 0.54 - band * 0.158;
    const dx = input.drift[band * 2], dy = input.drift[band * 2 + 1] / input.bankHeight;
    const age = volumeAge(input, band);
    const scaleX = icon ? 66 : ice ? 34 : 106 + band * 25;
    const scaleY = icon ? 81 : ice ? 318 : 111 + sheet * 62;
    const erosion = (icon ? 0.066 : 0.138 + sheet * 0.047) * (1 - band * 0.18);
    // Each noise sample is in [-.5, .5]. Reject only empty air, even at
    // maximum erosion, widest edge AA and the lowest encoded depth (-.12).
    const halfEdge = (edgeWidth + baseWidth + band * bandWidth) * .5;
    const maxShape = (erosion + .038 + .126 + .012) * .5;
    const floorLimit = Math.min(.22, maxShape * (.29 + sheet * .63) + .12 * .09 + .035 + halfEdge);
    const optical = (icon ? 14 : ice ? input.iceGain : 7 + cover * 7.5) / samples;
    const shade = 0.94 - storm * 0.34 + band * 0.07;
    const day = 0.335 + 0.665 * daylight;
    const lightScale = intensity * (1 - storm * 0.64) * (1 - sheet * 0.22) * (1 - band * 0.14);
    for (let y = start; y < end; y++) {
      const screenY = (y + 0.5 - input.bankTop * height) / bankHeight;
      if (screenY < 0 || screenY > 1) continue;
      const worldY = screenY - (icon ? 0 : dy);
      const row = icon ? 0 : cloudVolumeRow(worldY, center);
      const local = worldY - center - row * ROW_PERIOD;
      let rowAlpha = 1 - smooth((Math.abs(local) - 0.48) / 0.095);
      if (!icon) {
        rowAlpha *= smooth((Math.min(screenY, 1 - screenY) - input.rim) / .11);
        const axis = screenY - local;
        rowAlpha *= smooth((axis + .2) / .3) * (1 - smooth((axis - .8) / .38));
      }
      if (rowAlpha <= 0) continue;
      const seed = input.seed + band * 31.37 + row * 11.73;
      const first = (band * 2 + (row & 1)) * stride + pad;
      const v = (local - (icon ? dy : 0)) * scaleY + seed * 7.43;
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 4;
        const previous = out[offset + 3] / 255;
        if (previous >= 0.988) continue;
        const i = (first + x) * 4;
        const base = (columns[i] - 128) / 310;
        const below = base - local;
        if (below < -floorLimit || below > (ice ? 0.42 : 0.94)) continue;
        const screenX = (x + 0.5) / width;
        const crop = icon ? 1 - smooth((((screenX - 0.5) / 0.425) ** 2 + (local / 0.34) ** 2 - 0.76) / 0.24) : 1;
        if (crop === 0) continue;
        const shear = (columns[i + 2] - 128) / 255;
        const slope = (columns[i + 3] - 128) / 128;
        const u = (screenX - dx) * aspect * scaleX + seed * 9.31;
        const flow = (icon ? 0.36 : 1) * vapor(u * 0.57 + age * 3.2, v * 0.47 - age * 4.1);
        const tx = u + flow * 8 + shear * 4 + age * 1.33;
        const ty = v + flow * 4 + (ice ? u * 0.41 : shear * 2) - age * 1.78;
        const ex = tx * 4.12 - ty * 2.71 + age * 4;
        const ey = ty * 4.12 + tx * 2.71 - age * 2;
        // Fine folds live on a larger billow. Resolve them at the rim;
        // keep the dense core quiet instead of cutting pinholes through it.
        const fine = (icon ? 0.36 : 1) * vapor(ex, ey);
        const fold = ice || icon ? 0 : vapor(ex * 1.83 + ey * 0.59 + age * 3, ey * 1.83 - ex * 0.59);
        const drift = fine * 0.038 + flow * 0.126 + fold * 0.012;
        const bend = clamp(flow * 0.126 + fine * 0.028 + 0.055 * shear, -0.15, 0.15);
        const centerX = x + bankHeight * bend;
        const crestIndex = Math.floor(centerX);
        const crest = (first + crestIndex) * 4;
        const depth = mix(columns[crest + 1], columns[crest + 5], centerX - crestIndex) / 255 - 0.12;
        if (below > depth + 0.36) continue;
        const altitude = clamp(below / Math.max(0.12, depth), 0, 1);
        let filaments;
        const surfaceLight = 0.395 + altitude * 0.37 + slope * lx * 0.30 - ly * (altitude - 0.42) * 0.56;
        // Widen the transition near the base while leaving the sunlit crest in focus.
        const fringe = (1 - smooth(altitude * 3)) * baseWidth;
        const transition = edgeWidth + fringe + band * bandWidth;
        let remaining = 1, scattered = 0, ambient = 0;
        for (let k = 0; k < samples; k++) {
          const z = (k + 0.5) * 2 / samples - 1;
          const px = tx + z * (21 + shear * 13);
          const py = ty + z * 12 + z * z * 5;
          const rx = centerX + z * bankHeight * (icon ? 0.026 : 0.078);
          const j = (first + Math.floor(rx)) * 4;
          const thickness = mix(columns[j + 1], columns[j + 5], rx - Math.floor(rx)) / 255 - 0.12;
          // Do not sample turbulence above the maximum possible crest.
          if (thickness - below + drift + .5 * erosion - thickness * .39 * z * z + z * .058 < -.5 * transition) continue;
          const mass = vapor(px, py);
          const shape = mass * erosion + drift;
          const top = thickness - below + shape - thickness * 0.39 * z * z + z * 0.058;
          const floor = below + shape * (0.29 + sheet * 0.63) - depth * 0.09 * z * z - z * 0.035;
          const distance = Math.min(top, floor, thickness * 0.55 + shape * 0.65);
          let density = smooth(0.5 + distance / transition);
          if (ice && input.iceGain > 1.35) density *= smooth((flow + fine * .43 + mass * .54 + .3) / .59);
          if (density <= 0) continue;
          const extinction = optical * density * (0.50 + mass * 0.54 + altitude * 0.095);
          const absorbed = remaining * extinction / (1 + extinction);
          filaments ??= icon ? fine : fine - vapor(ex + beamX * 0.68 - beamY * 0.45, ey + beamY * 0.68 + beamX * 0.45);
          const towardLight = vapor(px + beamX, py + beamY);
          // Fine shadows show through thin crests. Thick layers are lit in broader masses.
          const edge = 1 - smooth(Math.max(0, top) / 0.15);
          const relief = ice ? 1 : 0.25 + 0.62 * edge + 0.13 * (1 - density);
          const sunlit = clamp(surfaceLight + (mass - towardLight) * (0.91 + 0.21 * relief) + (fine * 0.19 + fold * 0.12) * relief, 0, 1.25);
          const through = 0.32 + 0.68 * smooth(thickness / 0.31);
          const direct = (0.07 + sunlit * 0.42) * (0.52 + 0.18 * edge + altitude * 0.22) * through;
          scattered += absorbed * direct;
          ambient += absorbed * (0.67 + altitude * 0.30 + (mass - towardLight) * (0.36 + 0.08 * relief) + flow * 0.20 +
            (fine * 0.15 + filaments * 0.35 + fold * 0.13) * relief);
          remaining -= absorbed;
          if (remaining < 0.012) break;
        }
        const weight = crop * rowAlpha * (1 - previous) * (ice ? 0.78 : 1) * (icon ? 1 : smooth(cover / 0.22));
        const alpha = (1 - remaining) * weight;
        if (alpha < 0.002) continue;
        const total = alpha + previous;
        // Soft shadow from the broad updraft on the light-facing side of this ray.
        const sunPath = vapor(u * 0.57 + age * 3.2 + beamX * 1.6, v * 0.47 - age * 4.1 + beamY * 1.6);
        const canopy = clamp(0.95 + (flow - sunPath) * 0.52 + (altitude - 0.42) * 0.24, 0.70, 1.125);
        const sky = ambient * shade * day * canopy;
        const sun = scattered * lightScale * canopy;
        const red = sky * (0.31 + daylight * 0.096) + sun * tint[0];
        const green = sky * (0.45 + daylight * 0.05) + sun * tint[1];
        const blue = sky * (0.72 - daylight * 0.10) + sun * tint[2];
        out[offset] = (red * weight * 255 + out[offset] * previous) / total;
        out[offset + 1] = (green * weight * 255 + out[offset + 1] * previous) / total;
        out[offset + 2] = (blue * weight * 255 + out[offset + 2] * previous) / total;
        out[offset + 3] = total * 255;
      }
    }
  }
  if (input.stratus > 0) renderStratus(pixels, input, start, end);
  if (input.twilight) tintTwilight(pixels, input, start, end);
  return { pixels };
}

function createProfileCompositor(document) {
  const source = document.createElement('canvas');
  const base = source.getContext('2d');
  return pixels => {
    if (!base) return null;
    if (source.width !== pixels.width) source.width = pixels.width;
    if (source.height !== pixels.height) source.height = pixels.height;
    base.putImageData(new document.defaultView.ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
    return source;
  };
}

// Keep both the shader submission and the GPU-to-image synchronization off
// the UI thread. A tile uses the lower left viewport of the shared surface.
const PROFILE_WORKER = 'nika-cloud-profile';
if (typeof globalThis.document === 'undefined' && globalThis.name === PROFILE_WORKER) {
  let volume, render, canUpload = typeof globalThis.createImageBitmap === 'function';
  globalThis.onmessage = async ({ data }) => {
    const { width, height, input } = data;
    let bitmap;
    if (data.volume) {
      try {
        volume ??= new globalThis.OffscreenCanvas(1, 1);
        render ??= await createVolumeRenderer(volume, stage => globalThis.postMessage({ stage }));
        if (render?.(width, height, input)) {
          bitmap = volume.transferToImageBitmap();
          if (volume.getContext('webgl')?.isContextLost() === false) {
            globalThis.postMessage({ result: { bitmap, volume: true } }, [bitmap]);
            return;
          }
          bitmap.close();
        }
      } catch {
        bitmap?.close();
      }
      render = volume = null;
      data.steps = 6;
    }
    // A cold CPU renderer may outlive the watchdog on a Retina surface.
    // Report completed strips without sending partial pixels or restarting
    // all queued work on the main thread while the worker is making progress.
    let result, progressAt = globalThis.performance.now() + WORKER_STALL_MS / 3;
    const rows = Math.max(1, Math.floor(32768 / width));
    for (let start = 0; start < height; start += rows) {
      const end = Math.min(height, start + rows);
      result = renderProfile(data, start, end);
      if (end < height && globalThis.performance.now() >= progressAt) {
        globalThis.postMessage({ progress: end });
        progressAt = globalThis.performance.now() + WORKER_STALL_MS / 3;
      }
    }
    if (canUpload) {
      try {
        bitmap = await globalThis.createImageBitmap(new globalThis.ImageData(result.pixels.data, width, height));
        globalThis.postMessage({ result: { bitmap, volume: false } }, [bitmap]);
        return;
      } catch {
        bitmap?.close();
        canUpload = false;
      }
    }
    globalThis.postMessage({ result }, [result.pixels.data.buffer]);
  };
}

// Last resort when dedicated workers are unavailable or have timed out.
// Keep the full resolution and ray count, but yield between small strips.
// Only a complete texture can replace the one currently moving on screen.
function createCooperativeProfiles(view) {
  if (!view?.performance?.now || !view.setTimeout || !view.clearTimeout) return null;
  const waiting = new Map();
  let active, timer = null;
  function schedule() {
    if (timer === null && (active || waiting.size)) timer = view.setTimeout(step, 0);
  }
  function step() {
    timer = null;
    if (!active) {
      active = Array.from(waiting.values()).find(job => job.frame.firstPaint) ?? waiting.values().next().value;
      if (!active) return;
      waiting.delete(active.owner);
    }
    const job = active;
    const start = view.performance.now();
    const rows = Math.max(1, Math.floor(1024 / job.frame.width));
    try {
      do {
        const end = Math.min(job.frame.height, job.row + rows);
        const result = renderProfile(job.frame, job.row, end);
        job.row = end;
        if (end === job.frame.height) {
          active = null;
          job.present(result);
          break;
        }
      } while (view.performance.now() - start < 2);
    } catch {
      active = null;
      job.failed?.();
    }
    schedule();
  }
  return {
    schedule(owner, frame, present, failed) {
      waiting.set(owner, { owner, frame, present, failed, row: 0 });
      schedule();
      return true;
    },
    cancel(owner) {
      waiting.delete(owner);
      if (active?.owner === owner) active = null;
      if (!active && !waiting.size && timer !== null) {
        view.clearTimeout(timer);
        timer = null;
      }
    },
  };
}

function createProfileQueue(view, onFailure, fallback, gpu) {
  if (!view?.Worker && !fallback) return null;
  const waiting = new Map();
  let worker, current, timer, resumeAt = 0, failed = false, retryAt = 0;
  function stop() {
    view.clearTimeout(timer);
    worker?.terminate();
    worker = current = null;
    waiting.clear();
  }
  function disable() {
    failed = true;
    retryAt = (view.performance?.now?.() ?? 0) + WORKER_RETRY_MS;
    // A cold worker or slow graphics driver can time out. Preserve each
    // pending owner's latest request, including first paint and its callback.
    if (fallback) {
      if (current?.present && !waiting.has(current.owner)) waiting.set(current.owner, current);
      for (const { owner, frame, present } of waiting.values()) {
        fallback.schedule(owner, frame, present, () => onFailure(owner));
      }
    } else onFailure();
    stop();
  }
  function stalled() {
    if (!current?.frame.volume) { disable(); return; }
    // Keep an unresponsive GL driver from moving every full-size ray trace
    // onto the UI thread. Give a clean CPU worker exactly one attempt.
    gpu.retryAt = (view.performance?.now?.() ?? 0) + WORKER_RETRY_MS;
    worker?.terminate();
    worker = null;
    if (current.present && !waiting.has(current.owner)) waiting.set(current.owner, current);
    current = null;
    dispatch();
  }
  function dispatch() {
    if (current) return;
    view.clearTimeout(timer);
    if (!waiting.size) {
      timer = view.setTimeout(stop, 10000);
      return;
    }
    // A worker can take much longer than the postMessage call. Give the
    // foreground time after an expensive job. A newly mounted sky goes first.
    const first = Array.from(waiting.values()).find(job => job.frame.firstPaint);
    const now = view.performance?.now?.() ?? 0;
    if (!first && resumeAt > now) {
      timer = view.setTimeout(dispatch, Math.ceil(resumeAt - now));
      return;
    }
    current = first ?? waiting.values().next().value;
    waiting.delete(current.owner);
    current.started = now;
    // Some WebKit builds expose OffscreenCanvas without worker WebGL.
    // Skip repeated probes, including jobs queued before the failure.
    if (now < gpu.retryAt && current.frame.volume) {
      current.frame.volume = false;
      current.frame.steps = 6;
    }
    try {
      if (!worker) {
        worker = new view.Worker(import.meta.url, { type: 'module', name: PROFILE_WORKER });
        const channel = worker;
        worker.onerror = worker.onmessageerror = () => { if (channel === worker) disable(); };
        worker.onmessage = ({ data: { result, progress, stage } }) => {
          if (worker !== channel || !current) { result?.bitmap?.close(); return; }
          // A cold context and program link can each occupy several seconds.
          // Only actual forward transitions get a fresh deadline, never polls.
          if (stage !== undefined) {
            if (current.frame.volume && ((!current.stage && stage === 'context') ||
                (current.stage === 'context' && stage === 'linked'))) {
              current.stage = stage;
              view.clearTimeout(timer);
              timer = view.setTimeout(stalled, WORKER_STALL_MS);
            }
            return;
          }
          if (progress !== undefined) {
            if (progress > (current.progress ?? 0) && progress < current.frame.height) {
              current.progress = progress;
              view.clearTimeout(timer);
              timer = view.setTimeout(stalled, WORKER_STALL_MS);
            }
            return;
          }
          try { current.present?.(result); }
          finally {
            // Playback takes ownership of native-size frames. Release all others.
            result.bitmap?.close();
            const now = view.performance?.now?.() ?? 0;
            if (current.frame.volume && !result.volume) gpu.retryAt = now + WORKER_RETRY_MS;
            const cost = now - current.started;
            resumeAt = now + clamp(cost - 16, 0, current.frame.input.icon ? 35 : 85);
            current = null;
            dispatch();
          }
        };
      }
      worker.postMessage(current.frame);
      timer = view.setTimeout(stalled, WORKER_STALL_MS);
    } catch { disable(); }
  }
  return {
    schedule(owner, frame, present) {
      if (!view.Worker || (failed && (view.performance?.now?.() ?? 0) < retryAt)) {
        return fallback?.schedule(owner, frame, present, () => onFailure(owner)) ?? false;
      }
      failed = false;
      fallback?.cancel(owner);
      // Only the most recent request per surface survives a slow paint.
      waiting.set(owner, { owner, frame, present });
      dispatch();
      return !failed || Boolean(fallback);
    },
    cancel(owner) {
      fallback?.cancel(owner);
      waiting.delete(owner);
      if (current?.owner === owner) current.present = null;
    },
  };
}

/** Only one synchronous draw per frame. Cheap worker submissions can share it. */
export function createCloudPaintQueue(view, onFrame = (timestamp, callback) => { callback(timestamp); }) {
  const jobs = new Map(), submissions = new Map();
  let draining = false;
  let scheduled = null, firstPaintTimer = null;
  function clearFirstPaintTimer() {
    if (firstPaintTimer !== null) view.clearTimeout(firstPaintTimer);
    firstPaintTimer = null;
  }
  function initialJob() {
    for (const entry of jobs) if (entry[1].firstFrame) return entry;
    return null;
  }
  function requestFrame() {
    if (draining) return;
    if (scheduled === null && jobs.size) scheduled = view.requestAnimationFrame(drain);
    if (firstPaintTimer === null && view.setTimeout && initialJob()) {
      firstPaintTimer = view.setTimeout(drainFirstPaint, 140);
    }
  }
  function run(entry, timestamp, fromTimer = false) {
    const [owner, { callback }] = entry;
    jobs.delete(owner);
    try { return onFrame(timestamp, callback, jobs.size > 0, fromTimer, owner); }
    finally { requestFrame(); }
  }
  function drain(timestamp) {
    scheduled = null;
    clearFirstPaintTimer();
    // At low refresh a one-job gate made the menu wait behind every icon.
    // Bound submissions by the initial queue and a fraction of an 8.33 ms frame.
    const start = view.performance?.now();
    draining = true;
    try {
      for (let left = Math.min(8, jobs.size); left && jobs.size; left--) {
        const delegated = run(jobs.entries().next().value, timestamp);
        if (delegated !== true || start == null || view.performance.now() - start >= 1) break;
      }
    } finally {
      draining = false;
      requestFrame();
    }
  }
  function drainFirstPaint() {
    firstPaintTimer = null;
    const next = initialJob();
    if (!next) return;
    // When the compositor is late, make one cheap profile available on the
    // ordinary event loop. Animated volume frames stay on the frame clock.
    if (scheduled !== null) view.cancelAnimationFrame(scheduled);
    scheduled = null;
    run(next, view.performance?.now() ?? Date.now(), true);
  }
  return {
    schedule(owner, callback, options) {
      // Only dispatch the first off-thread texture here. A slow animation
      // frame may spend its entire budget painting one hourly SVG icon.
      // Keep clicks in this task coalesced and let cancellation win.
      if (options?.firstFrame && options.workerPreview && view.queueMicrotask) {
        jobs.delete(owner);
        if (!submissions.has(owner)) view.queueMicrotask(() => {
          const submit = submissions.get(owner);
          if (!submit) return;
          submissions.delete(owner);
          onFrame(view.performance?.now() ?? Date.now(), submit, jobs.size > 0, false, owner);
        });
        submissions.set(owner, callback);
        return;
      }
      submissions.delete(owner);
      jobs.set(owner, { callback, firstFrame: options?.firstFrame === true });
      requestFrame();
    },
    cancel(owner) {
      submissions.delete(owner);
      jobs.delete(owner);
      if (firstPaintTimer !== null && !initialJob()) clearFirstPaintTimer();
      if (!jobs.size && scheduled !== null) {
        view.cancelAnimationFrame(scheduled);
        scheduled = null;
      }
    },
  };
}

function transport(input, vector) {
  const { cover } = input;
  // Register the same weighted flow as the continuous sheet. A cloud
  // bank with a silhouette uses its most visible layer instead.
  const weights = [cover[0], cover[1] * 0.7, cover[2] * 0.22];
  const axis = weights.indexOf(Math.max(...weights)) * 2;
  if (!input.stratus) return [vector[axis], vector[axis + 1]];
  // Match partial overcast too. Switching to a different layer at 100%
  // otherwise reverses the motion when low and mid-level winds oppose.
  const low = cover[0] / (cover[0] + cover[1] || 1);
  return [0, 1].map(i => mix(vector[axis + i], mix(vector[2 + i], vector[i], low), input.stratus));
}

// Keep the glass on the stationary viewport. Only new density samples are
// uploaded to the two planes. Wind and the crossfade run on the browser's
// animation timeline even while the next sample is still being calculated.
export function createCloudCompositor(canvas, context, solid, skyBuffer, onSurfaceChange) {
  const document = canvas.ownerDocument, view = document?.defaultView;
  if (!canvas.animate || !document?.timeline || !view?.performance?.now ||
      (!solid && !view.CSS?.supports?.('mix-blend-mode', 'plus-lighter'))) return null;
  const back = document.createElement('canvas');
  let other;
  try { other = back.getContext('2d', { alpha: true }); } catch { return null; }
  if (!other) return null;
  const viewport = document.createElement('div');
  viewport.setAttribute('data-weather-cloud-viewport', '');
  viewport.setAttribute('aria-hidden', 'true');
  viewport.style.cssText = 'position:absolute!important;overflow:hidden!important;isolation:isolate;pointer-events:none';
  // Both planes alternate as the foreground. An unmarked tile canvas inherits
  // the header reset (fixed inset, transform and opacity) on every other paint.
  if (!canvas.style.position) canvas.style.cssText = 'position:absolute!important;pointer-events:none';
  canvas.setAttribute('data-weather-cloud-buffer', '');
  back.setAttribute('data-weather-cloud-buffer', '');
  back.style.cssText = 'position:absolute!important;pointer-events:none;opacity:0';
  // Only the two cloud samples belong in the additive blend. A tile also
  // carries the sky and meteors, which must be composited once, underneath.
  let blend = viewport;
  if (!solid && skyBuffer) {
    blend = document.createElement('div');
    blend.style.cssText = 'position:absolute;inset:0;isolation:isolate;z-index:1;pointer-events:none';
    skyBuffer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    viewport.append(skyBuffer, blend);
  }
  blend.append(canvas, back);

  const planes = [{ node: canvas, context }, { node: back, context: other }];
  let active, last, pending, until = 0, disabled = false;
  function releasePending() {
    if (!pending) return;
    view.clearTimeout(pending.timer);
    pending.bitmap?.close();
    pending = null;
  }
  function stop(plane) {
    plane.drift?.cancel();
    plane.fade?.cancel();
    plane.drift = plane.fade = null;
  }
  // A lost 2D context can silently ignore drawImage. Do not fade the last
  // good texture into an empty buffer or disable playback for this page.
  const usable = plane => !plane.lost && !plane.context.isContextLost?.();
  function discard(plane) {
    stop(plane);
    plane.node.style.opacity = '0';
    until = 0;
    if (active === plane) {
      active = planes.find(other => other !== plane && other.node.style.opacity === '1' && usable(other));
    }
    if (active) {
      active.fade?.cancel();
      active.fade = null;
      active.node.style.opacity = '1';
    } else {
      delete canvas.dataset.weatherCloudPlayback;
      last = null;
      onSurfaceChange?.(false);
    }
  }
  // Listen on the viewport. A forecast canvas can be reused by a new
  // compositor after the old viewport is detached.
  function contextChange(event) {
    const plane = planes.find(item => item.node === event.target);
    if (!plane || disabled) return;
    plane.lost = event.type === 'contextlost';
    if (plane.lost) discard(plane);
    else if (!active && usable(plane)) onSurfaceChange?.(true);
  }
  viewport.addEventListener?.('contextlost', contextChange, true);
  viewport.addEventListener?.('contextrestored', contextChange, true);
  function reset() {
    releasePending();
    for (const plane of planes) {
      stop(plane);
      plane.node.style.cssText = 'position:absolute!important;inset:0;width:100%;height:100%;pointer-events:none';
    }
    back.style.opacity = '0';
    delete canvas.dataset.weatherCloudPlayback;
    active = last = null;
    until = 0;
  }
  function pause() {
    releasePending();
    for (const plane of planes) {
      plane.clock = null;
      for (const animation of [plane.drift, plane.fade]) {
        if (animation?.playState === 'running') animation.pause();
      }
    }
    last = null;
    until = 0;
  }
  function resume() {
    // Keep the last visible textures moving while the worker repaints.
    for (const plane of planes) {
      for (const animation of [plane.drift, plane.fade]) {
        if (animation?.playState === 'paused') animation.play();
      }
    }
  }
  function animate(node, frames, duration, now) {
    const animation = node.animate(frames, { duration, fill: 'both', easing: 'linear' });
    try { animation.startTime = now; }
    catch (error) { animation.cancel(); throw error; }
    return animation;
  }
  function upload(input, source, y, w, h, pixels, requestedAt) {
    if (disabled) return false;
    if (active && !usable(active)) discard(active);
    const plane = planes.find(item => item !== active && usable(item));
    if (!plane) return true;
    const now = view.performance.now();
    const maxBlend = input.budget === 'fast' ? 700 : input.budget === 'balanced' ? 450 : input.stratus > .5 ? 420 : 265;
    const arrivalGap = last == null ? 0 : (now - last) / 1000;
    const duration = last == null ? 200 : clamp(now - last, 100, maxBlend);
    // A synchronous canvas cannot wait for the other plane. Still measure
    // this arrival so one late sample cannot halve the following cadence.
    last = now;
    if (active && now < until) return true;
    const { node, context: target } = plane;
    stop(plane);
    if (node.width !== w) node.width = w;
    if (node.height !== h) node.height = h;
    try {
      if (pixels) {
        target.putImageData(new view.ImageData(pixels.data, w, h), 0, 0);
      } else {
        if (!solid) target.clearRect(0, 0, w, h);
        target.drawImage(source, 0, y, w, h, 0, 0, w, h);
      }
    } catch (error) {
      if (usable(plane)) throw error;
    }
    if (!usable(plane)) { discard(plane); return true; }

    const [vx, vy] = input.rate ? transport(input, input.rate) : [0, 0];
    // Use percentages of the enlarged plane, leaving one texel for linear
    // filtering. Register all planes at the same instant, including the time
    // spent in the worker. Never wrap or rewind at the end of the guard.
    const [mx, my] = input.margin ?? [.12, .12];
    const style = node.style;
    style.width = (100 + 200 * mx) + '%';
    style.height = (100 + 200 * my) + '%';
    style.left = (-100 * mx) + '%';
    style.top = (-100 * my) + '%';
    style.opacity = '1';
    if (solid) style.zIndex = '1';
    else if (node === back) style.mixBlendMode = 'plus-lighter';
    plane.clock = null;
    if (vx || vy) {
      const roomX = Math.max(0, mx - 1 / w) / (1 + 2 * mx);
      const roomY = Math.max(0, my - 1 / h) / (1 + 2 * my);
      const limit = Math.min(vx ? roomX / Math.abs(vx) : Infinity, vy ? roomY / Math.abs(vy) : Infinity);
      // Leave at least a quarter of the guard for motion on the first frame.
      // On replacement use the visible clock even if the worker has caught up.
      // The guard is symmetric, so a newer sample can start slightly upwind
      // without changing either the direction or speed of its animation.
      const sampled = Number.isFinite(requestedAt) ? requestedAt : now;
      const latency = Math.max(0, now - sampled) / 1000;
      const cursor = active?.clock?.(now);
      const age = cursor == null
        ? (latency < limit ? Math.min(latency, limit * .75) : 0)
        : clamp((cursor - sampled) / 1000, -limit, limit);
      const travel = limit - age;
      const stops = [[0, age]];
      // A software worker can miss several refreshes while serving five
      // surfaces. Keep the normal wind speed up to the reserve, then coast
      // within the last texels. Never repeat or expose an unpainted edge.
      // The first menu surface can arrive before a performance tier is known.
      // It then waits for the four tiles to finish their own first paints.
      const coldOrSoftware = view.Worker && (!active || !view.OffscreenCanvas);
      const reserve = latency >= limit * .75 || input.budget === 'fast' || coldOrSoftware;
      // In software rendering the five surfaces can take longer to refresh
      // than the usual 48 s tail. Extend only the coast, never the displacement.
      const backlog = Math.max(latency, arrivalGap);
      const coast = coldOrSoftware || input.budget === 'fast' ? 180 : clamp(backlog * 2, 48, 180);
      if ((reserve || backlog >= 5) && travel > .001 && travel < coast) {
        stops.push([travel * .60, age + travel * .60], [travel, age + travel * .78],
          [travel + coast / 6, age + travel * .88], [travel + coast, limit]);
      } else stops.push([Math.max(.001, travel), limit]);
      const duration = stops.at(-1)[0];
      // Read the same piecewise clock on a delayed handoff. No frame polling.
      plane.clock = time => {
        const elapsed = Math.max(0, time - now) / 1000;
        for (let i = 1; i < stops.length; i++) {
          const [end, to] = stops[i];
          if (elapsed > end) continue;
          const [start, from] = stops[i - 1];
          return sampled + 1000 * mix(from, to, (elapsed - start) / (end - start));
        }
        return sampled + limit * 1000;
      };
      plane.drift = animate(node, stops.map(([at, t]) => ({
        offset: at / duration,
        transform: 'translate3d(' + (vx * t * 100) + '%, ' + (vy * t * 100) + '%, 0)',
      })), duration * 1000, now);
    }
    if (active) {
      if (solid) active.node.style.zIndex = '0';
      active.fade?.cancel();
      // Source-over is exact for opaque layers. Transparent banks need the
      // premultiplied sum so a dense rim cannot dim halfway through a fade.
      if (!solid) {
        active.fade = animate(active.node, [{ opacity: 1 }, { opacity: 0 }], duration, now);
      }
      const previous = active;
      const fade = animate(node, [{ opacity: 0 }, { opacity: 1 }], duration, now);
      plane.fade = fade;
      fade.onfinish = () => {
        // A delayed finish can arrive after this pair of buffers was reused.
        if (active !== plane || plane.fade !== fade) return;
        previous.node.style.opacity = '0';
        stop(previous);
        // The inline opacity is already 1. Only wind needs to keep running.
        plane.fade = null;
        fade.cancel();
      };
      until = now + duration;
    }
    active = plane;
    canvas.dataset.weatherCloudPlayback = 'native';
    view.__nikaWeatherFrame?.(canvas);
    return true;
  }
  return {
    viewport, pause, resume, reset,
    get suspended() { return !planes.some(usable); },
    present(input, source, y, w, h, pixels, requestedAt, transfer) {
      if (disabled) return false;
      releasePending();
      // Keep at most one incoming worker result while both planes are
      // visible. The shared main-thread WebGL canvas cannot be retained.
      const wait = until - view.performance.now();
      if (wait > 0 && transfer && view.setTimeout) {
        const bitmap = transfer.bitmap;
        const timer = view.setTimeout(() => {
          pending = null;
          try { this.present(input, source, y, w, h, pixels, requestedAt); }
          finally { bitmap?.close(); }
        }, Math.ceil(wait));
        transfer.bitmap = null;
        pending = { timer, bitmap };
        return true;
      }
      try { return upload(input, source, y, w, h, pixels, requestedAt); }
      catch {
        disabled = true;
        reset();
        return false;
      }
    },
  };
}

// Volume tracing and presentation run on different clocks. Keep at most three
// original samples per visible surface. Never resample a previous blend.
function createCloudPlayback(document, reduced) {
  const view = document.defaultView;
  const surfaces = new WeakMap();

  function retire(sample) {
    if (sample?.bitmap) {
      sample.bitmap.close();
      sample.bitmap = null;
    }
    return sample;
  }

  function cancel(owner) {
    const state = surfaces.get(owner);
    if (state?.raf != null) view.cancelAnimationFrame(state.raf);
    if (state) {
      retire(state.from);
      retire(state.to);
      retire(state.next);
    }
    surfaces.delete(owner);
  }

  function wake(owner, state) {
    if (state.last === null) state.last = view.performance.now();
    // Tiles already have a display clock that paints the sky before rain and ice.
    if (state.tile || state.raf != null) return;
    state.raf = view.requestAnimationFrame(now => {
      state.raf = null;
      advance(owner, now);
      if (state.last !== null && surfaces.get(owner) === state) wake(owner, state);
    });
  }

  // Wind is available before a worker finishes tracing the next volume.
  // Integrate the same projected displacement even during that first wait.
  function track(owner, input) {
    const state = surfaces.get(owner);
    if (!state?.from || state.icon || state.seed !== input.seed || input.time <= state.track.time) return;
    const { track } = state;
    const dt = input.time - track.time;
    const [x, y] = transport(input, input.drift);
    state.vx = (x - track.x) / dt;
    state.vy = (y - track.y) / dt;
    state.track = { x, y, time: input.time };
    state.windUntil = view.performance.now() + 2500;
    if (state.vx || state.vy) wake(owner, state);
  }

  // Keep the full velocity inside the guard. If tracing falls far behind,
  // approach the texture boundary continuously instead of hitting a hard stop.
  function offset(distance, margin) {
    if (!margin) return 0;
    const tail = margin * 0.4;
    const extra = Math.abs(distance) - (margin - tail);
    if (extra <= 0) return distance;
    return Math.sign(distance) * (margin - tail * tail / (tail + extra));
  }

  // A solid profile can replace the previous frame only when every filter
  // footprint stays inside the texture. Keep one pixel of overscan on all sides.
  function coversFrame(state, sample) {
    if (!sample.opaque) return false;
    const { width, height, mx, my } = state;
    return Math.abs(state.x - sample.drift[0]) * (width + 2 * mx) <= mx - 1 &&
      Math.abs(state.y - sample.drift[1]) * (height + 2 * my) <= my - 1;
  }

  function draw(state, sample, weight) {
    const { context, width, height, mx, my } = state;
    // The icon margin stays fixed while its lobes and lighting evolve inside it.
    const x = offset((state.x - sample.drift[0]) * (width + 2 * mx), mx);
    const y = offset((state.y - sample.drift[1]) * (height + 2 * my), my);
    context.globalAlpha = weight;
    context.drawImage(sample.bitmap ?? sample.canvas, x - mx, y - my, width + 2 * mx, height + 2 * my);
  }

  function advance(owner, now) {
    const state = surfaces.get(owner);
    if (state?.last == null) return false;
    const { context, width, height } = state;
    if (document.hidden || reduced?.matches || context.canvas.width !== width || context.canvas.height !== height ||
        owner.isConnected === false || (state.icon && !context.canvas.isConnected)) {
      cancel(owner);
      return false;
    }
    if (now <= state.last) return false;
    // Spread an isolated missed frame across subsequent paints. Adapt to a
    // consistently slower display instead of permanently losing distance.
    const elapsed = (now - state.last) / 1000;
    const limit = Math.max(0.085, state.cadence * 1.6);
    const dt = Math.min(limit, elapsed + Math.min(state.lag, elapsed * 0.4));
    state.lag = clamp(state.lag + elapsed - dt, 0, 2.5);
    state.cadence = mix(state.cadence, Math.min(elapsed, limit * 3), 0.25);
    const travel = now <= state.windUntil ? dt : Math.min(dt, Math.max(0, state.windUntil - state.last) / 1000);
    state.last = now;
    const moving = travel > 0 && (state.vx || state.vy);
    if (moving) {
      state.x += state.vx * travel;
      state.y += state.vy * travel;
    }
    if (!state.to) {
      if (!moving) { state.last = null; return false; }
      if (!coversFrame(state, state.from)) context.clearRect(0, 0, width, height);
      draw(state, state.from, 1);
      view.__nikaWeatherFrame?.(context.canvas);
      return true;
    }
    // Hold a steady morph rate across display frames. Ease out only when a
    // delayed worker has nearly exhausted the last available sample.
    const ahead = (state.next ?? state.to).time - state.time;
    const speed = state.morphRate * Math.min(1, ahead / (state.interval * 0.1));
    // Reserve an intermediate shape on a lone late sample. With another
    // sample already available, keep up even on a persistently slow display.
    const budget = state.next ? ahead : (state.to.time - state.from.time) * 0.6;
    state.time += Math.min(ahead, budget, dt * speed);
    if (state.to.time - state.time < 0.0005 && state.next) {
      state.spare = retire(state.from);
      state.from = state.to;
      state.to = state.next;
      state.next = null;
    }
    const { from, to } = state;
    const t = clamp((state.time - from.time) / (to.time - from.time), 0, 1);
    const done = !state.next && to.time - state.time < 0.0005;
    // Source-over already multiplies the first colour by (1 - t) for
    // opaque samples. Translucent edges need the premultiplied sum instead.
    const solid = coversFrame(state, to) && (done || coversFrame(state, from));
    context.save();
    try {
      if (!solid) context.clearRect(0, 0, width, height);
      if (!done) {
        draw(state, from, solid ? 1 : 1 - t);
        if (!solid) context.globalCompositeOperation = 'lighter';
      }
      draw(state, to, done ? 1 : t);
    } finally { context.restore(); }
    view.__nikaWeatherFrame?.(context.canvas);
    if (done) {
      state.time = to.time;
      state.spare = retire(from);
      state.from = to;
      state.to = null;
    }
    return true;
  }

  function present(owner, context, width, height, input, source, y, w, h, first, pixels, transfer) {
    const { icon, tile, time, seed } = input;
    const drift = transport(input, input.drift);
    let state = surfaces.get(owner);
    if (first || (state && (state.context !== context || state.seed !== seed ||
        state.width !== width || state.height !== height || time < state.from.time))) {
      cancel(owner);
      state = null;
    }
    if (!state) {
      const [vx, vy] = input.rate ? transport(input, input.rate) : [0, 0];
      // Budget six seconds of travel, capped to protect fine detail.
      const mx = icon ? 0 : Math.ceil(width * clamp(Math.abs(vx) * 6, 0.018, 0.05));
      const my = icon ? 0 : Math.ceil(height * clamp(Math.abs(vy) * 6, 0.024, 0.05));
      state = { context, width, height, seed, icon, tile, time, last: null,
        track: { time, x: drift[0], y: drift[1] }, windUntil: view.performance.now() + 2500,
        x: drift[0], y: drift[1], vx, vy, mx, my, cadence: 1 / 30, lag: 0 };
      surfaces.set(owner, state);
    }
    const latest = state.next ?? state.to ?? state.from;
    if (latest && time <= latest.time) return true;
    // Read the timestamp before reusing a queued buffer for a newer sample.
    const interval = latest && clamp(time - latest.time, 0.05, 2);
    const sample = retire(state.next) ?? state.spare ?? {};
    state.spare = null;
    if (transfer && source.width === w && source.height === h) {
      // Keep native-size ImageBitmaps until their last displayed frame. A
      // larger shared GPU surface must be cropped before retaining a tile.
      sample.bitmap = source;
      transfer.bitmap = null;
      sample.canvas = null;
    } else {
      const buffer = sample.canvas ??= document.createElement('canvas');
      if (buffer.width !== w) buffer.width = w;
      if (buffer.height !== h) buffer.height = h;
      const target = buffer.getContext('2d');
      if (!target || (pixels && !target.putImageData)) { cancel(owner); return false; }
      if (pixels) {
        target.putImageData(new view.ImageData(pixels.data, w, h), 0, 0);
      } else {
        target.clearRect(0, 0, w, h);
        target.drawImage(source, 0, y, w, h, 0, 0, w, h);
      }
    }
    sample.opaque = input.stratus === 1;
    sample.time = time;
    sample.drift = drift;
    if (!state.from) {
      state.from = sample;
      context.clearRect(0, 0, width, height);
      draw(state, sample, 1);
      if (state.vx || state.vy) wake(owner, state);
      return true;
    }
    state.interval = state.interval ? mix(state.interval, interval, 0.3) : interval;
    // Keep a quarter of a sample in reserve for delivery jitter. Correct
    // only the shape clock, leaving the measured wind on real elapsed time.
    const lead = (time - state.time) / state.interval;
    state.morphRate = clamp(1 + (lead - 1.25) * 0.3, 0.85, 1.2);
    if (state.to) state.next = sample;
    else state.to = sample;
    wake(owner, state);
    return true;
  }
  return { present, track, advance, cancel };
}

/** One GPU rasterizer per document, copied to the existing weather canvases. */
export function getProceduralCloudPainter(document) {
  let painter = painters.get(document);
  if (painter) return painter;
  const volumeCanvas = document.createElement('canvas');
  volumeCanvas.width = 1;
  volumeCanvas.height = 1;
  const view = document.defaultView;
  const performance = view?.performance;
  let profileUntil = 0, queued = false, queuedVolume = false, delegated = false;
  const workerVolume = Boolean(view?.OffscreenCanvas?.prototype?.transferToImageBitmap);
  let lastFrame, previousVolume = false, previousBacklog = false, stalls = 0;
  const initial = new Map();
  const fallback = createCooperativeProfiles(view);
  const gpu = { retryAt: 0 };
  function failInitial(owner) {
    const ticket = initial.get(owner);
    if (!ticket) return;
    initial.delete(owner);
    const { canvas } = ticket.context;
    if (!document.hidden && canvas.width === ticket.width && canvas.height === ticket.height) ticket.onFailure?.();
  }
  const background = createProfileQueue(view, owner => {
    if (owner) failInitial(owner);
    else for (const key of [...initial.keys()]) failInitial(key);
  }, fallback, gpu);
  // Hourly icons otherwise force a synchronous WebGL readback on every
  // display frame. Keep their tiny surfaces separate from the full-size sky.
  const icons = createProfileQueue(view, () => {}, fallback, gpu);
  const reduced = view?.__nikaWeatherMotionMedia || view?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const playback = createCloudPlayback(document, reduced);
  let activeOwner;
  const queue = view?.requestAnimationFrame && createCloudPaintQueue(view, (timestamp, callback, backlog, fromTimer, owner) => {
    // Back off only for sustained contention. A background tab or a slow
    // startup must not lock every subsequent cloud to a degraded renderer.
    const gap = timestamp - lastFrame;
    stalls = previousVolume && previousBacklog && gap > 140 && gap < 1000 ? stalls + 1 : 0;
    if (fromTimer || stalls >= 2) profileUntil = timestamp + 12000;
    lastFrame = timestamp;
    queuedVolume = false;
    delegated = false;
    queued = true;
    activeOwner = owner;
    try { callback(timestamp); }
    finally {
      queued = false;
      activeOwner = null;
      previousVolume = queuedVolume;
      previousBacklog = backlog;
    }
    return delegated;
  });
  let renderVolume;
  volumeCanvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    gpu.retryAt = (performance?.now() ?? 0) + WORKER_RETRY_MS;
  });
  volumeCanvas.addEventListener('webglcontextrestored', () => { renderVolume = undefined; });
  let composeProfile;
  function present(owner, context, width, height, input, options, source, y, w, h, pixels, transfer) {
    if (options.compositor && !reduced?.matches &&
        options.compositor.present(input, source, y, w, h, pixels, options.requestedAt, transfer)) return true;
    if (owner && options.replace && !reduced?.matches && view.performance?.now &&
        playback.present(owner, context, width, height, input, source, y, w, h, options.preview, pixels, transfer)) return true;
    if (pixels) {
      composeProfile ??= createProfileCompositor(document);
      source = composeProfile(pixels);
      if (!source) return false;
    }
    if (options.replace) context.clearRect(0, 0, width, height);
    context.drawImage(source, 0, y, w, h, 0, 0, width, height);
    return true;
  }
  function paintPixels(owner, context, width, height, input, options, result) {
    const { pixels, bitmap } = result;
    if (bitmap) {
      return present(owner, context, width, height, input, options, bitmap, bitmap.height - height, width, height, null, result);
    }
    return present(owner, context, width, height, input, options, null, 0, pixels.width, pixels.height, pixels);
  }
  painter = {
    advance: playback.advance,
    // A static first frame needs the full profile, but no playback loop.
    prepare(owner, context, width, height, options, ready, onFailure) {
      if (!background || !options.preview || options.appearance.clearSky) return false;
      const previous = initial.get(owner);
      const still = Boolean(reduced?.matches);
      if (previous?.context === context && previous.width === width && previous.height === height && previous.still === still) return true;
      if (previous) background.cancel(owner);
      const ticket = { context, width, height, still, onFailure };
      initial.set(owner, ticket);
      // Use the same full-resolution shader for the first visible frame.
      // A CPU-only preview previously blocked all four tiles behind the menu.
      const frame = {
        width, height, input: frameOptions(options, width, height), firstPaint: true,
        volume: workerVolume && fitsVolume(width, height), steps: still ? 6 : options.variant === 'tile' ? 4 : 3,
      };
      const accepted = background.schedule(owner, frame, result => {
        if (initial.get(owner) !== ticket) return;
        initial.delete(owner);
        if (document.hidden || context.canvas.width !== width || context.canvas.height !== height) return;
        let painted;
        try { painted = paintPixels(owner, context, width, height, frame.input, options, result); }
        catch { painted = false; }
        if (options.compositor?.suspended) return;
        if (!painted) { onFailure?.(); return; }
        context.canvas.dataset.weatherCloudEngine = result.volume ? 'volume' : 'profile';
        ready();
      });
      if (!accepted) initial.delete(owner);
      delegated = accepted;
      return accepted;
    },
    schedule(owner, callback, options) {
      if (queue) queue.schedule(owner, callback, options);
      else callback(performance?.now() ?? 0);
    },
    cancel(owner) {
      playback.cancel(owner);
      queue?.cancel(owner);
      initial.delete(owner);
      background?.cancel(owner);
      icons?.cancel(owner);
    },
    paint(context, width, height, options) {
      if (!(width > 0 && height > 0) || !options?.appearance) return false;
      const owner = activeOwner;
      if (queued && (reduced?.matches || options.preview || options.appearance.clearSky)) {
        playback.cancel(owner);
        initial.delete(owner);
        background?.cancel(owner);
        icons?.cancel(owner);
      }
      if (options.appearance.clearSky) {
        if (options.replace) context.clearRect(0, 0, width, height);
        return true;
      }
      const input = frameOptions(options, width, height);
      if (owner && options.replace && !reduced?.matches) playback.track(owner, input);
      // Callers that did not opt into prepare() can still request a synchronous frame.
      const animated = queued && !options.preview && options.replace && !reduced?.matches;
      const worker = input.icon ? icons : background;
      const frame = { width, height, input, steps: reduced?.matches ? 6 : input.tile ? 4 : 3 };
      function presentProfile(result) {
        if (animated && (context.canvas.width !== width || context.canvas.height !== height || document.hidden)) return;
        if (context.canvas.dataset) context.canvas.dataset.weatherCloudEngine = result.volume ? 'volume' : 'profile';
        return paintPixels(owner, context, width, height, input, options, result);
      }
      function submit() {
        delegated = Boolean(worker?.schedule(owner, frame, presentProfile));
        return delegated;
      }
      // Keep native samples even when the GPU is busy. The worker traces
      // slower frames at full detail; playback supplies the in-between motion.
      const useVolume = !options.preview && fitsVolume(width, height);
      // A late first rAF only predicts contention on the UI thread. Keep
      // shader submission in the worker while the main renderer backs off.
      if (useVolume && animated && workerVolume) frame.volume = true;
      // When worker WebGL is unavailable, trace the same full-size CPU
      // profile off the main thread for broken cloud as well as overcast.
      if (animated && submit()) return true;
      const allowLocal = useVolume && (!gpu.retryAt || (performance?.now() ?? 0) >= gpu.retryAt) &&
        (!queued || lastFrame >= profileUntil);
      if (allowLocal && renderVolume === undefined) {
        try { renderVolume = createVolumeRenderer(volumeCanvas); } catch { renderVolume = null; }
      }
      const started = performance?.now();
      if (allowLocal && renderVolume?.(width, height, input)) {
        if (queued) worker?.cancel(owner);
        if (context.canvas.dataset) context.canvas.dataset.weatherCloudEngine = 'volume';
        present(owner, context, width, height, input, options, volumeCanvas, volumeCanvas.height - height, width, height);
        if (queued) {
          queuedVolume = true;
          if (Number.isFinite(started) && performance.now() - started > 90) profileUntil = lastFrame + 12000;
        }
        return true;
      }
      if (context.canvas.dataset) context.canvas.dataset.weatherCloudEngine = 'profile';
      // Direct requests and reduced-motion frames are synchronous.
      return presentProfile(renderProfile(frame)) !== false;
    },
  };
  painters.set(document, painter);
  return painter;
}
