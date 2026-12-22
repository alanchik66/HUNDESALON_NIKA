// The photo is a static foreground. The existing sky, sun, moon and weather
// simulation continue independently even when the image service is unavailable.
const cc0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const views = [
  {
    key: 'leipzig', lat: 51.34, lon: 12.37, names: ['leipzig', 'лейпциг', 'ляйпциг', 'лайпциг', 'лейпцыг', 'stötteritz', 'leipzig-stötteritz'],
    title: 'Leipzig, Fockeberg, view to the city.jpg', credit: 'Dguendel',
    license: 'CC BY 4.0', link: 'https://creativecommons.org/licenses/by/4.0/',
    ridge: 52, silhouette: 368,
    // These are CSS clip coordinates relative to the original Commons thumbnail.
    outline: '0,448 95,444 95,424 154,421 154,442 190,442 188,196 210,195 210,186 244,185 244,171 280,172 322,126 322,80 324,124 332,123 334,430 365,438 374,417 374,330 395,329 395,320 412,318 414,283 418,317 448,318 456,335 456,444 525,431 578,448 676,436 749,450 764,440 765,410 783,410 783,400 809,400 810,411 819,411 820,444 860,448 873,412 884,449 894,447 898,411 905,446 1005,456 1005,409 994,407 1010,392 1023,295 1033,217 1045,308 1057,398 1069,409 1058,410 1059,456 1161,453 1240,443 1280,450',
  },
  {
    key: 'berlin', lat: 52.52, lon: 13.41, names: ['berlin', 'берлин', 'берлін', 'nikolaiviertel', 'berlin-mitte', 'mitte', 'митте', 'мітте'],
    regions: ['state of berlin', 'land berlin', 'berlin', 'берлин', 'берлін'],
    title: 'Berlin Skyline Architecture City Germany Lights.jpg', credit: '2197494', license: 'CC0', link: cc0,
    ridge: 58, silhouette: 478,
    outline: '0,470 90,473 101,450 120,438 127,409 132,437 149,451 158,476 254,480 487,491 487,473 500,488 537,487 537,480 592,488 604,400 608,486 615,406 621,494 660,495 660,472 706,470 706,497 780,500 790,450 801,500 917,502 917,460 929,460 944,418 959,460 970,460 970,506 1071,507 1079,279 1065,270 1060,258 1061,246 1070,232 1079,226 1080,26 1083,26 1090,226 1102,233 1110,247 1110,262 1104,272 1092,280 1098,507 1239,507 1239,499 1280,499',
  },
  {
    key: 'dresden', lat: 51.05, lon: 13.74, names: ['dresden', 'дрезден'],
    title: 'Silhouette von Dresden.jpg', credit: 'Brücke-Osteuropa', license: 'CC0', link: cc0,
    ridge: 80, silhouette: 216,
    outline: '0,245 10,216 86,189 98,179 154,191 154,181 239,220 249,186 255,179 273,215 280,198 302,157 304,120 313,96 320,118 324,157 340,196 343,137 355,89 368,138 372,227 392,215 399,175 405,207 452,201 459,155 466,201 469,128 477,112 516,76 522,51 530,75 566,110 565,50 574,14 582,52 586,223 598,160 609,141 616,52 623,137 636,155 640,236 751,232 756,128 761,227 803,232 813,203 826,197 826,166 857,165 857,154 922,155 922,166 944,168 944,240 1004,224 1081,232 1088,148 1106,98 1125,149 1131,237 1205,223 1219,154 1227,111 1238,155 1247,223 1280,234',
  },
];

export function localView(location) {
  const name = String(location.name || '').toLowerCase().split(/\s+[-–—]\s+|,/)[0].trim();
  // GeoNames may return a district as the locality in a city-state.
  const region = String(location.region || '').trim().toLowerCase();
  return views.find(view => (view.names.includes(name) || view.regions?.includes(region)) &&
    Math.abs(location.lat - view.lat) < .14 && Math.abs(location.lon - view.lon) < .21);
}

// Coordinates use each original 1280px photograph. A row is
// [left, top, columns, floors, strideX, strideY, paneWidth, paneHeight, slopeY?].
// Only windows on the visible faces, never a random field across the skyline.
const facades = {
  leipzig: {
    rows: [
      [198, 208, 2, 23, 8, 11.6, 6, 4], [218, 206, 5, 6, 7.6, 12.1, 6, 7],
      [218, 279, 5, 18, 7.6, 10.7, 6, 5], [270, 208, 10, 7, 4.4, 12, 3, 8],
      [271, 291, 10, 18, 4.4, 10.7, 3, 5], [389, 345, 3, 10, 11, 6, 8, 4],
      [432, 341, 1, 18, 0, 7, 4, 4], [447, 345, 2, 19, 5, 6.5, 3, 4],
      [774, 416, 4, 5, 11, 10, 5, 6], [97, 430, 1, 4, 0, 7, 7, 4],
      [77, 463, 3, 2, 6, 8, 4, 5], [0, 464, 7, 1, 8, 0, 6, 3],
      [149, 470, 8, 3, 8, 12, 6, 4], [367, 445, 7, 2, 9.5, 13, 4, 7],
      [445, 512, 4, 2, 14, 17, 7, 8], [697, 478, 5, 2, 6, 8, 4, 4],
      [934, 476, 4, 1, 14, 0, 5, 6], [1039, 520, 7, 1, 10, 0, 5, 8],
      [1143, 520, 3, 1, 10, 0, 5, 8], [1211, 502, 3, 1, 14, 0, 6, 10],
      [607, 531, 5, 1, 11, 0, 5, 6], [892, 595, 6, 1, 12, 0, 6, 8],
      [1037, 655, 6, 2, 7, 32, 4, 15], [153, 617, 8, 1, 23, 0, 9, 9],
    ],
    // Warm uplights below the spire and dome, smaller glow on the tower crown.
    pools: [[1033, 407, 46, 99], [1030, 438, 39, 40], [397, 438, 49, 45], [299, 195, 32, 14], [794, 463, 46, 23]],
    trim: 'M287 192h24v4h-24z M1009 406h48v3h-48z M1017 422h4v23h-4z M1043 422h4v23h-4z M1019 351h27v2h-27z M366 438h61v3h-61z',
    lamps: [[45, 486], [105, 481], [166, 495], [205, 503], [342, 455], [353, 467], [466, 464], [525, 482], [566, 483],
      [617, 494], [678, 466], [720, 470], [758, 482], [828, 466], [843, 468], [924, 504], [973, 509], [999, 507],
      [1073, 494], [1132, 479], [1187, 484], [1235, 472], [245, 534], [376, 543], [816, 527], [1015, 542], [1136, 544]],
  },
  berlin: {
    rows: [
      [525, 493, 2, 8, 7, 6, 5, 3], [541, 493, 4, 9, 7, 6, 5, 3], [628, 513, 10, 8, 7.6, 6, 4, 4],
      [673, 476, 5, 8, 5.6, 4, 3, 2], [718, 519, 7, 5, 6.2, 8, 5, 4], [801, 523, 16, 2, 7, 6, 5, 3],
      [1102, 539, 16, 8, 5.8, 6, 3, 4], [1215, 542, 8, 8, 8, 6, 4, 3], [1199, 598, 9, 6, 9, 10, 5, 5],
      [968, 613, 25, 2, 8, 16, 4, 10,-.3], [831, 591, 18, 2, 7, 16, 4, 9, 1.1],
      [233, 571, 10, 2, 10, 10, 5, 5,.3], [271, 539, 12, 2, 9, 9, 6, 6,.1],
      [407, 543, 12, 3, 9, 8, 6, 5,.2], [476, 586, 10, 3, 10, 9, 5, 5],
      [308, 726, 6, 4, 11, 18, 6, 10,-.7], [571, 701, 6, 3, 13, 16, 5, 9, -1.7],
    ],
    pools: [[1085, 256, 37, 35], [1085, 304, 14, 100], [1085, 520, 26, 138], [945, 542, 37, 109],
      [127, 510, 74, 67], [608, 570, 42, 76], [948, 631, 158, 73], [792, 525, 24, 52]],
    trim: 'M1062 256h46v4h-46z M1076 288h19v3h-19z M1076 294h19v2h-19z M918 464h50v4h-50z M942 485a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M91 483h70v3h-70z M588 578h4v14h-4z M600 577h4v15h-4z',
    lamps: [[53, 513], [91, 537], [171, 546], [224, 515], [250, 529], [325, 498], [377, 516], [450, 527], [493, 508],
      [559, 561], [651, 561], [720, 562], [763, 566], [819, 555], [982, 521], [1000, 523], [1041, 542], [1122, 594],
      [1170, 598], [1182, 611], [77, 578], [35, 604], [115, 614], [183, 606], [231, 612], [367, 622], [1062, 666], [1169, 664]],
  },
  dresden: {
    rows: [
      [49, 235, 3, 3, 13, 13, 6, 6], [99, 240, 3, 2, 9, 14, 5, 6], [154, 229, 5, 2, 14, 17, 5, 9],
      [277, 253, 5, 1, 12, 0, 6, 10], [487, 247, 9, 2, 10, 22, 6, 12], [599, 251, 5, 2, 14, 20, 7, 11],
      [671, 251, 10, 2, 14, 20, 7, 10], [854, 174, 3, 6, 10, 15.6, 6, 8], [905, 176, 6, 6, 6, 16, 4, 7,.35],
      [1149, 257, 8, 2, 15, 12, 7, 6], [1244, 258, 3, 2, 14, 12, 7, 6],
    ],
    pools: [[311, 218, 49, 76], [358, 210, 20, 82], [522, 181, 70, 102], [616, 215, 37, 75],
      [1105, 213, 36, 103], [1226, 203, 26, 61], [565, 265, 185, 40], [128, 268, 88, 49]],
    trim: 'M291 227h43v3h-43z M309 132h4v16h-4z M478 177h101v4h-101z M570 95h9v5h-9z M598 214h39v3h-39z M476 238h319v2h-319z M1106 147a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M1212 217h32v3h-32z',
    lamps: [[26, 247], [90, 245], [138, 257], [240, 269], [270, 269], [335, 275], [390, 268], [424, 260],
      [467, 274], [625, 273], [773, 271], [843, 260], [929, 259], [990, 261], [1040, 257], [1101, 252], [1162, 250], [1258, 243]],
  },
};


// For unfamiliar photographs only accept repeated, bounded dark openings in a
// lighter wall. If the scene has no convincing rows, keep just the horizon glow.
export function windowRows(pixels, width, height) {
  const scale = 1280 / width;
  const rows = [];
  const luma = new Uint8Array(width * height);
  for (let i = 0; i < luma.length; i++) {
    luma[i] = (pixels[i * 4] + 2 * pixels[i * 4 + 1] + pixels[i * 4 + 2]) >> 2;
  }
  for (let y = Math.ceil(height * .34); y < height * .80 && rows.length < 140; y++) {
    const line = [];
    for (let x = 2; x < width - 9; x++) {
      const i = y * width + x;
      if (luma[i] > 145 || luma[i - 1] - luma[i] < 21 || luma[i - width] - luma[i] < 24) continue;
      const threshold = luma[i] + 19;
      let w = 1;
      while (w <= 7 && luma[i + w] < threshold) w++;
      if (w > 7) continue;
      let h = 1;
      while (h <= w * 2 + 1 && y + h < height) {
        const j = i + h * width;
        if (luma[j] >= threshold || luma[j + w - 1] >= threshold ||
          luma[j - 1] < threshold || luma[j + w] < threshold) break;
        h++;
      }
      if (h < Math.ceil(w * .75) || h > w * 2 + 1 || luma[i + h * width] < luma[i] + 10) continue;
      line.push({ x, w, h });
      x += w;
    }
    for (let n = 1; n + 1 < line.length; n++) {
      const a = line[n - 1], b = line[n], c = line[n + 1];
      const pitch = b.x - a.x;
      if (pitch > b.w * 5 + 2 || Math.abs(c.x - b.x - pitch) > 1 ||
        [a, c].some(p => Math.abs(p.w - b.w) > 1 || Math.abs(p.h - b.h) > 1)) continue;
      for (const p of [a, b, c]) {
        if (p.used || rows.length >= 240) continue;
        p.used = true;
        rows.push([p.x * scale, y * scale, 1, 1, 0, 0, Math.round(p.w * scale), Math.round(p.h * scale)]);
      }
    }
  }
  return rows;
}

// Anchor warm points to lower openings on detected facades. Never scatter
// lights on the sky, water or a landscape with no recognisable buildings.
export function facadeLamps(rows, height) {
  const lamps = [];
  for (const [x, y, , , , , w, h] of rows.slice().reverse()) {
    if (y < height * .48 || y > height * .76 || lamps.some(([cx]) => Math.abs(cx - x) < 56)) continue;
    lamps.push([x + w / 2, y + h]);
  }
  return lamps;
}

function detectWindows(image) {
  const sample = document.createElement('canvas');
  try {
    sample.width = 480;
    sample.height = Math.min(480, Math.round(480 * image.naturalHeight / image.naturalWidth));
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    if (!ctx || !sample.height || image.naturalHeight > image.naturalWidth) return;
    ctx.drawImage(image, 0, 0, sample.width, sample.height);
    const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
    const rows = windowRows(pixels, sample.width, sample.height);
    if (rows.length) return { rows, pools: [], lamps: facadeLamps(rows, sample.height * 1280 / sample.width) };
  } catch {
    // Missing image readback must never discard the original view or its credit.
    return undefined;
  } finally {
    sample.width = sample.height = 0;
  }
}

// Draw once per view. Batch equal panes into paths instead of creating a DOM
// node per window. A fixed sequence keeps the same flats lit across reopens.
function cityLights(image, layout) {
  const height = image ? image.naturalHeight * 1280 / image.naturalWidth : 190;
  const view = image?.dataset.view || 'terrain';
  function svgNode(tag, attrs, parent) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (parent) parent.appendChild(node);
    return node;
  }
  const svg = svgNode('svg', { class: 'city-lights', viewBox: '0 0 1280 ' + height,
    'data-view': view, focusable: 'false' });
  if (image) svg.style.clipPath = image.style.clipPath;
  svg.style.setProperty('--image-ridge', image?.style.getPropertyValue('--image-ridge') || '28%');
  if (!image) svgNode('path', { d: layout.roofs, fill: '#172e37', opacity: .8 }, svg);
  const streets = svgNode('g', { class: 'city-streets' }, svg);
  const glowId = 'city-lamp-' + view;
  const glow = svgNode('radialGradient', { id: glowId }, svgNode('defs', {}, svg));
  for (const [offset, opacity] of [[0, .94], [.28, .5], [.65, .14], [1, 0]]) {
    svgNode('stop', { offset, 'stop-color': '#ffae55', 'stop-opacity': opacity }, glow);
  }
  const pools = svgNode('g', { fill: 'url(#' + glowId + ')' }, streets);
  for (const [cx, cy, rx, ry] of layout.pools) {
    svgNode('ellipse', { cx, cy, rx, ry, opacity: .58 }, pools);
  }
  if (layout.trim) svgNode('path', { d: layout.trim, fill: '#ffda91', opacity: .91 }, streets);
  let seed = 93;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pane = (x, y, w, h) => 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'h' + w + 'v' + h + 'h-' + w + 'z';
  let cores = '';
  for (const [cx, cy] of layout.lamps) {
    const r = 9 + next() * 10;
    svgNode('ellipse', { cx, cy, rx: r, ry: r * .8 }, pools);
    cores += pane(cx - 2, cy - 1, 4, 2.8);
  }
  svgNode('path', { d: cores, fill: '#fff3bb' }, streets);
  const colors = ['#ffc164', '#fff1be', '#ffa252', '#d2e8ff'];
  const circuits = Array.from({ length: 4 }, () => colors.map(() => ''));
  for (const [x, y, columns, floors, dx, dy, w, h, slope = 0] of layout.rows) {
    for (let row = 0; row < floors; row++) {
      let circuit, color;
      for (let col = 0; col < columns; col++) {
        // Adjacent panes often share a room, with fewer cool office lights.
        if (!col || next() > .36) {
          circuit = Math.floor(next() * 6);
          color = next() < .13 ? 3 : Math.floor(next() * 3);
        }
        if (circuit >= circuits.length) continue;
        circuits[circuit][color] += pane(x + col * dx, y + row * dy + col * slope, w, h);
      }
    }
  }
  const interiors = svgNode('g', { class: 'city-interiors' }, svg);
  for (const [index, paths] of circuits.entries()) {
    const rooms = svgNode('g', { class: 'city-windows' }, interiors);
    if (index) rooms.style.opacity = 'clamp(0, (var(--weather-city-activity, 0) - ' + (index - 1) * .32 + ') * 3, 1)';
    paths.forEach((d, i) => {
      if (d) svgNode('path', { d, fill: colors[i], opacity: [.94, 1, .77, .72][i] }, rooms);
    });
  }
  return svg;
}

// CSS pixels measured from the bottom of the current readings. Local
// silhouettes use the same 1280px coordinate system as the facade lights.
export function panoramaFrame(width, view) {
  const scale = width / 1280;
  const ridge = view?.silhouette
    ? Math.ceil(view.silhouette * scale) + 10
    : Math.round(Math.max(54, Math.min(84, width * .18)));
  const foreground = view?.key === 'dresden' ? 44 : 128;
  return { ridge, height: ridge + Math.ceil(foreground * scale) };
}

const styles = `
.weather-header-dropdown:has(> .weather-horizon) {
  --view-gap: clamp(67px, 10dvh, 94px);
  --weather-ridge: calc(var(--weather-hero-edge, 138px) + var(--weather-landmark-height, var(--view-gap)));
}
/* Reserve the silhouette and foreground independently of the collapsible hours. */
.weather-header-dropdown:has(> .weather-horizon:is([data-state="local"], [data-state="photo"])) {
  --weather-view-space: var(--weather-panorama-height);
}
/* Keep the disc, light and foreground together as the panel scrolls. */
.weather-header-dropdown:has(> .weather-horizon) > .weather-sky-backdrop {
  translate: none;
}
.weather-header-dropdown:has(> .weather-horizon) > .weather-header-dropdown__hero {
  margin-bottom: var(--weather-view-space, var(--view-gap)) !important;
}
/* Buildings occlude the Sun first. Stop the remaining rays at the horizon
   even for untraced photographic views and the fallback terrain. */
.weather-header-dropdown:has(> .weather-horizon) .weather-orb-stack--dropdown {
  clip-path: inset(-100% -100% calc(-1 * var(--weather-landmark-height)) -100%);
}
/* With little vertical space, scroll the whole scene instead of leaving
   a narrow, independently scrolling strip below the skyline. */
@media (max-height: 720px) {
  .weather-header-dropdown:has(> .weather-horizon[data-state="photo"]) > .weather-header-dropdown__body {
    flex: none !important;
    max-height: none !important;
    overflow: visible !important;
  }
}
/* Without a photo the hourly strip stays next to the readings. */
.weather-header-dropdown:has(> .weather-header-dropdown__body > :is(.weather-hour-ruler, .weather-hour-unavailable)) > .weather-header-dropdown__hero {
  margin-bottom: var(--weather-view-space, 0px) !important;
}
.weather-header-dropdown > .weather-header-dropdown__hero ~ .weather-header-dropdown__body:has(> :is(.weather-hour-ruler, .weather-hour-unavailable)) {
  padding-block-start: 8px !important;
}
.weather-header-dropdown__body > .weather-hour-unavailable {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  min-height: 34px;
  flex: none;
  margin: 0 4px;
}
.weather-header-dropdown__body > :is(.weather-hour-ruler, .weather-hour-unavailable) {
  margin-block-end: -4px;
}
.weather-horizon {
  --ridge-y: var(--weather-ridge);
  --light: var(--weather-sky-daylight, 0);
  position: absolute;
  inset: 0;
  overflow: hidden;
  z-index: 14;
  pointer-events: none;
  user-select: none;
  contain: paint;
  -webkit-mask-image: linear-gradient(transparent calc(var(--weather-hero-edge) - 25px), black calc(var(--weather-hero-edge) + 10px));
  mask-image: linear-gradient(transparent calc(var(--weather-hero-edge) - 25px), black calc(var(--weather-hero-edge) + 10px));
  background:
    radial-gradient(ellipse 88% 90px at 56% var(--ridge-y), rgb(255 221 169 / calc(.08 + .25 * var(--light))), transparent),
    linear-gradient(to bottom, transparent calc(var(--weather-hero-edge) - 25px),
      rgb(173 210 234 / calc(.08 + .28 * var(--light))) calc(var(--ridge-y) - 45px),
      rgb(200 218 224 / calc(.1 + .4 * var(--light))) var(--ridge-y),
      rgb(16 37 47 / .58) calc(var(--ridge-y) + 105px), rgb(5 24 31 / .85));
}
.weather-horizon::before, .weather-horizon::after {
  content: '';
  position: absolute;
  inset: calc(var(--ridge-y) - 31px) 0 0;
  pointer-events: none;
}
.weather-horizon::before {
  background: linear-gradient(175deg, #446473, #172f39 34%, #06141c);
  opacity: calc(.62 + .18 * var(--light));
  clip-path: polygon(0 3px, 8% 7px, 18% 18px, 24% 14px, 34% 24px, 42% 25px,
    60% 19px, 66% 13px, 71% 15px, 81% 8px, 89% 12px, 100% 1px, 100% 100%, 0 100%);
}
.weather-horizon[data-state="photo"] {
  /* Scroll the skyline with its slot, including in short landscape windows. */
  min-height: calc(var(--weather-hero-edge) + var(--weather-panorama-height) + 48px);
}
.weather-horizon[data-state="photo"]::before {
  inset: calc(var(--ridge-y) - 125px) 0 0;
  clip-path: none;
  background:
    radial-gradient(ellipse 32% 75px at 20% 118px, #ffae643d, transparent),
    radial-gradient(ellipse 49% 84px at 78% 122px, #ff996432, transparent),
    radial-gradient(ellipse 76% 108px at 50% 129px, #f588432a, transparent);
  opacity: var(--weather-city-light, 0);
  transition: opacity .65s ease;
}
.weather-horizon img, .weather-horizon .city-lights {
  display: block !important;
  position: absolute !important;
  top: var(--ridge-y) !important;
  left: 0 !important;
  width: 100% !important;
  height: auto !important;
  max-height: none !important;
  transform: translateY(calc(-1 * var(--image-ridge))) !important;
  --city-fade: linear-gradient(black var(--image-ridge), transparent calc(var(--image-ridge) + var(--weather-panorama-height) - var(--weather-landmark-height) + 54px));
  -webkit-mask-image: var(--city-fade);
  mask-image: var(--city-fade);
}
.weather-horizon img {
  filter: saturate(calc(.52 + var(--light) * .46)) brightness(calc(.42 + var(--light) * .58));
}
.weather-horizon .city-streets { opacity: var(--weather-city-light, 0); }
.weather-horizon .city-interiors { opacity: var(--weather-city-windows, 0); }
.weather-horizon :is(.city-streets, .city-interiors) { transition: opacity .65s ease; }
.weather-horizon .city-windows { transition: opacity .8s ease; }
.weather-horizon [data-view="commons"] {
  -webkit-mask-image: linear-gradient(transparent 20%, black 45%, black 58%, transparent 99%);
  mask-image: linear-gradient(transparent 20%, black 45%, black 58%, transparent 99%);
}
.weather-horizon [data-view="dresden"] {
  -webkit-mask-image: linear-gradient(black 72%, transparent 100%);
  mask-image: linear-gradient(black 72%, transparent 100%);
}
.weather-horizon::after {
  background: linear-gradient(transparent, rgb(5 23 35 / .10) 52px, rgb(7 25 36 / .6) 185px,
    rgb(9 26 35 / .18));
}
`;

// A small illustrated settlement for unavailable photography. Its openings
// belong to these roofs, never to an unrelated place or to a real photo.
const settlement = {
  roofs: 'M0 94H124V76L147 61L170 76V94H190V65H252V94H309V77L332 60L355 77V94H398V69H467V94H752V77L777 61L802 77V94H840V65H916V94H943V79L966 65L989 79V94H1074V72H1150V94H1280V190H0Z',
  rows: [[132, 79, 3, 1, 11, 0, 5, 6], [198, 71, 5, 2, 10, 11, 5, 6], [316, 79, 3, 1, 12, 0, 6, 6],
    [405, 74, 6, 2, 10, 10, 5, 5], [760, 79, 4, 1, 10, 0, 5, 6], [848, 70, 6, 2, 11, 11, 6, 6],
    [952, 81, 3, 1, 12, 0, 5, 5], [1081, 77, 6, 1, 11, 0, 5, 7]],
  pools: [], lamps: [[89, 97], [177, 95], [284, 100], [385, 95], [490, 97], [721, 99], [828, 96], [932, 95], [1030, 98], [1171, 96]],
};

const active = new WeakMap();
const language = {
  de: 'Ortsansicht · Ausschnitt, Farbton und simulierte Beleuchtung', en: 'Local view · crop, tint and simulated lighting',
  ru: 'Вид места · кадрирование, тонировка и имитация света', uk: 'Краєвид · кадрування, тонування й імітація світла',
};

async function loadView(layer, location, signal) {
  let view = localView(location);
  const image = new Image();
  image.alt = '';
  image.decoding = 'async';
  image.draggable = false;
  let objectUrl;
  try {
    if (view) {
      image.src = '/assets/images/weather/views/' + view.key + '-v1.jpg';
    } else {
      const params = new URLSearchParams({
        lookup: 'landscape', forecast_contract: 'four-day-v3',
        latitude: location.lat.toFixed(2), longitude: location.lon.toFixed(2),
      });
      if (typeof location.name === 'string' && /\p{L}/u.test(location.name)) params.set('name', location.name);
      const response = await fetch('/api/weather?' + params, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('multipart/form-data')) return;
      const data = await response.formData();
      view = JSON.parse(data.get('credit'));
      const blob = data.get('image');
      if (!view?.credit || !view.title || !/^https:\/\/creativecommons\.org\/(licenses|publicdomain)\//.test(view.link) ||
        blob?.type !== 'image/jpeg' || signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      image.src = objectUrl;
    }
    await image.decode();
    if (signal.aborted || !layer.isConnected) return;
    if (view.outline) {
      const polygon = view.outline.split(' ').map(pair => {
        const [x, y] = pair.split(',').map(Number);
        return (100 * x / image.naturalWidth) + '% ' + (100 * y / image.naturalHeight) + '%';
      });
      image.style.clipPath = 'polygon(' + polygon.join(',') + ',100% 100%,0 100%)';
    }
    image.dataset.view = view.key || 'commons';
    image.style.setProperty('--image-ridge', (view.ridge ?? 47) + '%');
    layer.append(image);
    const layout = view.outline ? facades[view.key] : detectWindows(image);
    if (layout) layer.append(cityLights(image, layout));
    return view;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function resetLandscape(host) {
  const current = active.get(host);
  if (!current) return;
  current.controller.abort();
  current.observer.disconnect();
  current.panel.style.removeProperty('--weather-hero-edge');
  current.panel.style.removeProperty('--weather-landmark-height');
  current.panel.style.removeProperty('--weather-panorama-height');
  current.layer.remove();
  active.delete(host);
}

export function syncLandscape(host, panel, location, lang, refresh) {
  const hero = panel?.querySelector('.weather-header-dropdown__hero');
  if (!hero || !Number.isFinite(location?.lat) || !Number.isFinite(location.lon)) {
    resetLandscape(host);
    return [];
  }
  const key = [location.lat.toFixed(2), location.lon.toFixed(2), location.name, location.region].join(':');
  let current = active.get(host);
  if (current?.key !== key || current.hero !== hero || !current.layer.isConnected) {
    resetLandscape(host);
    const layer = document.createElement('div');
    layer.className = 'weather-horizon';
    layer.setAttribute('aria-hidden', 'true');
    const sheet = document.createElement('style');
    sheet.textContent = styles;
    layer.append(sheet);
    panel.append(layer);
    const local = localView(location);
    if (local) layer.dataset.state = 'local';
    const position = () => {
      const { ridge, height } = panoramaFrame(panel.clientWidth, local);
      const edge = hero.offsetTop + hero.offsetHeight;
      for (const [name, value] of [['--weather-landmark-height', ridge], ['--weather-panorama-height', height], ['--weather-hero-edge', edge]]) {
        if (panel.style.getPropertyValue(name) !== value + 'px') panel.style.setProperty(name, value + 'px');
      }
    };
    const observer = new ResizeObserver(position);
    observer.observe(hero);
    observer.observe(panel);
    position();
    const controller = new window.AbortController();
    current = { hero, panel, key, controller, observer, layer };
    active.set(host, current);
    loadView(layer, location, controller.signal).catch(() => null).then(view => {
      if (controller.signal.aborted || !layer.isConnected) return;
      layer.dataset.state = view ? 'photo' : 'terrain';
      if (!view) layer.append(cityLights(null, settlement));
      current.view = view;
      if (view) refresh();
    });
  }
  const view = current.view;
  if (!view) return [];
  const author = view.license === 'CC0' ? view.credit : '© ' + view.credit;
  const source = 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(view.title.replaceAll(' ', '_'));
  return [
    [(language[lang] || language.en) + ' · ' + view.title + ' · ' + author + ' · ' + view.license, source],
    [view.license, view.link],
  ];
}
