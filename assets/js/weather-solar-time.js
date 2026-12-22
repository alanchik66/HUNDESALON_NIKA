/** Shared solar clock. NOAA fractional-year approximation is a local fallback,
 * not a replacement for validated provider events or a precision ephemeris.
 * https://gml.noaa.gov/grad/solcalc/solareqns.PDF
 */
const CLOCK_TAU = Math.PI * 2;
const CLOCK_DAY_MS = 86400000;
export const CLOCK_HORIZON_DEG = -0.833;
export const SOLAR_RADIUS_DEG = 16 / 60;
const CLOCK_CIVIL_DEG = -6;

export function solarPosition(timeMs, latitude, longitude) {
  const unavailable = { elevationDeg: NaN, azimuthDeg: NaN, hourAngleDeg: NaN };
  if (!Number.isFinite(timeMs) || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return unavailable;
  const date = new Date(timeMs);
  const year = date.getUTCFullYear();
  if (!Number.isFinite(year)) return unavailable;
  const start = Date.UTC(year, 0, 1);
  const yearDays = (Date.UTC(year + 1, 0, 1) - start) / CLOCK_DAY_MS;
  const dayOfYear = Math.floor((timeMs - start) / CLOCK_DAY_MS) + 1;
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes()
    + date.getUTCSeconds() / 60 + date.getUTCMilliseconds() / 60000;
  const gamma = CLOCK_TAU / yearDays * (dayOfYear - 1 + (minutes / 60 - 12) / 24);
  const equationMinutes = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const declination = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const solarMinutes = ((minutes + equationMinutes + 4 * longitude) % 1440 + 1440) % 1440;
  const hourAngleDeg = solarMinutes / 4 - 180;
  const hourAngle = hourAngleDeg * Math.PI / 180;
  const latitudeRad = latitude * Math.PI / 180;
  const sineElevation = Math.sin(latitudeRad) * Math.sin(declination)
    + Math.cos(latitudeRad) * Math.cos(declination) * Math.cos(hourAngle);
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.sin(declination) * Math.cos(latitudeRad)
    - Math.cos(declination) * Math.cos(hourAngle) * Math.sin(latitudeRad);
  const azimuthDeg = (Math.atan2(east, north) * 180 / Math.PI + 360) % 360;
  return { elevationDeg: Math.asin(Math.max(-1, Math.min(1, sineElevation))) * 180 / Math.PI, azimuthDeg, hourAngleDeg };
}

// Low-precision lunar orbit plus its principal perturbations, Paul Schlyter:
// https://www.stjarnhimlen.se/comp/ppcomp.html (sections4,6,9,12–13).
// Airless topocentric centre at sea level; not a precision eclipse ephemeris.
export function moonPosition(timeMs, latitude, longitude) {
  const unavailable = { elevationDeg: NaN, azimuthDeg: NaN, hourAngleDeg: NaN, distanceKm: NaN };
  if (!Number.isFinite(timeMs) || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || !Number.isFinite(new Date(timeMs).getTime())) return unavailable;
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const days = timeMs / CLOCK_DAY_MS + 2440587.5 - 2451543.5;
  const angle = value => ((value % 360 + 360) % 360) * rad;
  const node = angle(125.1228 - .0529538083 * days);
  const inclination = 5.1454 * rad;
  const periapsis = angle(318.0634 + .1643573223 * days);
  const anomaly = angle(115.3654 + 13.0649929509 * days);
  const sunAnomaly = angle(356.0470 + .9856002585 * days);
  const sunLongitude = sunAnomaly + angle(282.9404 + .0000470935 * days);
  const lunarLongitude = anomaly + periapsis + node;
  const elongation = lunarLongitude - sunLongitude, argumentLatitude = lunarLongitude - node;
  const eccentricity = .0549;
  let eccentricAnomaly = anomaly + eccentricity * Math.sin(anomaly) * (1 + eccentricity * Math.cos(anomaly));
  for (let iteration = 0; iteration < 4; iteration++) {
    eccentricAnomaly -= (eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - anomaly)
      / (1 - eccentricity * Math.cos(eccentricAnomaly));
  }
  const orbitalX = 60.2666 * (Math.cos(eccentricAnomaly) - eccentricity);
  const orbitalY = 60.2666 * Math.sqrt(1 - eccentricity ** 2) * Math.sin(eccentricAnomaly);
  const trueLongitude = Math.atan2(orbitalY, orbitalX) + periapsis;
  const cosLongitude = Math.cos(trueLongitude), sinLongitude = Math.sin(trueLongitude);
  const x = Math.cos(node) * cosLongitude - Math.sin(node) * sinLongitude * Math.cos(inclination);
  const y = Math.sin(node) * cosLongitude + Math.cos(node) * sinLongitude * Math.cos(inclination);
  const z = sinLongitude * Math.sin(inclination);
  const eclipticLongitude = Math.atan2(y, x) + rad * (
    -1.274 * Math.sin(anomaly - 2 * elongation) + .658 * Math.sin(2 * elongation) - .186 * Math.sin(sunAnomaly)
    - .059 * Math.sin(2 * anomaly - 2 * elongation) - .057 * Math.sin(anomaly - 2 * elongation + sunAnomaly)
    + .053 * Math.sin(anomaly + 2 * elongation) + .046 * Math.sin(2 * elongation - sunAnomaly)
    + .041 * Math.sin(anomaly - sunAnomaly) - .035 * Math.sin(elongation) - .031 * Math.sin(anomaly + sunAnomaly)
    - .015 * Math.sin(2 * argumentLatitude - 2 * elongation) + .011 * Math.sin(anomaly - 4 * elongation));
  const eclipticLatitude = Math.atan2(z, Math.hypot(x, y)) + rad * (
    -.173 * Math.sin(argumentLatitude - 2 * elongation) - .055 * Math.sin(anomaly - argumentLatitude - 2 * elongation)
    - .046 * Math.sin(anomaly + argumentLatitude - 2 * elongation) + .033 * Math.sin(argumentLatitude + 2 * elongation)
    + .017 * Math.sin(2 * anomaly + argumentLatitude));
  const distance = Math.hypot(orbitalX, orbitalY) - .58 * Math.cos(anomaly - 2 * elongation) - .46 * Math.cos(2 * elongation);
  const obliquity = (23.4393 - .0000003563 * days) * rad;
  const eclipticX = distance * Math.cos(eclipticLongitude) * Math.cos(eclipticLatitude);
  const eclipticY = distance * Math.sin(eclipticLongitude) * Math.cos(eclipticLatitude);
  const eclipticZ = distance * Math.sin(eclipticLatitude);
  // Mean sidereal angle, equatorial coordinates of date. UTC is sufficient for
  // this illustrative orbit; TT/UT and nutation remain approximation errors.
  const jd2000 = timeMs / CLOCK_DAY_MS + 2440587.5 - 2451545;
  const centuries = jd2000 / 36525;
  const sidereal = angle(280.46061837 + 360.98564736629 * jd2000
    + .000387933 * centuries ** 2 - centuries ** 3 / 38710000 + longitude);
  const latitudeRad = latitude * rad, cosLatitude = Math.cos(latitudeRad), sinLatitude = Math.sin(latitudeRad);
  const flattening = 1 / 298.257223563, eccentricitySquared = flattening * (2 - flattening);
  const observerRadius = 1 / Math.sqrt(1 - eccentricitySquared * sinLatitude ** 2);
  // Subtract the geodetic WGS84 observer vector before the horizontal transform:
  // lunar parallax can exceed1°, so a geocentric/night-progress icon is unsuitable.
  const topX = eclipticX - observerRadius * cosLatitude * Math.cos(sidereal);
  const topY = eclipticY * Math.cos(obliquity) - eclipticZ * Math.sin(obliquity)
    - observerRadius * cosLatitude * Math.sin(sidereal);
  const topZ = eclipticY * Math.sin(obliquity) + eclipticZ * Math.cos(obliquity)
    - observerRadius * (1 - eccentricitySquared) * sinLatitude;
  const east = -Math.sin(sidereal) * topX + Math.cos(sidereal) * topY;
  const north = -sinLatitude * (Math.cos(sidereal) * topX + Math.sin(sidereal) * topY) + cosLatitude * topZ;
  const up = cosLatitude * (Math.cos(sidereal) * topX + Math.sin(sidereal) * topY) + sinLatitude * topZ;
  return {
    elevationDeg: Math.atan2(up, Math.hypot(east, north)) * deg,
    azimuthDeg: (Math.atan2(east, north) * deg + 360) % 360,
    hourAngleDeg: ((sidereal - Math.atan2(topY, topX)) * deg % 360 + 540) % 360 - 180,
    distanceKm: Math.hypot(topX, topY, topZ) * 6378.137,
  };
}

// Stereographic overhead chart: north up, east left, zenith at the centre.
// Below-horizon coordinates stay physical; only their chart marker is at the rim.
export function projectSkyPosition(position) {
  if (!Number.isFinite(position?.elevationDeg) || !Number.isFinite(position?.azimuthDeg)) {
    return { valid: false, x: .5, y: 1, east: 0, north: 0, up: -1, horizonOpacity: 0, visible: false };
  }
  const elevation = position.elevationDeg * Math.PI / 180, azimuth = position.azimuthDeg * Math.PI / 180;
  const east = Math.cos(elevation) * Math.sin(azimuth), north = Math.cos(elevation) * Math.cos(azimuth), up = Math.sin(elevation);
  const horizonOpacity = solarSmooth(-1, .5, position.elevationDeg);
  const radius = Math.tan((Math.PI / 2 - Math.max(0, elevation)) / 2);
  return { valid: true, skyProjection: 'stereographic', elevationDeg: position.elevationDeg, azimuthDeg: position.azimuthDeg,
    x: solarUnit(.5 - .5 * radius * Math.sin(azimuth)), y: solarUnit(.5 - .5 * radius * Math.cos(azimuth)), east, north, up,
    belowHorizon: position.elevationDeg < 0, horizonOpacity, visible: horizonOpacity > .001 };
}

function solarDateFormatter(dateString, timeZone) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) return null;
  const stamp = Date.parse(`${dateString}T00:00:00Z`);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== dateString) return null;
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    return timeMs => {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(timeMs)).map(part => [part.type, part.value]));
      return `${parts.year}-${parts.month}-${parts.day}`;
    };
  } catch {
    return null;
  }
}

function solarIsoTime(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/);
  if (!match) return null;
  const date = match[1].slice(0, 10);
  const dateMs = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(dateMs) || new Date(dateMs).toISOString().slice(0, 10) !== date
    || Number(match[1].slice(11, 13)) >= 24) return null;
  const fraction = match[2] ? `.${match[2].padEnd(3, '0').slice(0, 3)}` : '';
  const stamp = Date.parse(`${match[1]}${fraction}${match[3]}`);
  return Number.isFinite(stamp) ? stamp : null;
}

export function normalizeSolarDay(payload, dateString, timeZone = 'UTC') {
  const localDate = solarDateFormatter(dateString, timeZone);
  if (!localDate || payload?.status !== 'OK') return null;
  const results = payload.results;
  const sunrise = solarIsoTime(results?.sunrise);
  const sunset = solarIsoTime(results?.sunset);
  const noon = solarIsoTime(results?.solar_noon);
  if (![sunrise, sunset].every(Number.isFinite) || sunrise >= sunset
    || [sunrise, sunset].some(time => localDate(time) !== dateString)) return null;
  const solarNoon = Number.isFinite(noon) && sunrise < noon && noon < sunset && localDate(noon) === dateString ? noon : null;
  const civilBegin = solarIsoTime(results.civil_twilight_begin);
  const civilEnd = solarIsoTime(results.civil_twilight_end);
  return {
    date: dateString, sunrise, sunset, solarNoon,
    civilTwilightBegin: Number.isFinite(civilBegin) && civilBegin < sunrise && localDate(civilBegin) === dateString ? civilBegin : null,
    civilTwilightEnd: Number.isFinite(civilEnd) && civilEnd > sunset && localDate(civilEnd) === dateString ? civilEnd : null,
    source: 'api',
  };
}

function solarCrossing(left, right, target, valueAt) {
  let leftValue = valueAt(left) - target;
  if (leftValue === 0) return left;
  for (let iteration = 0; iteration < 24 && right - left > 100; iteration += 1) {
    const middle = (left + right) / 2;
    const value = valueAt(middle) - target;
    if ((value >= 0) === (leftValue >= 0)) {
      left = middle;
      leftValue = value;
    } else right = middle;
  }
  return Math.round(right);
}

// Refine a bracketed local height extremum, including a grazing polar horizon.
// The normal crossing scan and its existing time precision remain unchanged.
function solarExtremum(left, right, direction, elevation) {
  for (let iteration = 0; iteration < 32 && right - left > 25; iteration++) {
    const third = (right - left) / 3, first = left + third, second = right - third;
    if (direction * elevation(first) < direction * elevation(second)) left = first;
    else right = second;
  }
  return (left + right) / 2;
}

export function calculateSolarDay(dateString, timeZone = 'UTC', latitude, longitude) {
  const localDate = solarDateFormatter(dateString, timeZone);
  const dayStart = Date.parse(`${dateString}T00:00:00Z`);
  if (!localDate || !Number.isFinite(solarPosition(dayStart, latitude, longitude).elevationDeg)) return null;
  const result = { date: dateString, sunrise: null, sunset: null, solarNoon: null,
    civilTwilightBegin: null, civilTwilightEnd: null, source: 'calculated' };
  const position = time => solarPosition(time, latitude, longitude);
  const elevation = time => position(time).elevationDeg;
  const hourAngle = time => position(time).hourAngleDeg;
  const step = 5 * 60000;
  const crossings = [[CLOCK_HORIZON_DEG, 'sunrise', 'sunset'], [CLOCK_CIVIL_DEG, 'civilTwilightBegin', 'civilTwilightEnd']];
  let left = dayStart - 18 * 3600000;
  let before = position(left - step), prior = position(left);
  for (let right = left + step; right <= dayStart + 42 * 3600000; right += step) {
    const next = position(right);
    for (const [target, risingKey, fallingKey] of crossings) {
      const rising = prior.elevationDeg <= target && next.elevationDeg > target;
      const falling = prior.elevationDeg >= target && next.elevationDeg < target;
      if (rising || falling) {
        const event = solarCrossing(left, right, target, elevation);
        if (localDate(event) === dateString) result[rising ? risingKey : fallingKey] = event;
      }
    }
    // A short polar day or twilight can cross a threshold twice between scan
    // samples. Inspect its extremum rather than inventing missing rise/set times.
    const maximum = prior.elevationDeg >= before.elevationDeg && prior.elevationDeg >= next.elevationDeg;
    const minimum = prior.elevationDeg <= before.elevationDeg && prior.elevationDeg <= next.elevationDeg;
    const direction = maximum === minimum ? 0 : maximum ? 1 : -1;
    const missed = direction ? crossings.filter(([target]) => [before, prior, next]
      .every(sample => direction * (sample.elevationDeg - target) <= 0)) : [];
    if (missed.length) {
      const extremum = solarExtremum(left - step, right, direction, elevation);
      const height = elevation(extremum);
      for (const [target, risingKey, fallingKey] of missed) {
        if (direction * (height - target) <= 0) continue;
        for (const [start, end, key] of [
          [left - step, extremum, direction > 0 ? risingKey : fallingKey],
          [extremum, right, direction > 0 ? fallingKey : risingKey],
        ]) {
          const event = solarCrossing(start, end, target, elevation);
          if (localDate(event) === dateString) result[key] = event;
        }
      }
    }
    if (prior.hourAngleDeg <= 0 && next.hourAngleDeg > 0 && next.hourAngleDeg - prior.hourAngleDeg < 180) {
      const event = solarCrossing(left, right, 0, hourAngle);
      if (localDate(event) === dateString) result.solarNoon = event;
    }
    before = prior;
    left = right;
    prior = next;
  }
  return result;
}

export function solarNightWindow(astroData, nowMs) {
  if (!astroData?.today?.sunrise || !astroData?.today?.sunset) return null;
  const beforeSunrise = nowMs < astroData.today.sunrise;
  const nightStart = beforeSunrise ? astroData.yesterday?.sunset : astroData.today.sunset;
  const nightEnd = beforeSunrise ? astroData.today.sunrise : astroData.tomorrow?.sunrise;
  if (!Number.isFinite(nightStart) || !Number.isFinite(nightEnd) || nightEnd <= nightStart) return null;
  const nightDuration = nightEnd - nightStart;
  return { nightStart, nightEnd, nightDuration, nightProgress: solarUnit((nowMs - nightStart) / Math.max(nightDuration, 1)) };
}

function solarUnit(value) {
  return Math.max(0, Math.min(1, value));
}

export function solarPresentation(phase, astroData, nowMs, layout, moonDuration, sunDuration) {
  const { moonOpacity, sunOpacity } = phase;
  const nightWindow = solarNightWindow(astroData, nowMs);
  return {
    phase: phase.phase,
    starOpacity: phase.starOpacity,
    moon: {
      active: moonOpacity > 0.02,
      opacity: moonOpacity,
      previewLayout: layout('moon', 'preview'),
      dropdownLayout: layout('moon', 'dropdown'),
      timeline: {
        ...nightWindow,
        nightProgress: nightWindow?.nightProgress ?? ((nowMs % CLOCK_DAY_MS + CLOCK_DAY_MS) % CLOCK_DAY_MS) / CLOCK_DAY_MS,
        videoDurationSec: moonDuration,
      },
    },
    sun: {
      active: sunOpacity > 0.02,
      opacity: sunOpacity,
      previewLayout: layout('sun', 'preview'),
      dropdownLayout: layout('sun', 'dropdown'),
      timeline: {
        dayStart: astroData?.today?.sunrise,
        dayEnd: astroData?.today?.sunset,
        dayProgress: phase.dayProgress,
        videoDurationSec: sunDuration,
      },
    },
    dominantKind: sunOpacity >= moonOpacity ? 'sun' : 'moon',
  };
}

function solarSmooth(low, high, value) {
  const weight = solarUnit((value - low) / (high - low));
  return weight * weight * (3 - 2 * weight);
}

export function solarDiscOpacity(elevationDeg) {
  // Fade only during the last apparent disc diameter. A low, unobscured
  // Sun still has a bright core. Cloud and fog extinction are applied separately.
  return Number.isFinite(elevationDeg)
    ? solarSmooth(CLOCK_HORIZON_DEG, CLOCK_HORIZON_DEG + 2 * SOLAR_RADIUS_DEG, elevationDeg) : 0;
}

// Illustrated sky colors, independent of the visibility and brightness of the Sun's disc.
const BACKDROP_NIGHT = [[11, 20, 39], [19, 30, 55], .28];
const BACKDROP_ASTRONOMICAL = [[17, 29, 55], [33, 42, 69], .38];
const BACKDROP_NAUTICAL = [[17, 30, 51], [56, 84, 108], .50];
const BACKDROP_SUNRISE = [[72, 117, 164], [206, 164, 144], .67];
const BACKDROP_SUNSET = [[82, 123, 167], [247, 184, 111], .67];
const BACKDROP_MORNING = [[48, 117, 175], [118, 183, 219], .70];
const BACKDROP_EVENING = [[60, 109, 162], [166, 162, 165], .70];
const BACKDROP_DAY = [[46, 125, 194], [104, 177, 226], .70];
const BACKDROP_NOON = [[48, 130, 200], [116, 188, 234], .70];
const BACKDROP_OVERCAST_DAY = [[117, 123, 129], [155, 161, 167], .70];

const interpolateColor = (from, to, weight) => from.map((value, channel) => value + (to[channel] - value) * weight);
const interpolateBackdrop = ([top, bottom, opacity], [nextTop, nextBottom, nextOpacity], weight) => [
  interpolateColor(top, nextTop, weight), interpolateColor(bottom, nextBottom, weight),
  opacity + (nextOpacity - opacity) * weight,
];

function skyBackdropPhase(elevation, hourAngle) {
  if (elevation <= -18) return 'night';
  if (elevation <= -12) return 'astronomical-twilight';
  if (elevation <= CLOCK_CIVIL_DEG) return 'nautical-twilight';
  if (elevation < CLOCK_HORIZON_DEG) return 'civil-twilight';
  if (Math.abs(hourAngle) < 18) return 'noon';
  if (elevation < 5) return hourAngle < 0 ? 'sunrise' : 'sunset';
  if (elevation < 18) return hourAngle < 0 ? 'morning' : 'evening';
  return 'day';
}

export function solarSkyCloudCover(atmosphere) {
  const cover = atmosphere?.starCloudCover;
  return Number.isFinite(cover) ? solarUnit(cover) : Number(atmosphere?.mode === 'overcast');
}

// Calibrate the colour clock at the local horizon event. Keep the actual
// azimuth, disc position and phases intact. Forecasts have their own date.
export function solarLightingPosition(position, timeMs, latitude, longitude, timeline) {
  const event = position?.hourAngleDeg < 0 ? timeline?.dayStart : timeline?.dayEnd;
  const distance = Math.abs(timeMs - event);
  if (!Number.isFinite(event) || !(distance < 3 * 3600000) || !(Math.abs(position?.elevationDeg) < 10)) return position;
  const offset = CLOCK_HORIZON_DEG - solarPosition(event, latitude, longitude).elevationDeg;
  if (!(Math.abs(offset) <= 2)) return position;
  const weight = (1 - solarSmooth(1, 3, distance / 3600000)) * (1 - solarSmooth(6, 10, Math.abs(position.elevationDeg)));
  return { ...position, elevationDeg: position.elevationDeg + offset * weight };
}

// Shared by the panoramic disc and the glow that stays after it sets.
export function solarHorizonX(azimuthDeg) {
  return .5 - .24 * Math.sin(azimuthDeg * Math.PI / 180);
}

// Scattered light survives after the disc sets. This is a display model:
// fade the warm component by civil dusk and retain the blue sky during
// later twilight. Dawn uses the same solar altitude in reverse.
export function solarTwilight(position, atmosphere) {
  const { elevationDeg: elevation, azimuthDeg, hourAngleDeg } = position || {};
  if (!Number.isFinite(azimuthDeg) || !Number.isFinite(hourAngleDeg) || !(elevation > CLOCK_CIVIL_DEG && elevation < 7)) return null;
  atmosphere ??= {};
  const evening = solarSmooth(-.22, .22, Math.sin(hourAngleDeg * Math.PI / 180));
  const low = Number.isFinite(atmosphere.lowCloudCover)
    ? solarUnit(atmosphere.lowCloudCover / 100) : solarSkyCloudCover(atmosphere) * .54;
  const visibility = atmosphere.visibilityKm;
  const clearAir = Number.isFinite(visibility) ? .18 + .82 * solarSmooth(.2, 8, visibility) : 1;
  const weather = atmosphere.mode === 'fog' ? .08 : ['storm', 'blizzard'].includes(atmosphere.mode) ? .15
    : ['precipitation', 'rain', 'snow'].includes(atmosphere.mode) ? .32 : 1;
  const thickness = Number.isFinite(atmosphere.columnOpticalThickness) ? Math.max(0, atmosphere.columnOpticalThickness) : 0;
  const strength = solarSmooth(CLOCK_CIVIL_DEG, -2.7, elevation) * (1 - solarSmooth(.4, 7, elevation))
    * (1 - .82 * low) * clearAir * weather / (1 + .10 * thickness);
  return { x: solarHorizonX(azimuthDeg), strength, evening };
}

export function solarSkyBackdrop(position, atmosphere) {
  const { elevationDeg, hourAngleDeg } = position || {};
  if (!Number.isFinite(elevationDeg) || !Number.isFinite(hourAngleDeg)) return null;

  // The sine keeps the morning/evening blend continuous across local midnight in polar regions.
  const eveningWeight = solarSmooth(-.22, .22, Math.sin(hourAngleDeg * Math.PI / 180));
  const noonWeight = 1 - solarSmooth(8, 36, Math.abs(hourAngleDeg));
  const day = interpolateBackdrop(BACKDROP_DAY, BACKDROP_NOON, noonWeight);
  const lowDay = interpolateBackdrop(BACKDROP_MORNING, BACKDROP_EVENING, eveningWeight);
  const daylight = interpolateBackdrop(lowDay, day, Math.max(noonWeight, solarSmooth(7, 21, elevationDeg)));
  const horizon = interpolateBackdrop(BACKDROP_SUNRISE, BACKDROP_SUNSET, eveningWeight);
  const stops = [
    [-18, BACKDROP_NIGHT], [-12, BACKDROP_ASTRONOMICAL], [CLOCK_CIVIL_DEG, BACKDROP_NAUTICAL],
    [CLOCK_HORIZON_DEG, horizon], [7, daylight],
  ];
  let palette = daylight;
  for (let index = 1; index < stops.length; index += 1) {
    const [high, to] = stops[index];
    if (elevationDeg >= high) continue;
    const [low, from] = stops[index - 1];
    palette = interpolateBackdrop(from, to, solarSmooth(low, high, elevationDeg));
    break;
  }
  const cloudCover = atmosphere?.mode === 'fog' ? 1 : solarSkyCloudCover(atmosphere);
  // The illuminated horizon outlasts the warm sunset, then fades before night.
  const twilightHorizon = solarSmooth(-17, -9, elevationDeg) * (1 - solarSmooth(-6, -2, elevationDeg));
  const horizonGlow = .82 * twilightHorizon * (1 - .75 * solarSmooth(.72, 1, cloudCover));
  const overcastDaylight = solarSmooth(0, 10, elevationDeg) * solarSmooth(.58, .96, cloudCover);
  const lowSunColor = solarSmooth(CLOCK_CIVIL_DEG, -1, elevationDeg) * (1 - solarSmooth(1, 7, elevationDeg));
  const desaturation = cloudCover * (.58 - .30 * lowSunColor * (1 - solarSmooth(.8, .95, cloudCover)));
  const mutedColor = color => {
    const gray = color[0] * .2126 + color[1] * .7152 + color[2] * .0722;
    return interpolateColor(color, [gray, gray, gray], desaturation);
  };
  const surface = interpolateBackdrop(
    [mutedColor(palette[0]), mutedColor(palette[1]), palette[2]], BACKDROP_OVERCAST_DAY, overcastDaylight);
  // Tint the lower endpoint only. A light peak inside a short header looks like a bank of fog.
  const bottom = interpolateColor(surface[1], [105, 151, 180], .10 * horizonGlow);
  // Decorative lighting, not a municipal schedule or a lux reading. Use the
  // selected place's solar altitude, including polar days without a sunset.
  // Rooms start at the horizon. Streets follow sunset through civil twilight.
  const depth = CLOCK_HORIZON_DEG - elevationDeg;
  const dusk = CLOCK_HORIZON_DEG - CLOCK_CIVIL_DEG;
  const windows = .46 * solarSmooth(0, 1, -elevationDeg)
    + .54 * solarSmooth(0, 4.5 - cloudCover, -elevationDeg);
  const lamps = .28 * solarSmooth(0, .85, depth)
    + .72 * solarSmooth(0, dusk - cloudCover, depth);
  // Solar time keeps the occupancy cycle continuous at local solar midnight.
  const activity = hourAngleDeg > 0 ? 1 - solarSmooth(118, 172, hourAngleDeg)
    : 1 - solarSmooth(70, 131, -hourAngleDeg);
  const transmission = atmosphere?.mode === 'fog' ? .48
    : ['storm', 'blizzard', 'rain', 'snow', 'precipitation'].includes(atmosphere?.mode) ? .78 : 1;
  return {
    cityLight: Number((lamps * transmission).toFixed(3)),
    cityWindows: Number((windows * transmission).toFixed(3)),
    cityActivity: windows > 0 ? Number(activity.toFixed(2)) : 0,
    phase: skyBackdropPhase(elevationDeg, hourAngleDeg),
    twilight: solarTwilight(position, atmosphere),
    top: surface[0].map(Math.round).join(' '), bottom: bottom.map(Math.round).join(' '),
    opacity: Number(surface[2].toFixed(3)),
    horizonGlow: Number(horizonGlow.toFixed(3)),
    daylight: Number(solarSmooth(1, 12, elevationDeg).toFixed(3)),
  };
}

function solarTransition(phase, progress) {
  const p = solarUnit(progress);
  if (phase === 'sunset') return {
    sunOpacity: 1 - solarSmooth(.1, 1, p),
    moonOpacity: solarSmooth(.75, 1, p),
    starOpacity: solarSmooth(.5, 1, p),
  };
  return {
    sunOpacity: 1 - solarSmooth(.1, 1, 1 - p),
    moonOpacity: solarSmooth(.75, 1, 1 - p),
    starOpacity: solarSmooth(.5, 1, 1 - p),
  };
}

export function solarPhase(nowMs, day, latitude, longitude) {
  const position = solarPosition(nowMs, latitude, longitude);
  const { elevationDeg, hourAngleDeg } = position;
  const orderedDay = Number.isFinite(day?.sunrise) && Number.isFinite(day?.sunset) && day.sunrise < day.sunset;
  // A provider day belongs to one solar rotation, not twelve hours beyond each
  // horizon event: yesterday's long summer day must not hide today's sunrise.
  const noon = orderedDay && Number.isFinite(day.solarNoon) && day.sunrise < day.solarNoon && day.solarNoon < day.sunset
    ? day.solarNoon : orderedDay ? (day.sunrise + day.sunset) / 2 : NaN;
  const recentDay = orderedDay && nowMs >= noon - CLOCK_DAY_MS / 2 && nowMs < noon + CLOCK_DAY_MS / 2;
  const dayProgress = recentDay ? solarUnit((nowMs - day.sunrise) / (day.sunset - day.sunrise))
    : Number.isFinite(hourAngleDeg) ? solarUnit((hourAngleDeg + 180) / 360) : 0;
  const make = (phase, weights, source) => ({ phase, ...weights, dayProgress, elevationDeg, source });
  const dayWeights = { sunOpacity: 1, moonOpacity: 0, starOpacity: 0 };
  const nightWeights = { sunOpacity: 0, moonOpacity: 1, starOpacity: 1 };
  if (!Number.isFinite(nowMs)) return make('unavailable', { sunOpacity: 0, moonOpacity: 0, starOpacity: 0 }, 'unavailable');
  if (recentDay) {
    const source = day.source === 'api' ? 'api' : 'calculated';
    if (nowMs >= day.sunrise && nowMs < day.sunset) return make('day', dayWeights, source);
    const evening = nowMs >= day.sunset;
    const boundary = evening ? day.civilTwilightEnd : day.civilTwilightBegin;
    const validBoundary = Number.isFinite(boundary) && (evening ? boundary > day.sunset : boundary < day.sunrise);
    if (validBoundary) {
      if (evening && nowMs < boundary) return make('sunset', solarTransition('sunset', (nowMs - day.sunset) / (boundary - day.sunset)), source);
      if (!evening && nowMs >= boundary) return make('dawn', solarTransition('dawn', (nowMs - boundary) / (day.sunrise - boundary)), source);
      return make('night', nightWeights, source);
    }
    if (Number.isFinite(elevationDeg)) {
      if (elevationDeg <= CLOCK_CIVIL_DEG) return make('night', nightWeights, 'calculated');
      const duskProgress = (CLOCK_HORIZON_DEG - elevationDeg) / (CLOCK_HORIZON_DEG - CLOCK_CIVIL_DEG);
      return make(evening ? 'sunset' : 'dawn', solarTransition(evening ? 'sunset' : 'dawn', evening ? duskProgress : 1 - duskProgress), 'calculated');
    }
  }
  if (!Number.isFinite(elevationDeg)) return make('unavailable', { sunOpacity: 0, moonOpacity: 0, starOpacity: 0 }, 'unavailable');
  if (elevationDeg >= CLOCK_HORIZON_DEG) return make('day', dayWeights, 'calculated');
  if (elevationDeg <= CLOCK_CIVIL_DEG) return make('night', nightWeights, 'calculated');
  const phase = hourAngleDeg >= 0 ? 'sunset' : 'dawn';
  const duskProgress = (CLOCK_HORIZON_DEG - elevationDeg) / (CLOCK_HORIZON_DEG - CLOCK_CIVIL_DEG);
  return make(phase, solarTransition(phase, phase === 'sunset' ? duskProgress : 1 - duskProgress), 'calculated');
}

// The header uses this layer only after its shared sky clock is loaded.
function clampOrbValue(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

const HEADER_WEATHER_ORB_RENDER_PROFILES = {
  sun: {
    useFullFrame: true,
    keyFloor: 4,
    featherCeiling: 72,
    focusThreshold: 118,
    focusAlphaFloor: 18,
    paddingRatio: 0.48,
    baseMarginRatio: 0.1,
    maxScale: 0.88,
    sourceFilter: 'brightness(2) saturate(1.12) contrast(1.05)',
    outputFilter: 'brightness(1.02) saturate(1.06) contrast(1.02)',
  },
  moon: {
    keyFloor: 32,
    featherCeiling: 120,
    alphaFloor: 8,
    focusThreshold: 88,
    focusAlphaFloor: 28,
    paddingRatio: 0.28,
    baseMarginRatio: 0.04,
    maxScale: 2.4,
    sourceFilter: 'brightness(1.02) contrast(1.04)',
    outputFilter: 'brightness(1.02) contrast(1.03)',
  },
};

function resolveHeaderWeatherOrbCropBox(bounds, width, height, renderProfile) {
  if (!bounds || bounds.maxX < bounds.minX || bounds.maxY < bounds.minY) {
    return null;
  }

  const rawWidth = bounds.maxX - bounds.minX + 1;
  const rawHeight = bounds.maxY - bounds.minY + 1;
  const paddingX = Math.round(rawWidth * renderProfile.paddingRatio + width * renderProfile.baseMarginRatio);
  const paddingY = Math.round(rawHeight * renderProfile.paddingRatio + height * renderProfile.baseMarginRatio);
  const expandedLeft = bounds.minX - paddingX;
  const expandedTop = bounds.minY - paddingY;
  const expandedRight = bounds.maxX + paddingX;
  const expandedBottom = bounds.maxY + paddingY;
  const desiredSize = Math.max(
    expandedRight - expandedLeft + 1,
    expandedBottom - expandedTop + 1,
    Math.round(Math.min(width, height) / renderProfile.maxScale)
  );
  const size = Math.min(desiredSize, width, height);
  const centerX = (expandedLeft + expandedRight) / 2;
  const centerY = (expandedTop + expandedBottom) / 2;
  const cropX = clampOrbValue(Math.round(centerX - size / 2), 0, Math.max(0, width - size));
  const cropY = clampOrbValue(Math.round(centerY - size / 2), 0, Math.max(0, height - size));

  return { x: cropX, y: cropY, size };
}

export function drawVideoOrbFrame(overlay) {
  const video = overlay?.querySelector('video');
  const canvas = overlay?.querySelector('canvas');
  if (!video || !canvas || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return false;
  }

  const isMoonOrb = overlay?.dataset?.orbKind === 'moon';
  const pixelRatio = Math.min(window.devicePixelRatio || 1, isMoonOrb ? 3 : 2);
  const targetWidth = Math.max(1, Math.round(overlay.clientWidth * pixelRatio));
  const targetHeight = Math.max(1, Math.round(overlay.clientHeight * pixelRatio));
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  const outputContext =
    overlay.__orbCanvasContext || canvas.getContext('2d', { alpha: true, willReadFrequently: true });
  const frameCanvas = overlay.__orbFrameCanvas || document.createElement('canvas');
  if (frameCanvas.width !== targetWidth || frameCanvas.height !== targetHeight) {
    frameCanvas.width = targetWidth;
    frameCanvas.height = targetHeight;
  }

  const frameContext =
    overlay.__orbFrameContext || frameCanvas.getContext('2d', { alpha: true, willReadFrequently: true });
  if (!outputContext || !frameContext) {
    return false;
  }

  overlay.__orbCanvasContext = outputContext;
  overlay.__orbFrameCanvas = frameCanvas;
  overlay.__orbFrameContext = frameContext;

  outputContext.imageSmoothingEnabled = true;
  outputContext.imageSmoothingQuality = 'high';
  frameContext.imageSmoothingEnabled = true;
  frameContext.imageSmoothingQuality = 'high';

  const scale = Math.min(targetWidth / video.videoWidth, targetHeight / video.videoHeight);
  const drawWidth = video.videoWidth * scale;
  const drawHeight = video.videoHeight * scale;
  const offsetX = (targetWidth - drawWidth) / 2;
  const offsetY = (targetHeight - drawHeight) / 2;
  const renderProfile =
    HEADER_WEATHER_ORB_RENDER_PROFILES[overlay?.dataset?.orbKind] || HEADER_WEATHER_ORB_RENDER_PROFILES.sun;

  frameContext.clearRect(0, 0, targetWidth, targetHeight);
  frameContext.filter = renderProfile.sourceFilter || 'none';
  frameContext.drawImage(video, offsetX, offsetY, drawWidth, drawHeight);
  frameContext.filter = 'none';

  const frame = frameContext.getImageData(0, 0, targetWidth, targetHeight);
  const { data } = frame;
  const focusBounds = { minX: targetWidth, minY: targetHeight, maxX: -1, maxY: -1, count: 0 };
  const visibleBounds = { minX: targetWidth, minY: targetHeight, maxX: -1, maxY: -1, count: 0 };

  for (let index = 0; index < data.length; index += 4) {
    const brightestChannel = Math.max(data[index], data[index + 1], data[index + 2]);
    let nextAlpha = data[index + 3];

    if (brightestChannel <= renderProfile.keyFloor) {
      nextAlpha = 0;
    } else if (brightestChannel < renderProfile.featherCeiling) {
      nextAlpha = Math.round(
        nextAlpha *
          ((brightestChannel - renderProfile.keyFloor) / (renderProfile.featherCeiling - renderProfile.keyFloor))
      );
    }

    if (renderProfile.alphaFloor && nextAlpha < renderProfile.alphaFloor) {
      nextAlpha = 0;
    }

    data[index + 3] = nextAlpha;
    if (nextAlpha <= 0) {
      continue;
    }

    const pixelIndex = index / 4;
    const x = pixelIndex % targetWidth;
    const y = Math.floor(pixelIndex / targetWidth);

    visibleBounds.minX = Math.min(visibleBounds.minX, x);
    visibleBounds.minY = Math.min(visibleBounds.minY, y);
    visibleBounds.maxX = Math.max(visibleBounds.maxX, x);
    visibleBounds.maxY = Math.max(visibleBounds.maxY, y);
    visibleBounds.count += 1;

    if (nextAlpha >= renderProfile.focusAlphaFloor && brightestChannel >= renderProfile.focusThreshold) {
      focusBounds.minX = Math.min(focusBounds.minX, x);
      focusBounds.minY = Math.min(focusBounds.minY, y);
      focusBounds.maxX = Math.max(focusBounds.maxX, x);
      focusBounds.maxY = Math.max(focusBounds.maxY, y);
      focusBounds.count += 1;
    }
  }

  frameContext.putImageData(frame, 0, 0);

  const cropBox = renderProfile.useFullFrame
    ? null
    : resolveHeaderWeatherOrbCropBox(
        focusBounds.count > 0 ? focusBounds : visibleBounds.count > 0 ? visibleBounds : null,
        targetWidth,
        targetHeight,
        renderProfile
      );

  outputContext.clearRect(0, 0, targetWidth, targetHeight);
  outputContext.filter = renderProfile.outputFilter || 'none';
  if (cropBox) {
    outputContext.drawImage(
      frameCanvas,
      cropBox.x,
      cropBox.y,
      cropBox.size,
      cropBox.size,
      0,
      0,
      targetWidth,
      targetHeight
    );
  } else {
    outputContext.drawImage(frameCanvas, 0, 0, targetWidth, targetHeight);
  }

  outputContext.filter = 'none';

  return true;
}

export function applyHeaderWeatherOrbAtmosphere(overlay, atmosphere, moonOptics) {
  if (!overlay) {
    return;
  }

  // Ordinary cloud cover measures sky area. Fog has continuous extinction,
  // owned by the shared sky veil, including rays outside the cloud canvas.
  if (overlay.classList.contains('is-sun')) {
    if (atmosphere?.mode !== 'fog') overlay.style.setProperty('--orb-sun-transmission', '1');
  } else {
    overlay.style.removeProperty('--orb-sun-transmission');
  }

  if (overlay.classList.contains('is-moon')) {
    overlay.style.setProperty('--orb-moon-transmission', String(moonOptics?.daylightTransmission ?? 1));
    overlay.style.setProperty('--orb-moon-halo-opacity', String(1 - (moonOptics?.daylight ?? 0)));
  } else {
    overlay.style.removeProperty('--orb-moon-transmission');
    overlay.style.removeProperty('--orb-moon-halo-opacity');
  }

  if (overlay.classList.contains('weather-orb-overlay--preview')) {
    if (overlay.classList.contains('is-sun') && atmosphere && typeof atmosphere === 'object') {
      const cloudMode = String(atmosphere.mode || '').toLowerCase();
      const cloudAlphaRaw = clampOrbValue(Number(atmosphere.alpha) || 0, 0, 0.34);
      const cloudAlpha = cloudMode === 'clear' ? 0 : cloudAlphaRaw;
      overlay.classList.toggle('has-cloud-veil', cloudAlpha > 0.06 && !overlay.classList.contains('is-header-sun'));
      if (cloudAlpha > 0.03) {
        overlay.style.setProperty('--orb-cloud-alpha', cloudAlpha.toFixed(3));
        overlay.style.setProperty('--orb-cloud-blur', `${Math.round(Number(atmosphere.blur) || 16)}px`);
        overlay.style.setProperty(
          '--orb-cloud-stretch-x',
          clampOrbValue(Number(atmosphere.stretchX) || 1.14, 0.94, 1.32).toFixed(3)
        );
        overlay.style.setProperty(
          '--orb-cloud-stretch-y',
          clampOrbValue(Number(atmosphere.stretchY) || 0.9, 0.76, 1).toFixed(3)
        );
        overlay.style.setProperty(
          '--orb-cloud-drift',
          clampOrbValue(Number(atmosphere.drift) || 1, 0.8, 1.18).toFixed(3)
        );
        overlay.style.setProperty('--orb-cloud-lift', `${Math.round(Number(atmosphere.lift) || 0)}px`);
        overlay.style.setProperty(
          '--orb-cloud-depth-alpha',
          clampOrbValue(Number(atmosphere.depthAlpha) || 0.22, 0.08, 0.34).toFixed(3)
        );
        overlay.style.setProperty(
          '--orb-cloud-highlight-alpha',
          clampOrbValue(Number(atmosphere.highlightAlpha) || 0.18, 0.08, 0.3).toFixed(3)
        );
      } else {
        overlay.style.removeProperty('--orb-cloud-alpha');
        overlay.style.removeProperty('--orb-cloud-blur');
        overlay.style.removeProperty('--orb-cloud-stretch-x');
        overlay.style.removeProperty('--orb-cloud-stretch-y');
        overlay.style.removeProperty('--orb-cloud-drift');
        overlay.style.removeProperty('--orb-cloud-lift');
        overlay.style.removeProperty('--orb-cloud-depth-alpha');
        overlay.style.removeProperty('--orb-cloud-highlight-alpha');
      }
      const coreOpacity =
        cloudMode === 'clear' ? 1 : clampOrbValue(Number(atmosphere.coreOpacity) || 1, 0.86, 1);
      overlay.style.setProperty('--orb-core-opacity', coreOpacity.toFixed(3));
    } else {
      overlay.classList.remove('has-cloud-veil');
      overlay.style.removeProperty('--orb-cloud-alpha');
      overlay.style.removeProperty('--orb-cloud-blur');
      overlay.style.removeProperty('--orb-cloud-stretch-x');
      overlay.style.removeProperty('--orb-cloud-stretch-y');
      overlay.style.removeProperty('--orb-cloud-drift');
      overlay.style.removeProperty('--orb-cloud-lift');
      overlay.style.removeProperty('--orb-cloud-depth-alpha');
      overlay.style.removeProperty('--orb-cloud-highlight-alpha');
      overlay.style.removeProperty('--orb-core-opacity');
    }
    return;
  }


  if (overlay.classList.contains('is-moon')) {
    overlay.classList.remove('has-cloud-veil');
    overlay.style.removeProperty('--orb-cloud-alpha');
    overlay.style.removeProperty('--orb-core-opacity');
    overlay.style.removeProperty('--orb-cloud-blur');
    overlay.style.removeProperty('--orb-cloud-stretch-x');
    overlay.style.removeProperty('--orb-cloud-stretch-y');
    overlay.style.removeProperty('--orb-cloud-drift');
    overlay.style.removeProperty('--orb-cloud-lift');
    overlay.style.removeProperty('--orb-cloud-depth-alpha');
    overlay.style.removeProperty('--orb-cloud-highlight-alpha');
    return;
  }

  const isSunOverlay = overlay.classList.contains('is-sun');
  const normalizedAtmosphere =
    atmosphere && typeof atmosphere === 'object'
      ? atmosphere
      : {
          alpha: Number(atmosphere) || 0,
        };
  let resolvedCloudiness = clampOrbValue(Number(normalizedAtmosphere.alpha) || 0, 0, 0.92);
  if (isSunOverlay) {
    resolvedCloudiness = clampOrbValue(resolvedCloudiness, 0, 0.45);
  }
  overlay.classList.toggle('has-cloud-veil', resolvedCloudiness > 0.03);

  if (resolvedCloudiness > 0.03) {
    overlay.style.setProperty('--orb-cloud-alpha', resolvedCloudiness.toFixed(3));
    overlay.style.setProperty(
      '--orb-core-opacity',
      clampOrbValue(
        Number(normalizedAtmosphere.coreOpacity) || Math.max(0.88, 1 - resolvedCloudiness * 0.08),
        0.86,
        1
      ).toFixed(3)
    );
    overlay.style.setProperty('--orb-cloud-blur', `${Math.round(Number(normalizedAtmosphere.blur) || 18)}px`);
    overlay.style.setProperty(
      '--orb-cloud-stretch-x',
      clampOrbValue(Number(normalizedAtmosphere.stretchX) || 1.16, 0.92, 1.36).toFixed(3)
    );
    overlay.style.setProperty(
      '--orb-cloud-stretch-y',
      clampOrbValue(Number(normalizedAtmosphere.stretchY) || 0.84, 0.7, 1).toFixed(3)
    );
    overlay.style.setProperty(
      '--orb-cloud-drift',
      clampOrbValue(Number(normalizedAtmosphere.drift) || 1, 0.72, 1.24).toFixed(3)
    );
    overlay.style.setProperty('--orb-cloud-lift', `${Math.round(Number(normalizedAtmosphere.lift) || 0)}px`);
    overlay.style.setProperty(
      '--orb-cloud-depth-alpha',
      clampOrbValue(Number(normalizedAtmosphere.depthAlpha) || 0.24, 0.08, 0.42).toFixed(3)
    );
    overlay.style.setProperty(
      '--orb-cloud-highlight-alpha',
      clampOrbValue(Number(normalizedAtmosphere.highlightAlpha) || 0.16, 0.06, 0.28).toFixed(3)
    );
    return;
  }

  overlay.style.removeProperty('--orb-cloud-alpha');
  overlay.style.removeProperty('--orb-core-opacity');
  overlay.style.removeProperty('--orb-cloud-blur');
  overlay.style.removeProperty('--orb-cloud-stretch-x');
  overlay.style.removeProperty('--orb-cloud-stretch-y');
  overlay.style.removeProperty('--orb-cloud-drift');
  overlay.style.removeProperty('--orb-cloud-lift');
  overlay.style.removeProperty('--orb-cloud-depth-alpha');
  overlay.style.removeProperty('--orb-cloud-highlight-alpha');
}

export function resolveHeaderWeatherStarLayers(weight, atmosphere, sky, isForecast = false) {
  const unit = value => clampOrbValue(value, 0, 1);
  const openSky = 1 - (atmosphere?.starCloudCover ?? 0);
  const sun = sky?.sun?.sky;
  const moon = sky?.moon?.sky;
  const darkness = Number.isFinite(sun?.elevationDeg) ? unit((-6 - sun.elevationDeg) / 12) : 1;
  const visibility = atmosphere?.visibilityKm;
  const haze = Number.isFinite(visibility) ? unit((visibility - 1) / 9) : 1;
  let moonGlow = 0;
  if (sun?.valid && moon?.valid && moon.up > 0) {
    const elongationCos = sun.east * moon.east + sun.north * moon.north + sun.up * moon.up;
    moonGlow = unit((1 - elongationCos) / 2) ** 2 * moon.up;
  }
  if (atmosphere?.mode === 'fog' || atmosphere?.mode === 'precipitation') return { faint: 0, bright: 0 };
  // Regional cloud amount cannot resolve every local gap. A dry current
  // overcast can retain a few dim points behind the rendered cloud layer.
  // Horizontal visibility only rules out this allowance in very hazy air.
  const gaps = !isForecast && atmosphere?.mode === 'overcast' && Number.isFinite(visibility)
    ? 0.22 * unit((visibility - 4) / 8) : 0;
  return {
    faint: weight * darkness ** 2 * haze * openSky ** 2 * (1 - 0.76 * moonGlow),
    bright: weight * (0.16 + 0.84 * darkness) * haze * Math.max(openSky ** 0.8, gaps * darkness) * (1 - 0.28 * moonGlow),
  };
}

export function applyHeaderWeatherStars(layer, variant, { faint, bright }) {
  const visible = Math.max(faint, bright) > 0.02;
  layer.classList.toggle('is-night-sky', visible);
  layer.classList.remove('is-day-sky');
  layer.style.setProperty(`--${variant}-stars-opacity`, faint.toFixed(3));
  layer.style.setProperty(`--${variant}-bright-stars-opacity`, bright.toFixed(3));
  layer.style.removeProperty(`--${variant}-day-stars-opacity`);
  layer.style.setProperty('display', visible ? 'block' : 'none');
}
