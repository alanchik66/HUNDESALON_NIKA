// Screen-space optics for water held on a vertical pane. A frame depends only on its time and seed.
const TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const surfaces = {
  compact: { areaPerDrop: 1570, min: 7, max: 20, size: .76, trail: 11 },
  header: { areaPerDrop: 1780, min: 15, max: 52, size: 1.09, trail: 20 },
  menu: { areaPerDrop: 2320, min: 18, max: 62, size: 1.23, trail: 27 },
  default: { areaPerDrop: 1760, min: 12, max: 48, size: .96, trail: 17 },
};
const unit = key => {
  let bits = Math.imul(key ^ 0x4e494b41, 0x45d9f3b);
  bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
};

function ellipse(context, x, y, rx, ry, angle, paint) {
  context.fillStyle = paint;
  context.beginPath();
  context.ellipse(x, y, rx, ry, angle, 0, TAU);
  context.fill();
}

function paintImpact(context, x, y, radius, angle, progress, opacity) {
  const displacement = radius * (.86 + 1.4 * Math.sqrt(progress));
  const light = (1 - progress) ** 2 * opacity;
  // Only short fragments of the spreading rim catch light.
  context.strokeStyle = `rgba(198,223,227,${light * .36})`;
  context.lineWidth = Math.max(.22, radius * .15 * (1 - progress * .72));
  context.beginPath();
  context.ellipse(x, y, displacement, displacement * .66, angle, .20, 1.8);
  context.stroke();
  for (let index = 0; index < 3; index++) {
    const direction = angle * 9 + index * 2.4;
    const bead = radius * (.105 + index * .035) * (1 - progress * .42);
    ellipse(context, x + Math.cos(direction) * displacement, y + Math.sin(direction) * displacement * .72,
      bead, bead * .81, direction, `rgba(201,222,230,${light * .35})`);
  }
}

function paintRivulet(context, x, y, radius, length, angle, opacity) {
  const top = y - length, start = x - angle * length * .21;
  const breadth = Math.max(.16, radius * .26), end = y - radius * .27;
  const trace = context.createLinearGradient(start, top, x, end);
  trace.addColorStop(0, 'rgba(126,159,167,0)');
  trace.addColorStop(.31, `rgba(105,134,141,${opacity * .07})`);
  trace.addColorStop(.75, `rgba(169,196,195,${opacity * .22})`);
  trace.addColorStop(1, `rgba(213,225,222,${opacity * .095})`);
  context.fillStyle = trace;
  context.beginPath();
  context.moveTo(start, top);
  context.quadraticCurveTo(x + angle * radius, y - length * .62, x + breadth, end);
  context.lineTo(x - breadth, end);
  context.quadraticCurveTo(x - angle * radius * .4, y - length * .55, start, top);
  context.fill();
}

function paintBead(context, x, y, rx, ry, bend, sparkle, opacity) {
  const rim = context.createLinearGradient(x - rx * (.24 + bend * .26), y - ry, x + rx * (.36 - bend * .17), y + ry);
  rim.addColorStop(0, `rgba(10,20,23,${opacity * .57})`);
  rim.addColorStop(.21, `rgba(31,53,54,${opacity * .19})`);
  rim.addColorStop(.40, 'rgba(103,140,132,0)');
  rim.addColorStop(.58, 'rgba(151,184,177,0)');
  rim.addColorStop(.75, `rgba(136,169,163,${opacity * .17})`);
  rim.addColorStop(.91, `rgba(213,232,225,${opacity * (.43 + sparkle * .24)})`);
  rim.addColorStop(1, `rgba(154,187,183,${opacity * .14})`);
  context.fillStyle = rim;
  if (rx < .94) {
    ellipse(context, x, y, rx, ry, bend, rim);
    return;
  }
  context.beginPath();
  context.moveTo(x + rx * bend * .42, y - ry);
  context.bezierCurveTo(x + rx * .64, y - ry * .98, x + rx * 1.07, y - ry * (.48 - bend * .33), x + rx, y + ry * bend * .36);
  context.bezierCurveTo(x + rx * .92, y + ry * .68, x + rx * .38, y + ry * .98, x - rx * bend * .43, y + ry);
  context.bezierCurveTo(x - rx * .63, y + ry * .99, x - rx * .99, y + ry * (.54 + bend * .3), x - rx, y - ry * bend * .31);
  context.bezierCurveTo(x - rx * 1.05, y - ry * .54, x - rx * .55, y - ry * .93, x + rx * bend * .42, y - ry);
  context.closePath();
  context.fill();
  if (rx > 1.32) {
    ellipse(context, x + rx * (.24 + bend * .29), y + ry * .72, rx * (.21 + sparkle * .16), ry * .104, -.22 - bend * .6,
      `rgba(218,237,230,${opacity * (.19 + sparkle * .23)})`);
  }
  if (rx > 2.15) {
    ellipse(context, x - rx * .46, y - ry * (.52 + sparkle * .12), rx * .16, ry * .086, -.53 + bend * .5,
      `rgba(207,227,226,${opacity * .24})`);
  }
}

/** Optical foreground for wet glass. The existing scene stays visible through the beads. */
export function paintRainGlass(context, width, height, elapsed,
  { strength = .4, seed = 0, compact = false, surface, opacity = 1 } = {}) {
  if (!(width > 0 && height > 0 && Number.isFinite(elapsed) && elapsed >= 0 && strength > 0 && opacity > 0)) return;
  const amount = clamp(strength, 0, 1);
  const profile = compact ? surfaces.compact : surface === 'header' ? surfaces.header : surface === 'menu' ? surfaces.menu : surfaces.default;
  const contrast = clamp(opacity, 0, 1);
  const count = clamp(Math.round(width * height / profile.areaPerDrop * (.58 + amount)), profile.min, profile.max);
  for (let index = 0; index < count; index++) {
    const key = seed + Math.imul(index + 1, 0x9e3779b9);
    const lifetime = 3.5 + unit(key) * 6.1;
    const clock = elapsed + unit(key + 1) * lifetime;
    const cycle = Math.floor(clock / lifetime);
    const age = clock - cycle * lifetime;
    const dropKey = key + Math.imul(cycle, 0x85ebca6b);
    const radius = (.55 + unit(dropKey + 2) ** 2.8 * 3.38) * profile.size;
    const startX = (.017 + unit(dropKey + 3) * .966) * width;
    const startY = (.028 + unit(dropKey + 4) * .944) * height;
    const angle = (unit(dropKey + 5) - .5) * .54;
    const stick = unit(dropKey + 6), sparkle = unit(dropKey + 9);
    const contact = .13 + unit(dropKey + 7) * .08;
    const impact = age / contact;
    const spread = impact < 1 ? 1 + .26 * Math.sin(Math.PI * impact) * (1 - impact * .48) : 1;
    const fade = Math.min(1, age / .056, (lifetime - age) / .62);
    const release = radius > 1.26 && stick > .39 ? Math.max(0, age - lifetime * (.35 + stick * .35)) : 0;
    // The pinned edge yields, catches briefly, then drains at increasing speed.
    const slide = release - clamp(release - .14, 0, .08 + unit(dropKey + 8) * .20);
    const run = (15 + radius * 9) * (slide + .29 * Math.expm1(-slide / .29));
    const bend = (unit(dropKey + 8) - .5) * 1.16;
    const x = startX + angle * run * .21 + Math.sin(run * .10) * bend * radius * .39;
    const y = startY + run;
    if (y - radius > height + 1) continue;
    const beadOpacity = fade * (.56 + amount * .44) * contrast * (compact ? .79 : 1);
    const stretch = Math.min(.38, slide * .24);
    const rx = radius * spread * (1 - stretch * .35);
    const ry = radius * ((.88 + sparkle * .19) / spread + stretch);
    if (run > 1.1) paintRivulet(context, x, y, rx, Math.min(run, ry * 6.2, profile.trail), angle, beadOpacity);
    paintBead(context, x, y, rx, ry, bend, sparkle, beadOpacity);
    if (impact < 1 && radius > 1.57) paintImpact(context, x, y, radius, angle, impact, beadOpacity);
  }
}
