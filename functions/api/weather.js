import { servePlaceView } from '../_lib/weather-landscape.js';
import { onRequest as searchPlaces } from './weather-places.js';
import { onRequest as reversePlace } from '../reverse-geocode.js';
import {
  applyCorsResponseHeaders,
  enforceRateLimit,
  getPublicReadCorsOrigin,
  jsonResponse,
} from '../_lib/http-security.js';
import { attachCloudWind, loadCloudWindTimeline } from '../_lib/weather-cloud-wind.js';
import { findPlaces, nearestPlace } from '../_lib/weather-places.js';
import { loadStationClouds } from '../_lib/weather-synop.js';
import { loadRadarObservation } from '../_lib/weather-radar.js';
import { CLOUD_FRAME_MAX_AGE_MS, loadRegisteredCloudSatellite } from '../_lib/weather-satellite.js';
import { solarPhase } from '../../assets/js/weather-solar-time.js';
import { normalizePrecipitationBearing as windBearing, resolveForecastWindBearing } from '../../assets/js/weather-precipitation-motion.js';

const BRIGHT_SKY_CURRENT_ENDPOINT = 'https://api.brightsky.dev/current_weather';
const BRIGHT_SKY_FORECAST_ENDPOINT = 'https://api.brightsky.dev/weather';
// Today's hourly timeline plus one full local calendar date per forecast tile.
const FORECAST_WINDOW_DAYS = 1 + 4;
const WEATHER_CACHE_TTL_SECONDS = 5 * 60;
const CLIENT_CACHE_TTL_SECONDS = 60;
const BRIGHT_SKY_FORECAST_TIMEOUT_MS = 3500;
// Allow hourly reports and normal publication lag, but never present old reports as current.
const CURRENT_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const CURRENT_FUTURE_TOLERANCE_MS = 10 * 60 * 1000;
const PROVIDER_USER_AGENT =
  'HundesalonNikaWeather/1.0 (+https://hundesalon-nika.com/kontakty.html)';

function finiteNumber(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function precipitationReading(amountValue, intervalSeconds) {
  const amount = finiteNumber(amountValue);
  const precipitation = amount !== null && amount >= 0 ? amount : null;
  const rate = precipitation === null ? null : precipitation * (3600 / intervalSeconds);
  return {
    precipitation,
    precipitationIntervalSeconds: precipitation === null ? null : intervalSeconds,
    precipitationRateMmPerHour: Number.isFinite(rate) ? rate : null,
  };
}

function round(value, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round(Number(value || 0) * factor) / factor;
}

function celsiusToFahrenheit(value) {
  return round(Number(value || 0) * (9 / 5) + 32);
}

function kilometresToMiles(value) {
  return round(Number(value || 0) * 0.621371);
}

function millimetresToInches(value) {
  return round(Number(value || 0) * 0.0393701);
}

function hpaToInches(value) {
  return round(Number(value || 0) * 0.0295299830714);
}

function windDirectionLabel(degrees) {
  if (degrees === null) return null;
  const labels = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return labels[Math.round(degrees / 22.5) % labels.length];
}

export function parseWeatherCoordinates(latitudeValue, longitudeValue) {
  const latitude = finiteNumber(latitudeValue);
  const longitude = finiteNumber(longitudeValue);
  if (
    latitude === null ||
    longitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

export function parseWeatherLocation(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) {
    return null;
  }
  return parseWeatherCoordinates(match[1], match[2]);
}

function normalizeLanguage(value) {
  const language = String(value || '')
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return ['de', 'en', 'ru', 'uk'].includes(language) ? language : 'de';
}

function normalizeTimeZone(value) {
  const candidate = typeof value === 'string' ? value.trim() : '';
  if (!candidate || candidate.length > 80) {
    return null;
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return null;
  }
}

async function fetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': PROVIDER_USER_AGENT,
      },
    });
    if (!response.ok) throw new Error(`Provider returned ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

function firstText(...values) {
  for (const value of values) {
    const text = String(value || '').trim();
    if (text) {
      return text;
    }
  }
  return '';
}

export function calculateApparentTemperature(temperatureValue, humidityValue, windSpeedKphValue) {
  const temperature = finiteNumber(temperatureValue);
  const humidity = finiteNumber(humidityValue);
  const windSpeedKph = finiteNumber(windSpeedKphValue);
  if (temperature === null) {
    return null;
  }
  if (humidity === null || windSpeedKph === null) {
    return null;
  }

  const windSpeedMs = Math.max(0, windSpeedKph / 3.6);
  const vapourPressure =
    (humidity / 100) * 6.105 * Math.exp((17.27 * temperature) / (237.7 + temperature));
  return round(temperature + 0.33 * vapourPressure - 0.7 * windSpeedMs - 4);
}

function isDayFromToken(value, observedAt, coordinates) {
  const token = String(value || '').toLowerCase();
  if (token.includes('night')) return 0;
  if (token.includes('day')) return 1;
  const point = parseWeatherCoordinates(coordinates?.latitude, coordinates?.longitude);
  if (!point) return 1;
  // A neutral icon has no daylight evidence. Use the observation's UTC and the
  // shared geometric-centre -0.833-degree ideal-horizon sunrise/set criterion.
  const phase = solarPhase(observedAt, null, point.latitude, point.longitude).phase;
  return phase === 'unavailable' ? 1 : Number(phase === 'day');
}

export function weatherCodeFromBrightSky(iconValue, cloudCoverValue, fallback = 0) {
  const icon = String(iconValue || '').toLowerCase();
  if (icon.includes('thunder')) return 95;
  if (icon.includes('hail')) return 96;
  if (icon.includes('snow')) return 73;
  if (icon.includes('sleet')) return 67;
  if (icon.includes('rain')) return 63;
  if (icon.includes('fog')) return 45;
  if (icon.includes('partly-cloudy')) return 2;
  if (icon.includes('cloudy')) return 3;
  if (icon.includes('clear')) return 0;

  return weatherCodeFromCloudCover(cloudCoverValue, fallback);
}

function weatherCodeFromCloudCover(cloudCoverValue, fallback) {
  const cloudCover = finiteNumber(cloudCoverValue);
  if (cloudCover !== null) {
    if (cloudCover >= 85) return 3;
    if (cloudCover >= 35) return 2;
    if (cloudCover >= 12) return 1;
    return 0;
  }
  return fallback;
}

function weatherApiCondition(weatherCode, isDay = 1) {
  const code = Number(weatherCode);
  const day = Number(isDay) === 1;
  let text = 'Cloudy';
  let apiCode = 1006;
  let icon = 'cloudy';

  if (code <= 1) {
    text = code === 0 ? 'Clear sky' : 'Mainly clear';
    apiCode = 1000;
    icon = day ? 'sun' : 'moon';
  } else if (code === 2) {
    text = 'Partly cloudy';
    apiCode = 1003;
    icon = day ? 'partly-day' : 'partly-night';
  } else if (code === 3) {
    text = 'Overcast';
    apiCode = 1009;
    icon = 'overcast';
  } else if ([45, 48].includes(code)) {
    text = 'Fog';
    apiCode = 1030;
    icon = 'fog';
  } else if ([51, 53, 55, 56, 57].includes(code)) {
    text = 'Drizzle';
    apiCode = 1153;
    icon = 'drizzle';
  } else if ([61, 63, 65, 66, 67].includes(code)) {
    text = 'Rain';
    apiCode = 1183;
    icon = code === 67 ? 'mixed' : 'rain';
  } else if ([80, 81, 82].includes(code)) {
    text = 'Rain showers';
    apiCode = 1240;
    icon = 'rain';
  } else if ([71, 73, 75, 77, 85, 86].includes(code)) {
    text = 'Snow';
    apiCode = 1210;
    icon = 'snow';
  } else if ([96, 99].includes(code)) {
    text = 'Thunderstorm with hail';
    apiCode = code === 99 ? 1276 : 1273;
    icon = 'storm-hail';
  } else if ([95, 97].includes(code)) {
    text = 'Thunderstorm';
    apiCode = 1273;
    icon = 'storm';
  }

  return {
    text,
    code: apiCode,
    icon: `/assets/images/weather/hourly/${icon}.svg`,
  };
}

function nearestBrightSkySource(payload, sourceId) {
  const sources = Array.isArray(payload?.sources) ? payload.sources : [];
  return sources.find(source => Number(source?.id) === Number(sourceId)) || sources[0] || null;
}

function brightSkyFieldSource(payload, current, field) {
  const sourceId = finiteNumber(current.fallback_source_ids?.[field]) ?? finiteNumber(current.source_id);
  const sources = Array.isArray(payload.sources) ? payload.sources : [];
  const station = sourceId === null ? null
    : sources.find(source => finiteNumber(source?.id) === sourceId);
  return {
    source: 'dwd-bright-sky', time: current.timestamp, timeBasis: 'compiled-record', sourceId,
    stationName: firstText(station?.station_name),
    stationDistanceMeters: finiteNumber(station?.distance),
    stationLatitude: finiteNumber(station?.lat), stationLongitude: finiteNumber(station?.lon),
    dwdStationId: firstText(station?.dwd_station_id) || null,
    wmoStationId: firstText(station?.wmo_station_id) || null,
    observationType: firstText(station?.observation_type) || null,
  };
}

function currentTimestamp(value, nowMs) {
  const timestamp = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) &&
    timestamp >= nowMs - CURRENT_MAX_AGE_MS &&
    timestamp <= nowMs + CURRENT_FUTURE_TOLERANCE_MS
    ? timestamp : null;
}

export function normalizeBrightSkyCurrent(payload, coordinates, timeZone, nowMs = Date.now()) {
  const current = payload?.weather;
  const temperature = finiteNumber(current?.temperature);
  const observedAt = currentTimestamp(current?.timestamp, nowMs);
  if (!current || temperature === null || observedAt === null) {
    return null;
  }

  const humidity = finiteNumber(current.relative_humidity);
  const cloudCover = finiteNumber(current.cloud_cover);
  const windSpeedKph =
    finiteNumber(current.wind_speed_10) ??
    finiteNumber(current.wind_speed_30) ??
    finiteNumber(current.wind_speed_60);
  const windDirection =
    windBearing(current.wind_direction_10) ??
    windBearing(current.wind_direction_30) ??
    windBearing(current.wind_direction_60);
  const gustKph =
    finiteNumber(current.wind_gust_speed_10) ??
    finiteNumber(current.wind_gust_speed_30) ??
    finiteNumber(current.wind_gust_speed_60);
  const pressureMsl = finiteNumber(current.pressure_msl);
  const weatherCode = weatherCodeFromBrightSky(
    current.condition === 'hail' ? 'hail' : current.icon, cloudCover);
  const station = nearestBrightSkySource(payload, current.source_id);
  // Bright Sky reports backward-looking totals over distinct 10/30/60 minute
  // windows. Keep that amount while exposing a comparable hourly mean rate.
  const precipitation = [10, 30, 60].map(minutes =>
    precipitationReading(current[`precipitation_${minutes}`], minutes * 60))
    .find(reading => reading.precipitation !== null) || precipitationReading(null, null);

  return {
    source: 'dwd-bright-sky',
    providerLabel: 'DWD via Bright Sky',
    attributionUrl: 'https://brightsky.dev/',
    time: current.timestamp,
    observedAt,
    fetchedAt: nowMs,
    timezone: timeZone,
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
    weatherCode,
    precipitationKind: [current.condition, current.icon].some(value => /sleet/i.test(String(value || ''))) ? 'mixed' : null,
    cloudCover,
    fieldSources: {
      temperature: brightSkyFieldSource(payload, current, 'temperature'),
      ...(humidity === null ? {} : { humidity: brightSkyFieldSource(payload, current, 'relative_humidity') }),
      ...(pressureMsl === null ? {} : { pressureMsl: brightSkyFieldSource(payload, current, 'pressure_msl') }),
      ...(cloudCover === null ? {} : { cloudCover: brightSkyFieldSource(payload, current, 'cloud_cover') }),
    },
    ...precipitation,
    humidity,
    temperature,
    apparentTemperature: calculateApparentTemperature(temperature, humidity, windSpeedKph),
    isDay: isDayFromToken(current.icon, observedAt, coordinates),
    pressureMsl,
    surfacePressure: null,
    pressureMmHg: pressureMsl === null ? null : Math.round(pressureMsl * 0.750061683),
    windSpeedKph,
    windDirection,
    gustKph,
    visibilityMeters: finiteNumber(current.visibility),
    stationName: firstText(station?.station_name),
    stationDistanceMeters: finiteNumber(station?.distance),
  };
}

// A MOSMIX forecast is valid for this hour only. Keep its validity time
// separate from station measurements and require explicit forecast provenance.
function currentForecast(payload, location, timeZone, nowMs) {
  if (!Array.isArray(payload?.weather)) return null;
  const hourStart = Math.floor(nowMs / 3_600_000) * 3_600_000;
  for (const hour of payload.weather) {
    if (Date.parse(hour?.timestamp) !== hourStart || finiteNumber(hour?.temperature) === null) continue;
    const source = brightSkyFieldSource(payload, hour, 'temperature');
    if (source.observationType !== 'forecast') continue;
    const weather = {
      ...hour, wind_speed_60: hour.wind_speed, wind_direction_60: hour.wind_direction,
      wind_gust_speed_60: hour.wind_gust_speed, precipitation_60: hour.precipitation,
    };
    const meta = normalizeBrightSkyCurrent({ weather, sources: payload.sources }, location, timeZone, nowMs);
    if (!meta) continue;
    delete meta.observedAt;
    meta.validAt = hourStart;
    meta.source = 'dwd-mosmix';
    meta.providerLabel = 'DWD MOSMIX via Bright Sky';
    for (const field of Object.values(meta.fieldSources)) {
      if (field.observationType !== 'forecast') continue;
      field.source = meta.source;
      field.timeBasis = 'forecast-validity';
    }
    return meta;
  }
  return null;
}

function aggregateForecastCloudWind(hours) {
  let east = 0, north = 0, sampleCount = 0;
  for (const hour of hours) {
    const speed = finiteNumber(hour.wind_kph);
    const bearing = windBearing(hour.wind_degree);
    if (speed === null || speed < 0 || (speed > 0 && bearing === null)) continue;
    sampleCount++;
    if (!speed) continue;
    const radians = bearing * Math.PI / 180;
    east += speed * Math.sin(radians);
    north += speed * Math.cos(radians);
  }
  if (!sampleCount) return null;
  const speedKph = Math.hypot(east, north) / sampleCount;
  // Use the magnitude and bearing of the same resultant. Opposing winds
  // may cancel even when the daily maximum wind speed is substantial.
  if (speedKph < 1e-8) return { speedKph: 0, directionDegrees: null, sampleCount };
  return { speedKph, directionDegrees: (Math.atan2(east, north) * 180 / Math.PI + 360) % 360, sampleCount };
}

function weatherDateFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

function formatDateParts(timestamp, timeZone, formatter = weatherDateFormatter(timeZone)) {
  const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(part => [part.type, part.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    dateTime: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
  };
}

function addCalendarDays(date, offset) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

function forecastTargetDates(timeZone) {
  const today = formatDateParts(Date.now(), timeZone).date;
  return Array.from({ length: FORECAST_WINDOW_DAYS }, (_, offset) => addCalendarDays(today, offset));
}

function hasCompleteForecast(days, timeZone) {
  return Array.isArray(days) && forecastTargetDates(timeZone).every(date => days.some(day =>
    day?.date === date && finiteNumber(day?.day?.mintemp_c) !== null && finiteNumber(day?.day?.maxtemp_c) !== null
  ));
}

function conditionSeverity(weatherCode) {
  if ([95, 96, 97, 99].includes(weatherCode)) return 9;
  if ([71, 73, 75, 77, 85, 86].includes(weatherCode)) return 8;
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(weatherCode)) return 7;
  if ([51, 53, 55, 56, 57].includes(weatherCode)) return 6;
  if ([45, 48].includes(weatherCode)) return 5;
  if (weatherCode === 3) return 4;
  if (weatherCode === 2) return 3;
  if (weatherCode === 1) return 2;
  return 1;
}

function conditionIntensity(weatherCode) {
  // WMO numbers distinguish precipitation types; their numeric order is not
  // an intensity scale (a slight shower must not outrank continuous heavy rain).
  if ([82, 99].includes(weatherCode)) return 4;
  if ([55, 57, 65, 67, 75, 86, 96].includes(weatherCode)) return 3;
  if ([53, 63, 73, 81, 97].includes(weatherCode)) return 2;
  if ([51, 56, 61, 66, 71, 77, 80, 85, 95].includes(weatherCode)) return 1;
  return 0;
}

function forecastMeasurements({ humidities, pressures, visibilities, gustSpeeds }) {
  const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const humidity = average(humidities);
  const pressure = average(pressures);
  const visibility = average(visibilities);
  const gustKph = gustSpeeds.length ? Math.max(...gustSpeeds) : null;
  return {
    avghumidity: humidity === null ? null : Math.round(humidity),
    pressure_mb: pressure === null ? null : round(pressure),
    pressure_in: pressure === null ? null : hpaToInches(pressure),
    avgvis_km: visibility === null ? null : round(visibility),
    avgvis_miles: visibility === null ? null : kilometresToMiles(visibility),
    gust_kph: gustKph === null ? null : round(gustKph),
    gust_mph: gustKph === null ? null : kilometresToMiles(gustKph),
  };
}

function periodForecast(samples, period) {
  if (!samples || samples.temperature === null || samples.code === null) return null;
  const isDay = period === 'day';
  const avgcloud = samples.cloudCount ? round(samples.cloudTotal / samples.cloudCount) : null;
  // A single overcast hour should not darken a clearing day. Use the tile's
  // mean only for mixed sky codes with complete cover data. Hazards still win.
  const weatherCode = samples.code <= 3 && samples.mixedConditions && samples.cloudCount === samples.conditionCount
    ? weatherCodeFromCloudCover(avgcloud, samples.code) : samples.code;
  return {
    temp_c: round(samples.temperature),
    temp_f: celsiusToFahrenheit(samples.temperature),
    feelslike_c: samples.apparentTemperature === null ? null : round(samples.apparentTemperature),
    feelslike_f: samples.apparentTemperature === null ? null : celsiusToFahrenheit(samples.apparentTemperature),
    ...forecastMeasurements(samples),
    weatherCode,
    condition: weatherApiCondition(weatherCode, Number(isDay)),
    ...(avgcloud === null ? {} : { avgcloud }),
    ...(samples.maxWindKph === null ? {} : {
      maxwind_kph: round(samples.maxWindKph),
      maxwind_mph: kilometresToMiles(samples.maxWindKph),
    }),
  };
}

function hourlyForecast({ entry, timestamp, time, temperature, humidity, windSpeed,
  gustSpeed, pressure, visibility, cloudCover, isDay, code, token }) {
  const windKph = windSpeed !== null && windSpeed >= 0 ? windSpeed : null;
  const gustKph = gustSpeed !== null && gustSpeed >= 0 ? gustSpeed : null;
  const visibilityKm = visibility !== null && visibility >= 0 ? visibility / 1000 : null;
  const validPressure = pressure !== null && pressure > 0 ? pressure : null;
  const validHumidity = humidity !== null && humidity >= 0 && humidity <= 100 ? humidity : null;
  const feelsLike = calculateApparentTemperature(temperature, validHumidity, windKph);
  const { precipitation, precipitationIntervalSeconds, precipitationRateMmPerHour } =
    precipitationReading(entry.precipitation, 3600);

  return {
    time_epoch: Math.floor(timestamp / 1000),
    time,
    appearanceTimeMs: timestamp,
    temp_c: round(temperature),
    temp_f: celsiusToFahrenheit(temperature),
    feelslike_c: feelsLike === null ? null : round(feelsLike),
    feelslike_f: feelsLike === null ? null : celsiusToFahrenheit(feelsLike),
    is_day: Number(isDay),
    weatherCode: code,
    condition: code === null ? null : weatherApiCondition(code, Number(isDay)),
    humidity: validHumidity === null ? null : Math.round(validHumidity),
    wind_kph: windKph === null ? null : round(windKph),
    wind_mph: windKph === null ? null : kilometresToMiles(windKph),
    wind_degree: windBearing(entry.wind_direction),
    gust_kph: gustKph === null ? null : round(gustKph),
    gust_mph: gustKph === null ? null : kilometresToMiles(gustKph),
    pressure_mb: validPressure === null ? null : round(validPressure),
    pressure_in: validPressure === null ? null : hpaToInches(validPressure),
    vis_km: visibilityKm === null ? null : round(visibilityKm),
    vis_miles: visibilityKm === null ? null : kilometresToMiles(visibilityKm),
    cloud: cloudCover,
    precip_mm: precipitation,
    precip_in: precipitation === null ? null : millimetresToInches(precipitation),
    precipitationIntervalSeconds,
    precipitationRateMmPerHour,
    precipitationKind: /sleet/i.test(token) ? 'mixed' : null,
  };
}

function buildBrightSkyForecastDays(payload, timeZone, currentMeta) {
  const timeseries = Array.isArray(payload?.weather) ? payload.weather : [];
  const groups = new Map();
  const oldestAllowed = Date.now() - 60 * 60 * 1000;
  const targetDates = forecastTargetDates(timeZone);
  const formatter = weatherDateFormatter(timeZone);
  const coordinates = parseWeatherCoordinates(currentMeta?.latitude, currentMeta?.longitude);

  for (const entry of timeseries) {
    const timestamp = Date.parse(entry?.timestamp || '');
    if (!Number.isFinite(timestamp) || timestamp < oldestAllowed) {
      continue;
    }
    const { date, dateTime: time } = formatDateParts(timestamp, timeZone, formatter);
    if (!targetDates.includes(date)) continue;
    if (!groups.has(date)) {
      groups.set(date, []);
    }
    groups.get(date).push({ entry, timestamp, time });
  }

  const forecastDays = [];
  for (const date of targetDates) {
    const entries = groups.get(date);
    if (!entries) continue;

    const temperatures = [];
    const humidities = [];
    const cloudCovers = [];
    const visibilities = [];
    const pressures = [];
    const gustSpeeds = [];
    const windSpeeds = [];
    const precipitation = [];
    const hours = new Map();
    const periodSamples = {};
    let representativeCode = 0;
    let representativeSeverity = 0;

    for (const { entry, timestamp, time } of entries) {
      const temperature = finiteNumber(entry.temperature);
      const humidity = finiteNumber(entry.relative_humidity);
      const windSpeed = finiteNumber(entry.wind_speed);
      const gustSpeed = finiteNumber(entry.wind_gust_speed);
      const pressure = finiteNumber(entry.pressure_msl);
      const visibility = finiteNumber(entry.visibility);
      const cloudCover = finiteNumber(entry.cloud_cover);
      const rain = finiteNumber(entry.precipitation);
      const token = entry.condition === 'hail' ? 'hail' : entry.icon;
      const code = weatherCodeFromBrightSky(token, cloudCover);
      const severity = conditionSeverity(code);

      if (temperature !== null) temperatures.push(temperature);
      if (humidity !== null && humidity >= 0 && humidity <= 100) humidities.push(humidity);
      if (cloudCover !== null && cloudCover >= 0 && cloudCover <= 100) cloudCovers.push(cloudCover);
      if (windSpeed !== null && windSpeed >= 0) windSpeeds.push(windSpeed);
      if (gustSpeed !== null && gustSpeed >= 0) gustSpeeds.push(gustSpeed);
      if (pressure !== null && pressure > 0) pressures.push(pressure);
      if (visibility !== null && visibility >= 0) visibilities.push(visibility / 1000);
      if (rain !== null && rain >= 0) precipitation.push(rain);
      if (severity > representativeSeverity || severity === representativeSeverity &&
          conditionIntensity(code) > conditionIntensity(representativeCode)) {
        representativeSeverity = severity;
        representativeCode = code;
      }

      if (!coordinates) continue;
      const { phase } = solarPhase(timestamp, null, coordinates.latitude, coordinates.longitude);
      if (phase === 'unavailable') continue;
      const isDay = phase === 'day';
      const validCloudCover = cloudCover !== null && cloudCover >= 0 && cloudCover <= 100;
      if (temperature !== null && !hours.has(timestamp)) {
        const hourCloud = validCloudCover ? cloudCover : null;
        hours.set(timestamp, hourlyForecast({
          entry, timestamp, time, temperature, humidity, windSpeed, gustSpeed,
          pressure, visibility, cloudCover: hourCloud, isDay,
          code: weatherCodeFromBrightSky(token, hourCloud, null), token,
        }));
      }
      const period = periodSamples[isDay ? 'day' : 'night'] ||= {
        temperature: null, apparentTemperature: null, code: null, maxWindKph: null,
        conditionCount: 0, mixedConditions: false, cloudTotal: 0, cloudCount: 0,
        humidities: [], pressures: [], visibilities: [], gustSpeeds: [],
      };
      if (temperature !== null && (period.temperature === null ||
          (isDay ? temperature > period.temperature : temperature < period.temperature) ||
          temperature === period.temperature && period.apparentTemperature === null)) {
        period.temperature = temperature;
        period.apparentTemperature = hours.get(timestamp)?.feelslike_c ?? null;
      }
      if (humidity !== null && humidity >= 0 && humidity <= 100) period.humidities.push(humidity);
      if (pressure !== null && pressure > 0) period.pressures.push(pressure);
      if (visibility !== null && visibility >= 0) period.visibilities.push(visibility / 1000);
      if (gustSpeed !== null && gustSpeed >= 0) period.gustSpeeds.push(gustSpeed);
      if (validCloudCover) {
        period.cloudTotal += cloudCover;
        period.cloudCount += 1;
      }
      if (windSpeed !== null && windSpeed >= 0) period.maxWindKph = Math.max(period.maxWindKph ?? 0, windSpeed);
      if (!token && !validCloudCover) continue;
      period.conditionCount += 1;
      if (period.code !== null && period.code !== code) period.mixedConditions = true;
      if (period.code === null || severity > conditionSeverity(period.code) ||
        severity === conditionSeverity(period.code) && conditionIntensity(code) > conditionIntensity(period.code)) {
        period.code = code;
      }
    }

    if (!temperatures.length) {
      continue;
    }

    const maximum = values => Math.max(...values);
    const minimum = values => Math.min(...values);
    const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    const averageTemperature = average(temperatures);
    const totalPrecipitation = precipitation.reduce((sum, value) => sum + value, 0);
    const maxWindKph = windSpeeds.length ? maximum(windSpeeds) : null;
    const hourly = Array.from(hours.values()).sort((left, right) => left.appearanceTimeMs - right.appearanceTimeMs);
    const periods = {};
    for (const period of ['day', 'night']) {
      const forecast = periodForecast(periodSamples[period], period);
      if (forecast) {
        forecast.wind_degree = resolveForecastWindBearing(null, hourly, period);
        const periodHours = hourly.filter(hour => Boolean(hour.is_day) === (period === 'day'));
        const cloudSurfaceWind = aggregateForecastCloudWind(periodHours);
        if (cloudSurfaceWind) forecast.cloudSurfaceWind = cloudSurfaceWind;
        periods[period] = forecast;
      }
    }
    const cloudSurfaceWind = aggregateForecastCloudWind(hourly);

    forecastDays.push({
      date,
      date_epoch: Math.floor(Date.parse(`${date}T12:00:00Z`) / 1000),
      day: {
        maxtemp_c: round(maximum(temperatures)),
        maxtemp_f: celsiusToFahrenheit(maximum(temperatures)),
        mintemp_c: round(minimum(temperatures)),
        mintemp_f: celsiusToFahrenheit(minimum(temperatures)),
        avgtemp_c: round(averageTemperature),
        avgtemp_f: celsiusToFahrenheit(averageTemperature),
        maxwind_mph: maxWindKph === null ? null : kilometresToMiles(maxWindKph),
        maxwind_kph: maxWindKph === null ? null : round(maxWindKph),
        wind_degree: resolveForecastWindBearing(null, hourly),
        totalprecip_mm: round(totalPrecipitation),
        totalprecip_in: millimetresToInches(totalPrecipitation),
        totalsnow_cm: 0,
        ...forecastMeasurements({ humidities, pressures, visibilities, gustSpeeds }),
        avgcloud: cloudCovers.length ? round(average(cloudCovers)) : null,
        ...(cloudSurfaceWind ? { cloudSurfaceWind } : {}),
        daily_will_it_rain: totalPrecipitation > 0 ? 1 : 0,
        daily_chance_of_rain: totalPrecipitation > 0 ? 100 : 0,
        daily_will_it_snow: [71, 73, 75, 77, 85, 86].includes(representativeCode) ? 1 : 0,
        daily_chance_of_snow: [71, 73, 75, 77, 85, 86].includes(representativeCode) ? 100 : 0,
        weatherCode: representativeCode,
        condition: weatherApiCondition(representativeCode, 1),
        uv: 0,
        ...(Object.keys(periods).length ? { periods } : {}),
      },
      hour: hourly,
    });
  }

  return forecastDays;
}

function currentMetaToWeatherApi(meta) {
  const temperature = finiteNumber(meta.temperature) ?? 0;
  const apparentTemperature = finiteNumber(meta.apparentTemperature);
  const windSpeedKph = finiteNumber(meta.windSpeedKph);
  const direction = windBearing(meta.windDirection);
  const gustKph = finiteNumber(meta.gustKph);
  const visibilityMeters = finiteNumber(meta.visibilityMeters);
  const visibilityKm = visibilityMeters === null ? null : visibilityMeters / 1000;
  const pressureMsl = finiteNumber(meta.pressureMsl);
  const humidity = finiteNumber(meta.humidity);
  const precipitation = finiteNumber(meta.precipitation) ?? 0;
  const observedAt = Date.parse(meta.time || '') || Date.now();

  return {
    last_updated_epoch: Math.floor(observedAt / 1000),
    last_updated: formatDateParts(observedAt, meta.timezone).dateTime,
    temp_c: round(temperature),
    temp_f: celsiusToFahrenheit(temperature),
    is_day: Number(meta.isDay) === 0 ? 0 : 1,
    condition: {
      ...weatherApiCondition(meta.weatherCode, meta.isDay),
      ...(meta.skyProfile ? { skyProfile: meta.skyProfile } : {}),
    },
    wind_mph: windSpeedKph === null ? null : kilometresToMiles(windSpeedKph),
    wind_kph: windSpeedKph === null ? null : round(windSpeedKph),
    wind_degree: direction,
    wind_dir: windDirectionLabel(direction),
    pressure_mb: pressureMsl === null ? null : round(pressureMsl),
    pressure_in: pressureMsl === null ? null : hpaToInches(pressureMsl),
    precip_mm: round(precipitation),
    precip_in: millimetresToInches(precipitation),
    humidity: humidity === null ? null : Math.round(humidity),
    cloud: finiteNumber(meta.cloudCover) === null ? null : Math.round(meta.cloudCover),
    feelslike_c: apparentTemperature === null ? null : round(apparentTemperature),
    feelslike_f: apparentTemperature === null ? null : celsiusToFahrenheit(apparentTemperature),
    vis_km: visibilityKm === null ? null : round(visibilityKm),
    vis_miles: visibilityKm === null ? null : kilometresToMiles(visibilityKm),
    uv: 0,
    gust_mph: gustKph === null ? null : kilometresToMiles(gustKph),
    gust_kph: gustKph === null ? null : round(gustKph),
  };
}

function buildWeatherPayload(location, currentMeta, forecast, timeZone) {
  const now = Date.now();
  const local = formatDateParts(now, timeZone);
  const forecastDays = forecast.days;
  const forecastStatus = hasCompleteForecast(forecastDays, timeZone) ? 'complete'
    : forecastDays.length ? 'partial' : 'unavailable';

  return {
    location: {
      name: location.name || `${location.latitude.toFixed(2)}, ${location.longitude.toFixed(2)}`,
      region: location.region || '',
      country: location.country || '',
      country_code: location.countryCode || '',
      lat: location.latitude,
      lon: location.longitude,
      tz_id: timeZone,
      localtime_epoch: Math.floor(now / 1000),
      localtime: local.dateTime,
    },
    current: currentMetaToWeatherApi(currentMeta),
    forecast: { forecastday: forecastDays },
    forecastStatus,
    weatherMeta: {
      ...currentMeta,
      forecastProviderLabel: forecast.providerLabel,
      forecastAttributionUrl: forecast.attributionUrl,
      forecastUpdatedAt: forecast.updatedAt,
      forecastStatus,
    },
    provider: {
      current: currentMeta.providerLabel,
      forecast: forecast.providerLabel,
      attributionUrl: currentMeta.attributionUrl,
    },
    cached: false,
  };
}

async function fetchBrightSkyCurrent(coordinates, timeZone) {
  const url = new URL(BRIGHT_SKY_CURRENT_ENDPOINT);
  url.searchParams.set('lat', coordinates.latitude.toFixed(2));
  url.searchParams.set('lon', coordinates.longitude.toFixed(2));
  url.searchParams.set('tz', timeZone);
  url.searchParams.set('units', 'dwd');
  url.searchParams.set('max_dist', '50000');
  return fetchJson(url, 3800);
}

// Supplement the compiled record in parallel with the hourly forecast.
// station and satellite measure different boundaries, often at different times.
async function enrichObservation(meta, location, now, reports, wmsKey) {
  const field = meta.fieldSources.cloudCover;
  const cloudy = meta.weatherCode >= 1 && meta.weatherCode <= 3 && meta.cloudCover > 0;
  const [station, satellite, radar] = await Promise.all([
    cloudy ? loadStationClouds(field, now, reports) : null,
    cloudy && field?.wmoStationId && location.latitude >= 47 && location.latitude <= 55.8 &&
      location.longitude >= 5 && location.longitude <= 16
      ? loadRegisteredCloudSatellite(location, meta.isDay, now, PROVIDER_USER_AGENT, reports, wmsKey).catch(() => null) : null,
    loadRadarObservation(location, now),
  ]);
  if (radar) meta.radarObservation = radar;
  if (satellite) meta.satelliteClouds = satellite;
  if (station && Math.abs(station.totalPct - meta.cloudCover) <= 1) meta.cloudObservation = station;
  applySkyProfile(meta);
}

function applySkyProfile(meta) {
  const { satelliteClouds: satellite, cloudObservation: station } = meta;
  const cloudy = meta.weatherCode >= 1 && meta.weatherCode <= 3 && meta.cloudCover > 0;
  // Keep the station's sky fraction. One satellite pixel can disagree with the
  // station or describe a different layer, so never infer a percentage from it.
  const top = satellite?.top;
  const type = satellite?.type;
  const coincident = sample => sample && Math.abs(Date.parse(sample.time) - meta.observedAt) <= 20 * 60_000;
  const pixel = coincident(satellite?.pixel) ? satellite.pixel : null;
  const mask = coincident(satellite?.mask) ? satellite.mask : null;
  const localTop = pixel?.topMeters;
  // A local gap can lighten a high deck, but never cancels rain or sets the
  // station's sky fraction to zero. Prefer the newer overhead mask.
  const overhead = mask && (!pixel || Date.parse(mask.time) >= Date.parse(pixel.time)) ? mask : pixel;
  const lowTop = (coincident(top) && top.topKm < 5) || (Number.isFinite(localTop) && localTop < 5000);
  const tau = overhead?.cloudy === false ? null : pixel?.opticalThickness;
  if (lowTop || !cloudy) return;
  // A thin column with a high satellite top can fill in for missing SYNOP.
  // Never infer that lower layers are absent solely from a high cloud top.
  const thinColumn = localTop >= 6000 && tau > 0 && tau <= 1;
  if (station ? station.baseMeters >= 6000 : thinColumn) {
    // A clear local pixel is not a measured cloud. Keep the station's
    // high cloud signature, without assigning optical depth to it.
    const thin = tau > 0 ? tau <= 1 : overhead?.cloudy === false || (coincident(type) && type.thinIceSignal);
    meta.skyProfile = thin ? 'thin-high' : 'high';
    if (tau > 0) meta.skyOpticalThickness = tau;
  }
}

async function currentObservation(location, timeZone, reports, wmsKey) {
  const payload = await fetchBrightSkyCurrent(location, timeZone);
  const now = Date.now();
  const meta = normalizeBrightSkyCurrent(payload, location, timeZone, now);
  if (meta && Number.isInteger(payload.weather.source_id)) {
    await enrichObservation(meta, location, now, reports, wmsKey);
  }
  return meta;
}

async function fetchBrightSkyForecast(coordinates, timeZone) {
  const url = new URL(BRIGHT_SKY_FORECAST_ENDPOINT);
  const today = forecastTargetDates(timeZone)[0];
  url.searchParams.set('lat', coordinates.latitude.toFixed(2));
  url.searchParams.set('lon', coordinates.longitude.toFixed(2));
  url.searchParams.set('date', today);
  url.searchParams.set('last_date', addCalendarDays(today, FORECAST_WINDOW_DAYS));
  url.searchParams.set('tz', timeZone);
  url.searchParams.set('units', 'dwd');
  url.searchParams.set('max_dist', '50000');
  return fetchJson(url, BRIGHT_SKY_FORECAST_TIMEOUT_MS);
}

// Recheck source timestamps on cache hits. Downloads never renew a reading.
const TARGET_MS = 15 * 60_000;
const CURRENT_WINDOW_MS = 30 * 60_000;

function ageOf(meta, now) {
  const time = Date.parse(meta?.time);
  return Number.isFinite(time) ? Math.max(0, now - time) : Infinity;
}

function sourceStatus(meta, now) {
  const age = ageOf(meta, now);
  return age <= TARGET_MS ? 'recent' : age <= CURRENT_WINDOW_MS ? 'current' : 'delayed';
}

function usableReading(meta, now) {
  const timestamp = currentTimestamp(meta?.time, now);
  if (timestamp === null) return false;
  return meta.source === 'dwd-bright-sky' ||
    (meta.source === 'dwd-mosmix' && timestamp === Math.floor(now / 3_600_000) * 3_600_000);
}

function apiResponse(payload, { status = 200, cacheStatus = 'MISS', method = 'GET' } = {}) {
  const now = Date.now();
  const statusOfReading = sourceStatus(payload.weatherMeta, now);
  const meta = { ...payload.weatherMeta, freshness: statusOfReading };
  const body = { ...payload, weatherMeta: meta };
  const expiresAt = meta.source === 'dwd-mosmix' ? meta.validAt + 3_600_000
    : Date.parse(meta.time) + (statusOfReading === 'recent' ? TARGET_MS : CURRENT_WINDOW_MS);
  let maxAge = Math.max(0, Math.min(CLIENT_CACHE_TTL_SECONDS, Math.floor((expiresAt - now) / 1000)));
  // The cache age of the forecast does not tell us when any individual
  // satellite image was taken. Keep independent products and their own clocks.
  if (meta.satelliteClouds) {
    const fresh = {};
    let expired = false;
    for (const [layer, sample] of Object.entries(meta.satelliteClouds)) {
      if (!sample) continue;
      const age = now - Date.parse(sample.time);
      if (!(age >= 0 && age <= CLOUD_FRAME_MAX_AGE_MS)) {
        expired = true;
        continue;
      }
      fresh[layer] = sample;
      maxAge = Math.min(maxAge, Math.floor((CLOUD_FRAME_MAX_AGE_MS - age) / 1000));
    }
    if (expired) {
      if (Object.keys(fresh).length) meta.satelliteClouds = fresh;
      else delete meta.satelliteClouds;
      delete meta.skyProfile;
      delete meta.skyOpticalThickness;
      applySkyProfile(meta);
      if (body.current?.condition) {
        const condition = { ...body.current.condition };
        if (meta.skyProfile) condition.skyProfile = meta.skyProfile;
        else delete condition.skyProfile;
        body.current = { ...body.current, condition };
      }
    }
  }
  return new Response(method === 'HEAD' ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': payload.forecastStatus === 'complete' && statusOfReading !== 'delayed' && cacheStatus !== 'RESERVE'
        ? 'private, max-age=' + maxAge + ', must-revalidate' : 'no-store',
      'X-Weather-Freshness': statusOfReading,
      'X-Content-Type-Options': 'nosniff',
      'X-Weather-Cache': cacheStatus,
      Vary: 'Accept-Language',
    },
  });
}

function getDefaultCache() {
  return typeof caches !== 'undefined' ? caches.default : null;
}

async function readCachedPayload(cache, cacheKey) {
  if (!cache) return null;
  try {
    const response = await cache.match(cacheKey);
    return response ? await response.json() : null;
  } catch {
    return null;
  }
}

function storeCachedPayload(context, cache, cacheKey, payload, ttl = WEATHER_CACHE_TTL_SECONDS) {
  if (!cache) return;
  const cacheResponse = new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `max-age=${ttl}`,
    },
  });
  // Cache availability must not invalidate an otherwise successful provider response.
  const operation = Promise.resolve().then(() => cache.put(cacheKey, cacheResponse)).catch(() => {});
  if (typeof context?.waitUntil === 'function') {
    context.waitUntil(operation);
  }
  return operation;
}

export async function onRequest(context) {
  const { request } = context;
  const corsOrigin = getPublicReadCorsOrigin(request);
  const respond = response => applyCorsResponseHeaders(response, corsOrigin);

  if (!['GET', 'HEAD'].includes(request.method)) {
    return respond(jsonResponse({ error: 'Method not allowed' }, 405));
  }

  const url = new URL(request.url);
  // The guest preview serves the same local-only weather contract for all lookups.
  if (url.searchParams.get('lookup') === 'landscape') {
    const point = parseWeatherCoordinates(url.searchParams.get('latitude'), url.searchParams.get('longitude'));
    return servePlaceView(context, point && { latitude: round(point.latitude, 2), longitude: round(point.longitude, 2) });
  }
  if (url.searchParams.get('lookup') === 'places') return searchPlaces(context);
  if (url.searchParams.get('lookup') === 'reverse') return reversePlace(context);
  const language = normalizeLanguage(
    url.searchParams.get('lang') || request.headers.get('Accept-Language')
  );
  let timeZone = normalizeTimeZone(url.searchParams.get('timezone'));
  const rateLimitOptions = { route: 'weather-current', limit: 24, windowSec: 60 };
  let rateLimitChecked = false;
  let location = parseWeatherCoordinates(
    url.searchParams.get('latitude'),
    url.searchParams.get('longitude')
  );

  if (!location) {
    const locationQuery = String(url.searchParams.get('location') || '').trim();
    location = parseWeatherLocation(locationQuery);
    if (!location && locationQuery && locationQuery.length <= 160) {
      // Limit named searches before loading GeoNames.
      const rateLimitResponse = await enforceRateLimit(request, rateLimitOptions).catch(() => null);
      if (rateLimitResponse) {
        return respond(rateLimitResponse);
      }
      rateLimitChecked = true;
      const matches = await findPlaces(context, locationQuery, language).catch(() => []);
      location = matches[0];
      timeZone = normalizeTimeZone(location?.timezone) ?? timeZone;
    }
  }

  if (!location) {
    return respond(jsonResponse({ error: 'Valid coordinates or location are required' }, 400));
  }

  // Use one coarse position for the local index, cache and every weather provider.
  location = { ...location, latitude: round(location.latitude, 2), longitude: round(location.longitude, 2) };
  if (!timeZone) {
    if (!rateLimitChecked) {
      const rateLimitResponse = await enforceRateLimit(request, rateLimitOptions).catch(() => null);
      if (rateLimitResponse) return respond(rateLimitResponse);
      rateLimitChecked = true;
    }
    const nearest = await nearestPlace(context, location, language).catch(() => null);
    timeZone = normalizeTimeZone(nearest?.timezone);
    if (!timeZone) return respond(jsonResponse({ error: 'Location time zone is temporarily unavailable' }, 503));
    location = { ...nearest, ...location };
  }
  const cache = getDefaultCache();
  const cacheKey = new Request(
    `https://weather-cache.hundesalon-nika.internal/v18/${location.latitude.toFixed(2)}/${location.longitude.toFixed(2)}/${encodeURIComponent(timeZone)}/${language}`
  );
  const cachedPayload = await readCachedPayload(cache, cacheKey);
  const checkedAt = Date.now();
  const cachedMeta = cachedPayload?.weatherMeta;
  const checkedAge = checkedAt - cachedMeta?.fetchedAt;
  const usable = checkedAge >= 0 && checkedAge <= CURRENT_WINDOW_MS &&
    cachedPayload?.forecastStatus === 'complete' && cachedPayload.provider?.forecast === 'DWD via Bright Sky' &&
    hasCompleteForecast(cachedPayload.forecast?.forecastday, timeZone) && usableReading(cachedMeta, checkedAt);
  if (usable && checkedAge < WEATHER_CACHE_TTL_SECONDS * 1000 &&
      sourceStatus(cachedMeta, checkedAt) === sourceStatus(cachedMeta, checkedAt - checkedAge)) {
    return respond(apiResponse({ ...cachedPayload, cached: true }, { cacheStatus: 'HIT', method: request.method }));
  }

  if (!rateLimitChecked) {
    const rateLimitResponse = await enforceRateLimit(request, rateLimitOptions).catch(() => null);
    if (rateLimitResponse) {
      return respond(rateLimitResponse);
    }
  }

  const [station, hourly, wind] = await Promise.all([
    currentObservation(location, timeZone, cache && {
      read: key => readCachedPayload(cache, key),
      write: (key, report, ttl) => storeCachedPayload(context, cache, key, report, ttl),
    }, context.env?.KNMI_WMS_API_KEY).catch(() => null),
    fetchBrightSkyForecast(location, timeZone).catch(() => null),
    loadCloudWindTimeline(context, location),
  ]);
  const nowMs = Date.now();
  const observed = usableReading(station, nowMs) ? station : null;
  // A short outage may use a complete recent station report. Never renew its time.
  if (usable && usableReading(cachedMeta, nowMs) && ageOf(cachedMeta, nowMs) <= CURRENT_WINDOW_MS &&
      hasCompleteForecast(cachedPayload.forecast.forecastday, timeZone) &&
      (!observed || (cachedMeta.source === 'dwd-bright-sky' && ageOf(observed, nowMs) > CURRENT_WINDOW_MS))) {
    return respond(apiResponse({ ...cachedPayload, cached: true, reserve: true },
      { cacheStatus: 'RESERVE', method: request.method }));
  }
  const currentMeta = observed || currentForecast(hourly, location, timeZone, nowMs);
  if (!currentMeta) {
    return respond(jsonResponse({ error: 'Weather data temporarily unavailable' }, 502));
  }

  const days = buildBrightSkyForecastDays(hourly, timeZone, currentMeta);
  const forecast = {
    days,
    providerLabel: days.length ? 'DWD via Bright Sky' : null,
    attributionUrl: days.length ? 'https://brightsky.dev/' : null,
    updatedAt: null,
  };
  const payload = attachCloudWind(buildWeatherPayload(location, currentMeta, forecast, timeZone), wind);
  if (payload.forecastStatus === 'complete') {
    const ttl = Math.max(WEATHER_CACHE_TTL_SECONDS, Math.floor((CURRENT_WINDOW_MS - ageOf(currentMeta, nowMs)) / 1000));
    storeCachedPayload(context, cache, cacheKey, payload, ttl);
  }
  return respond(apiResponse(payload, { method: request.method }));
}
