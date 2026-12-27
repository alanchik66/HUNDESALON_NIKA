const cloudAppearanceUrl = new URL('../../assets/js/weather-cloud-motion.js', import.meta.url);
cloudAppearanceUrl.search = new URL(import.meta.url).search;
const precipitationMotionUrl = new URL('../../assets/js/weather-precipitation-motion.js', import.meta.url);
precipitationMotionUrl.search = cloudAppearanceUrl.search;
const waterUrl = new URL('../../assets/js/weather-water-optics.js', import.meta.url);
waterUrl.search = new URL(import.meta.url).search;
const [{ paintWaterSprite, mountWaterField, supportsWaterField }, { drawHailstone, paintSnowflake, dryFlakes, wetFlakes, snowTumble, blizzardFlakes, blizzardGrainSize, sampleSnowGust, blizzardVisual, prepareSnowGusts, loadSnowfield, samplePrecipitationVelocity, hailParticleDiameter, hailScreenDiameter,
  normalizePrecipitationBearing, normalizePrecipitationWind, precipitationFallTrack, projectPrecipitationTrack,
  precipitationTerminalMps, rainExposureSeconds, reducedRainSpeedRatio, resolveForecastWindBearing: forecastWindBearing, rainDensityTier, snowPrecipitationProfile, hailSizeMm }] =
  await Promise.all([import(waterUrl.href), import(precipitationMotionUrl.href)]);
let resolveCloudAppearance, cloudMixingSpeed;
// Cloud enhancement must neither block current weather nor disable its static recovery.
const cloudMotionReady = import(cloudAppearanceUrl.href).then(module => {
  resolveCloudAppearance = module.resolveCloudAppearance;
  cloudMixingSpeed = module.cloudMixingSpeed;
  return module;
}).catch(() => null);
const solarClockUrl = new URL('../../assets/js/weather-solar-time.js', import.meta.url);
solarClockUrl.search = new URL(import.meta.url).search;
let resolveSolarPhase;
let cloudAstronomy;
// Weather text/recovery must not wait for optional celestial-clock loading.
export const weatherSceneSolarReady = import(solarClockUrl.href).then(module => {
  cloudAstronomy = module;
  resolveSolarPhase = module.solarPhase; return true;
}).catch(() => false);

export const WEATHER_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const SATELLITE_MAX_AGE_MS = 30 * 60_000;

// A valid station record (or an offline forecast) can outlive individual scans.
export function currentSatelliteFrames(weather, now) {
  const meta = weather?.weatherMeta;
  const frames = meta?.satelliteClouds;
  if (!frames) return weather;
  const entries = Object.entries(frames);
  const fresh = entries.filter(([, frame]) => {
    if (!frame) return false;
    const age = now - Date.parse(frame.time);
    return age >= 0 && age <= SATELLITE_MAX_AGE_MS;
  });
  if (fresh.length === entries.filter(([, frame]) => frame).length) return weather;
  const updated = { ...meta };
  if (fresh.length) updated.satelliteClouds = Object.fromEntries(fresh);
  else delete updated.satelliteClouds;
  const result = { ...weather, weatherMeta: updated };
  if (!updated.satelliteClouds?.pixel) {
    delete updated.skyOpticalThickness;
    delete updated.skyProfile;
    if (weather.current?.condition?.skyProfile) {
      result.current = { ...weather.current, condition: { ...weather.current.condition } };
      delete result.current.condition.skyProfile;
    }
  }
  return result;
}

const WIND_SECTORS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
const WIND_DIRECTION_COPY = {
  de: {
    short: ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'],
    names: ['Nordwind', 'Nordostwind', 'Ostwind', 'Südostwind', 'Südwind', 'Südwestwind', 'Westwind', 'Nordwestwind'],
    calm: 'Windstill', unavailable: 'Windrichtung unbekannt',
  },
  en: {
    short: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    names: ['North wind', 'Northeast wind', 'East wind', 'Southeast wind', 'South wind', 'Southwest wind', 'West wind', 'Northwest wind'],
    calm: 'Calm', unavailable: 'Wind direction unavailable',
  },
  ru: {
    short: ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'],
    names: ['Северный ветер', 'Северо-восточный ветер', 'Восточный ветер', 'Юго-восточный ветер', 'Южный ветер', 'Юго-западный ветер', 'Западный ветер', 'Северо-западный ветер'],
    calm: 'Штиль', unavailable: 'Направление ветра неизвестно',
  },
  uk: {
    short: ['Пн', 'ПнСх', 'Сх', 'ПдСх', 'Пд', 'ПдЗх', 'Зх', 'ПнЗх'],
    names: ['Північний вітер', 'Північно-східний вітер', 'Східний вітер', 'Південно-східний вітер', 'Південний вітер', 'Південно-західний вітер', 'Західний вітер', 'Північно-західний вітер'],
    calm: 'Штиль', unavailable: 'Напрямок вітру невідомий',
  },
};

export function describeWeatherWind(current, locale) {
  const copy = Object.hasOwn(WIND_DIRECTION_COPY, locale) ? WIND_DIRECTION_COPY[locale] : WIND_DIRECTION_COPY.en;
  const speed = hourlyNumber(current?.wind_kph) ?? hourlyNumber(current?.wind_mph);
  if (speed === 0) return { sector: 'calm', short: copy.calm, label: copy.calm };
  const bearing = normalizePrecipitationBearing(current?.wind_degree);
  if (bearing === null) return { sector: 'unavailable', short: '—', label: copy.unavailable };
  const index = Math.round(bearing / 45) % WIND_SECTORS.length;
  return { sector: WIND_SECTORS[index], short: copy.short[index], label: copy.names[index], bearing };
}

const windNeedleMotion = new WeakMap();

function updateWeatherWindNeedle(node, bearing) {
  if (!node) return;
  const previous = windNeedleMotion.get(node);
  if (previous?.bearing === bearing) return;

  const state = { bearing };
  windNeedleMotion.set(node, state);
  if (!previous) return;

  const progress = previous.animation?.effect?.getComputedTiming().progress;
  const visibleBearing = previous.bearing + (Number.isFinite(progress) ? previous.offset * (1 - progress) : 0);
  previous.animation?.cancel();
  const offset = ((visibleBearing - bearing + 540) % 360) - 180;
  const reducedMotion = node.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!offset || reducedMotion || typeof node.animate !== 'function') return;

  state.offset = offset;
  state.animation = node.animate([
    { transform: `rotate(${offset}deg)` },
    { transform: 'rotate(0deg)' },
  ], { duration: 420, easing: 'ease-out' });
}

export function renderWeatherWindReading({ jsx, jsxs }, wind, speed, expanded = false) {
  const hasBearing = wind.bearing !== undefined;
  return jsxs('span', {
    className: 'weather-wind-reading' + (expanded ? ' weather-wind-reading--expanded' : ''),
    children: [
      jsx('span', { className: 'weather-wind-reading__speed', children: speed }),
      jsxs('span', {
        className: 'weather-wind-compass',
        'data-weather-wind-compass': wind.sector,
        'data-weather-wind-bearing': wind.bearing,
        role: 'img', 'aria-label': wind.label,
        title: hasBearing ? `${wind.label} · ${Number(wind.bearing.toFixed(1))}°` : wind.label,
        children: [
          jsxs('svg', {
            className: 'weather-wind-compass__dial', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false',
            children: [
              jsx('circle', { cx: 12, cy: 12, r: 11.2, fill: '#2d2216', stroke: '#dcb979', strokeWidth: .7 }),
              jsx('circle', { cx: 12, cy: 12, r: 9.8, fill: '#171c19', stroke: '#85643d', strokeWidth: .55 }),
              jsx('path', { d: 'M12 4.65l1.2 5.04 4-2.89-2.89 4L19.35 12l-5.04 1.2 2.89 4-4-2.89L12 19.35l-1.2-5.04-4 2.89 2.89-4L4.65 12l5.04-1.2-2.89-4 4 2.89Z', fill: '#422f1b', stroke: '#a3804a', strokeWidth: .38 }),
              jsx('path', { d: 'M12 2.7v1.8m0 15v1.8M2.7 12h1.8m15 0h1.8M5.6 5.6l.82.82m11.16 11.16.82.82m0-12.8-.82.82M6.42 17.58l-.82.82', fill: 'none', stroke: '#d4b784', strokeWidth: .58, strokeLinecap: 'round' }),
              jsx('path', { d: 'M11 3.85 12 2.55l1 1.3', fill: 'none', stroke: '#ffe5ae', strokeWidth: .65, strokeLinecap: 'round', strokeLinejoin: 'round' }),
              jsx('path', { className: 'weather-wind-compass__glint', d: 'M3.55 5.5a10.65 10.65 0 0 1 11.1-3.85', fill: 'none', stroke: '#fff3d3', strokeWidth: .72, strokeLinecap: 'round' }),
              hasBearing ? jsxs('g', {
                className: 'weather-wind-compass__needle', transform: `rotate(${wind.bearing} 12 12)`,
                children: jsxs('g', {
                  className: 'weather-wind-compass__needle-motion',
                  ref: node => updateWeatherWindNeedle(node, wind.bearing),
                  children: [
                    jsx('path', { d: 'M9.3 12 12 19.15 14.7 12Z', fill: '#ccaa68', stroke: '#8b6539', strokeWidth: .52 }),
                    jsx('path', { d: 'M12 19.15V12h2.7Z', fill: '#73502d' }),
                    jsx('path', { d: 'M12 4.25 14.7 12H9.3Z', fill: '#DD0311', fillOpacity: .78, stroke: '#e5b475', strokeWidth: .48, strokeLinejoin: 'round' }),
                    jsx('path', { d: 'M12 4.75V12H9.5Z', fill: '#DD0311', fillOpacity: .46 }),
                    jsx('path', { d: 'M12 5.6v5.3', stroke: '#ffd0be', strokeOpacity: .48, strokeWidth: .4, strokeLinecap: 'round' }),
                    jsx('circle', { cx: 12, cy: 12, r: 1.1, fill: '#ffe5af', stroke: '#754e2b', strokeWidth: .35 }),
                  ],
                }),
              }) : wind.sector === 'calm'
                ? jsx('circle', { cx: 12, cy: 12, r: 2, fill: '#ffe1a0' })
                : jsx('path', { d: 'M9.5 12h5', stroke: '#c4a66c', strokeWidth: 1.3, strokeLinecap: 'round' }),
            ],
          }),
          jsx('span', {
            className: 'weather-wind-compass__direction', 'aria-hidden': 'true',
            children: expanded && wind.sector !== 'unavailable' ? wind.label : wind.short,
          }),
        ],
      }),
    ],
  });
}

const WEATHER_HOUR_COPY = {
  de: { title: 'Stündliche Vorhersage', today: 'Heute', now: 'Jetzt', previous: 'Vorherige Prognosezeit', next: 'Nächste Prognosezeit', unavailable: 'Keine Stundenprognose für diesen Tag.' },
  en: { title: 'Hourly forecast', today: 'Today', now: 'Now', previous: 'Previous forecast time', next: 'Next forecast time', unavailable: 'No hourly forecast for this day.' },
  ru: { title: 'Почасовой прогноз', today: 'Сегодня', now: 'Сейчас', previous: 'Предыдущее время прогноза', next: 'Следующее время прогноза', unavailable: 'Для этого дня нет почасового прогноза.' },
  uk: { title: 'Погодинний прогноз', today: 'Сьогодні', now: 'Зараз', previous: 'Попередній час прогнозу', next: 'Наступний час прогнозу', unavailable: 'На цей день немає погодинного прогнозу.' },
};

export function forecastHourUnavailableLabel(locale) {
  return (Object.hasOwn(WEATHER_HOUR_COPY, locale) ? WEATHER_HOUR_COPY[locale] : WEATHER_HOUR_COPY.en).unavailable;
}

const WEATHER_HOUR_ICON_SIZE = 32;

const WEATHER_HOUR_RULER_STYLES = `
.weather-hour-ruler {
  --hour-slot-width: clamp(50px, 14vw, 62px);
  --hour-icon-size: ${WEATHER_HOUR_ICON_SIZE}px;
  --hour-track-height: clamp(44px, var(--view-gap, 84px) - 23px, 60px);
  --hour-fold: 220ms cubic-bezier(.22, .72, .24, 1);
  min-width: 0;
  flex: none;
  margin: 0 4px;
  border-radius: 15px;
  background: var(--weather-control-glass, rgb(5 22 27 / 35%));
  -webkit-backdrop-filter: var(--weather-control-filter, blur(.8px));
  backdrop-filter: var(--weather-control-filter, blur(.8px));
  text-shadow: 0 1px 3px rgb(0 0 0 / 80%);
  color: #f3e5c4;
  font-variant-numeric: tabular-nums;
}

.weather-hour-ruler__header {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-inline: 4px;
  line-height: 1.15;
}

.weather-hour-ruler__navigation {
  display: contents;
}

/* Only the reveal changes height. The header and scrollable row keep
   their geometry, including the snap offset of the selected hour. */
.weather-hour-ruler__details {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 44px;
  grid-template-rows: var(--hour-track-height);
  align-content: start;
  align-items: center;
  overflow: hidden;
  height: var(--hour-track-height);
  transition: height var(--hour-fold), opacity var(--hour-fold);
}

.weather-hour-ruler[data-collapsed] .weather-hour-ruler__details {
  height: 0;
  opacity: 0;
}

.weather-hour-ruler__heading {
  flex: 1;
  min-width: 0;
  margin: 0;
  color: #f4e3ba;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.025em;
}

.weather-hour-ruler__toggle {
  display: flex;
  box-sizing: border-box;
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  min-height: 34px;
  align-items: center;
  gap: 6px;
  padding: 0 6px;
  border: 0;
  white-space: nowrap;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.weather-hour-ruler__toggle,
.weather-hour-ruler__button[data-hour-reset] {
  position: relative;
}

/* Grow the touch area upwards, away from the hourly buttons. */
.weather-hour-ruler__toggle::before,
.weather-hour-ruler__button[data-hour-reset]::before {
  content: '';
  position: absolute;
  inset: -10px 0 0;
}

.weather-hour-ruler__toggle > img {
  display: block;
  flex: none;
  transform: rotate(-90deg);
  transition: transform var(--hour-fold);
}

.weather-hour-ruler__toggle[aria-expanded='true'] > img {
  transform: rotate(0deg);
}

.weather-hour-ruler__toggle:hover {
  background: rgb(236 211 151 / 9%);
}

.weather-hour-ruler__day {
  font-weight: 500;
  font-size: 10px;
  color: #dbd9cc;
  white-space: nowrap;
}

/* The hero already shows the full date and the chosen reading. Keep the
   announcement for users navigating between hours by keyboard or touch. */
.weather-hour-ruler__summary {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.weather-hour-ruler__button {
  flex: 0 0 auto;
  min-width: 44px;
  min-height: 24px;
  padding: 0 5px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  box-shadow: none;
  color: #efdbac;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

.weather-hour-ruler__button[data-hour-reset] {
  min-height: 34px;
  margin-inline-start: auto;
  padding-inline: 8px;
  font-weight: 600;
  color: #ffe6af;
}

.weather-hour-ruler__button[data-hour-adjust] {
  display: grid;
  place-items: center;
  min-height: 44px;
  padding: 0;
  background: transparent;
}

.weather-hour-ruler__button[data-hour-adjust='previous'] {
  grid-area: 1 / 1;
  --arrow-rotate: rotate(90deg);
}

.weather-hour-ruler__button[data-hour-adjust='next'] {
  grid-area: 1 / 3;
  --arrow-rotate: rotate(-90deg);
}

.weather-hour-ruler__arrow {
  inline-size: 19px;
  block-size: 19px;
  background: url('/assets/images/icons/chevron-down.png') center / contain no-repeat;
  transform: var(--arrow-rotate);
  filter: drop-shadow(0 1px 3px rgb(34 206 146 / 38%));
}

.weather-hour-ruler__button[data-hour-adjust]:not(:disabled) .weather-hour-ruler__arrow {
  animation: siteArrowDirectionalBounce 2.35s ease-in-out infinite;
}

.weather-hour-ruler__button:disabled {
  opacity: 0.32;
  cursor: default;
}

.weather-hour-ruler__button[data-hour-reset]:hover {
  color: #fff3cd;
  text-decoration: underline;
}

@media (prefers-reduced-motion: reduce) {
  .weather-hour-ruler__toggle > img,
  .weather-hour-ruler__details {
    transition: none;
  }
  .weather-hour-ruler__button[data-hour-adjust]:not(:disabled) .weather-hour-ruler__arrow {
    animation: none;
  }
}

.weather-hour-ruler__viewport {
  grid-area: 1 / 2;
  min-width: 0;
  overflow: auto hidden;
  overscroll-behavior-inline: contain;
  scrollbar-width: none;
  scroll-snap-type: x mandatory;
  user-select: none;
  -webkit-user-select: none;
}

.weather-hour-ruler__viewport[data-dragging] {
  scroll-snap-type: none;
}
.weather-hour-ruler__viewport[data-dragging] button {
  cursor: grabbing;
}
.weather-hour-ruler__track img {
  pointer-events: none;
  -webkit-user-drag: none;
}

.weather-hour-ruler__viewport::-webkit-scrollbar {
  display: none;
}

.weather-hour-ruler__track {
  display: flex;
  box-sizing: content-box;
  width: max-content;
  margin-inline: auto;
}

.weather-hour-ruler__hour {
  display: grid;
  grid-template-rows: 1fr min(var(--hour-icon-size), var(--hour-track-height) - 25px) 1fr;
  place-items: center;
  position: relative;
  flex: 0 0 var(--hour-slot-width);
  box-sizing: border-box;
  width: var(--hour-slot-width);
  height: var(--hour-track-height);
  margin: 0;
  padding: 0;
  -webkit-appearance: none;
  appearance: none;
  border: 0;
  background: transparent;
  box-shadow: none;
  color: #e9dcbf;
  font: inherit;
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
  scroll-snap-align: center;
  cursor: pointer;
}

.weather-hour-ruler__hour:is(:focus-visible, [aria-pressed='true']) .weather-hour-ruler__time {
  color: #ffe2a0;
  text-shadow: 0 0 8px rgb(246 195 104 / 45%), 0 1px 2px #091212;
}
@media (hover: hover) {
  .weather-hour-ruler__hour:hover {
    color: #ffe2a0;
  }
}

.weather-hour-ruler button {
  -webkit-tap-highlight-color: transparent;
  outline: none;
  text-shadow: inherit;
}

.weather-hour-ruler__toggle:focus-visible,
.weather-hour-ruler__button:focus-visible,
.weather-hour-ruler__hour:focus-visible .weather-hour-ruler__time {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.weather-hour-ruler__button:focus-visible .weather-hour-ruler__arrow {
  filter: brightness(1.6) drop-shadow(0 0 3px #ffd884);
}

.weather-hour-ruler__time {
  grid-row: 3;
  align-self: start;
  font-weight: 650;
}

.weather-hour-ruler__illustration,
.weather-hour-ruler__illustration img {
  display: block;
  inline-size: var(--hour-icon-size);
  block-size: var(--hour-icon-size);
  pointer-events: none;
}

.weather-hour-ruler__illustration {
  grid-row: 2;
  position: relative;
}

.weather-hour-ruler__illustration[data-hour-edge-hidden] {
  visibility: hidden;
}

.weather-hour-ruler__icon-live {
  position: absolute;
  inset: 0;
}

.weather-hour-ruler__illustration[data-hour-motion-ready] > img {
  visibility: hidden;
}

/* Scale the whole 32px illustration, including the animated precipitation. */
@media (max-height: 799px) {
  .weather-hour-ruler__illustration { transform: scale(.8); }
}
@media (max-height: 739px) {
  .weather-hour-ruler__illustration { transform: scale(.625); }
}
@media (max-width: 389px) {
  /* If reset and date cannot share one line, keep both inside the same
     34px header. The chevron stays centred on the whole touch target. */
  .weather-hour-ruler__toggle {
    flex-wrap: wrap;
    row-gap: 0;
    align-content: center;
    padding-inline: 26px 2px;
  }
  .weather-hour-ruler__toggle > img {
    position: absolute;
    inset-inline-start: 4px;
    top: calc(50% - 8px);
  }
}

.weather-hour-ruler__temperature {
  grid-row: 1;
  color: #ece9dc;
  font-size: 11px;
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .weather-hour-ruler {
    background: #10251c;
  }
}
`;

function formatWeatherHours(entries, locale, timeZone) {
  const createFormats = zone => ({
    time: new Intl.DateTimeFormat(locale, { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    date: new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }),
    fullDate: new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' }),
    offset: new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'short' }),
  });
  let formats;
  try {
    if (timeZone) formats = createFormats(timeZone);
  } catch {
    // Unknown zone: use the weather provider's wall time where available.
  }
  const utc = createFormats('UTC');
  const hours = entries.filter(entry => Number.isFinite(entry?.timeMs)).map(entry => {
    const instant = new Date(entry.timeMs);
    const wallTime = /(?:^|[T ])(\d{2}:\d{2})/.exec(entry.time || '')?.[1];
    const civilDate = /^\d{4}-\d{2}-\d{2}$/.test(entry.date || '') ? new Date(entry.date + 'T12:00:00Z') : instant;
    const timeLabel = formats?.time.format(instant) || wallTime || utc.time.format(instant);
    const dateLabel = formats?.date.format(instant) || utc.date.format(civilDate);
    const fullDateLabel = formats?.fullDate.format(instant) || utc.fullDate.format(civilDate);
    const offsetLabel = formats?.offset.formatToParts(instant).find(part => part.type === 'timeZoneName')?.value;
    const temperature = Number.isFinite(entry.temp_c) ? Math.round(entry.temp_c) + '°' : '—';
    return { entry, timeLabel, dateLabel, fullDateLabel, offsetLabel, temperature };
  });
  return hours.map((hour, index) => {
    const repeatedWallTime = [hours[index - 1], hours[index + 1]].some(other =>
      other?.entry.date === hour.entry.date && other?.timeLabel === hour.timeLabel);
    const dateChip = hours[index - 1]?.entry.date !== hour.entry.date && hour.entry.date ? hour.dateLabel : '';
    const timeSummary = [hour.fullDateLabel, hour.timeLabel, repeatedWallTime && hour.offsetLabel, hour.temperature]
      .filter(Boolean).join(', ');
    return { ...hour, dateChip: repeatedWallTime && hour.offsetLabel ? hour.offsetLabel : dateChip, timeSummary };
  });
}

function findWeatherHourIndex(hours, timeMs) {
  if (!Number.isFinite(timeMs)) return 0;
  let bestIndex = 0;
  for (let index = 1; index < hours.length; index += 1) {
    if (Math.abs(hours[index].entry.timeMs - timeMs) < Math.abs(hours[bestIndex].entry.timeMs - timeMs)) bestIndex = index;
  }
  return bestIndex;
}

function hourlyPrecipitationRate(hour) {
  const rate = hourlyNumber(hour?.precipitationRateMmPerHour);
  if (rate !== null) return rate;
  // A raw hourly amount is usable only if it does not span a longer or shorter period.
  const interval = hour?.precipitationIntervalSeconds;
  return interval == null || hourlyNumber(interval) === 3600 ? hourlyNumber(hour?.precip_mm) : null;
}

export function weatherHourIcon(hour) {
  const providerCode = hourlyNumber(hour?.weatherCode);
  const conditionCode = hourlyNumber(hour?.condition?.code);
  const night = hourlyNumber(hour?.is_day) === 0;
  let weather = resolveForecastTileWeather({ available: true, day: hour });
  if ([95, 96, 97, 99].includes(providerCode)) weather = 'storm';
  else if ([68, 69].includes(providerCode) || !weather && [68, 69].includes(conditionCode)) weather = 'snow';
  const form = resolveForecastPrecipitationForm(hour, weather) ||
    ([68, 69].includes(providerCode ?? conditionCode) ? 'sleet' : undefined);
  const kind = hour?.precipitationForm ?? hour?.precipitationKind;
  if (form === 'snow' || !form && ['snow', 'heavy-snow', 'fluffy-snow'].includes(kind)) return 'snow';
  if (weather === 'storm') return form === 'hail' ? 'storm-hail' : 'storm';
  const precipitation = {
    hail: 'hail', blizzard: 'blizzard', 'wet-snow': 'wet-snow', sleet: 'mixed',
    'freezing-rain': 'freezing', 'heavy-rain': 'downpour', drizzle: 'drizzle',
  }[form];
  if (precipitation) return precipitation;
  if (weather === 'snow' || form === 'heavy-snow') return 'snow';
  // A cloudy sky code can accompany non-zero precipitation for this hour.
  const rate = hourlyPrecipitationRate(hour);
  if (kind === 'drizzle') return 'drizzle';
  if (weather === 'rain' || rate > 0 || kind === 'rain' || kind === 'heavy-rain') {
    return forecastRainDensity(hour, kind, rate) >= 2 ? 'downpour' : 'rain';
  }
  if (weather === 'clear') return night ? 'moon' : 'sun';
  if (weather === 'partly-cloudy') return night ? 'partly-night' : 'partly-day';
  return ['cloudy', 'overcast', 'fog'].includes(weather) ? weather : null;
}

const hourlyIconVersion = new URL(import.meta.url).search;
const hourlyIconPath = '/assets/images/weather/hourly/';
const hourlyReduceMotion = '(prefers-reduced-motion: reduce)';
const hourlyMotionTemplates = new Map();
const hourlyCloudPaintInterval = 125;
let proceduralCloudModule;
const hourlySvgNamespace = 'http://www.w3.org/2000/svg';
const hourlySvgTags = new Set(['svg', 'defs', 'g', 'path', 'ellipse', 'radialGradient', 'stop', 'clipPath', 'style']);
const hourlySvgAttributes = new Set([
  'xmlns', 'viewBox', 'class', 'id', 'd', 'transform', 'fill', 'opacity', 'stroke',
  'stroke-width', 'stroke-linecap', 'cx', 'cy', 'r', 'rx', 'ry', 'offset', 'stop-color', 'stop-opacity', 'clip-path',
]);
const hourlyRainProfiles = {
  drizzle: 'drizzle', rain: 'rain', downpour: 'heavy-rain',
  freezing: 'freezing-rain', mixed: 'rain', storm: 'rain', 'storm-hail': 'rain',
};
const hourlyRainCounts = [4, 7, 11, 15];
const hourlyGentleRainCounts = [3, 4, 6, 9];
const hourlySolidIcons = new Set(['freezing', 'mixed', 'snow', 'wet-snow', 'blizzard', 'hail', 'storm-hail']);
const hourlyPrecipitationStops = [0, .48, .72, 1];
// The rain corridor in the miniature represents about 0.8 metres near the viewer.
const hourlyRainUnitsPerMetre = 30;
function hasHourlyPrecipitation(icon) {
  return Object.hasOwn(hourlyRainProfiles, icon) || hourlySolidIcons.has(icon);
}

function hourlyParticleWind(host) {
  const { hourWindKph, hourWindDegree, hourGustKph, hourVerticalWind } = host.dataset;
  return normalizePrecipitationWind({
    speedKph: hourWindKph, directionDegrees: hourWindDegree,
    gustKph: hourGustKph, verticalMps: hourVerticalWind,
    surfacePressure: host.dataset.hourSurfacePressure, temperatureC: host.dataset.hourTemperature,
  });
}

function createHourlyPrecipitation(host, gentle) {
  const { hourIcon, hourRainTier } = host.dataset;
  let seed = Math.floor(Number(host.closest('[data-forecast-hour]')?.dataset.forecastHour || 0) / 60_000) >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const tier = validRainTier(hourRainTier) ?? (hourIcon === 'drizzle' ? 0 : hourIcon === 'downpour' ? 3 : 1);
  const state = { rainLayer: null, host, gentle, random, drops: [], elapsed: 0, tier };
  const profile = hourlyRainProfiles[hourIcon];
  // Ice and water both start before the optional sky artwork is available.
  const kind = profile === 'rain' || profile === 'heavy-rain'
    ? tier === 3 ? 'heavy-rain' : tier === 2 ? 'rain-shower' : 'rain' : profile;
  const document = host.ownerDocument;
  const density = (gentle ? hourlyGentleRainCounts : hourlyRainCounts)[tier];
  const count = !profile ? 0 : hourIcon === 'mixed' || hourIcon === 'storm-hail' ? Math.max(2, Math.round(density * .48))
    : hourIcon === 'freezing' ? Math.max(2, Math.round(density * .72)) : density;
  const layer = document.createElement('span');
  layer.setAttribute(profile ? 'data-hour-rain' : 'data-hour-ice', '');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:absolute;inset:0;display:block;overflow:hidden;contain:strict';
  state.rainLayer = layer;
  state.drops = Array.from({ length: count }, (_, index) => {
    const node = document.createElement('canvas');
    node.dataset.hourRainDrop = String(index);
    const drop = { node, kind, mass: random(), age: 0 };
    planHourlyParticle(state, drop);
    // Keep the head anchored when the velocity-dependent exposure changes.
    const radius = 1.48;
    paintWaterSprite(node, drop.mass, random(), drop.trail / radius);
    const px = radius / 6;
    const x = node.width * px / 2, y = (node.height - 8) * px;
    node.style.cssText = `position:absolute;left:-${x}px;top:-${y}px;width:${node.width * px}px;height:${node.height * px}px;transform-origin:${x}px ${y}px`;
    layer.appendChild(node);
    return drop;
  });
  for (const [index, drop] of state.drops.entries()) {
    const phase = (index + .24 + random() * .45) / count;
    drop.age = drop.duration * (gentle ? .2 + .6 * phase : phase);
  }
  if (hourlySolidIcons.has(hourIcon)) addHourlySolidPrecipitation(state, hourIcon);
  paintHourlyPrecipitation(state, 0);
  return state;
}

function addHourlySolidPrecipitation(state, icon) {
  const hail = icon === 'hail' || icon === 'storm-hail' || icon === 'freezing';
  const kind = hail ? 'hail' : icon === 'wet-snow' || icon === 'mixed' ? 'wet-snow'
    : icon === 'blizzard' ? 'blizzard' : state.host.dataset.hourSnowProfile || 'snow';
  const density = { freezing: 1, mixed: 3, 'storm-hail': 3, 'heavy-snow': 8, blizzard: 12 * blizzardVisual.density };
  const count = Math.min(density[icon] ?? density[kind] ?? 5, state.gentle ? 3 : Infinity);
  const shapes = kind === 'blizzard' ? blizzardFlakes : kind === 'wet-snow' ? wetFlakes : dryFlakes;
  // Reuse the scene's illuminated grains. Moving small composited sprites avoids
  // recalculating the geometry of every SVG path on every display refresh.
  for (let index = 0; index < count; index++) {
    const node = state.host.ownerDocument.createElement('canvas');
    node.dataset.hourSolidParticle = kind;
    node.width = node.height = 24;
    const context = node.getContext('2d');
    if (!context) continue;
    if (hail) drawHailstone(context, 12, 12, 24, index);
    else paintSnowflake(context, shapes[index % shapes.length], 12, 12, 22);
    node.style.cssText = 'position:absolute;left:-3px;top:-3px;width:6px;height:6px;transform-origin:center';
    const item = { node, kind, solid: true };
    planHourlyParticle(state, item);
    item.age = item.duration * (index + .45) / count;
    state.drops.push(item);
    state.rainLayer.appendChild(node);
  }
}

function planHourlyParticle(state, drop) {
  const mass = drop.mass ?? state.random();
  // At 32 CSS pixels one SVG unit is half a pixel. Keep even a small drop legible.
  drop.scale = drop.solid ? 1.05 + mass * .40 : (drop.kind === 'drizzle' ? 1.05 : 1.3) + mass * .28;
  if (drop.kind === 'blizzard') drop.scale *= blizzardVisual.size * (.4 + .6 * blizzardGrainSize(mass));
  if (!drop.solid) drop.scale *= 1 + .055 * Math.max(0, state.tier - 1);
  const wind = hourlyParticleWind(state.host);
  const hailMm = drop.kind === 'hail' ? hailParticleDiameter(state.host.dataset.hourHailMm, mass) : undefined;
  if (hailMm) drop.scale = Math.min(1.34, hailScreenDiameter(hailMm, .6) / 2.7);
  const particle = { kind: drop.kind, mass, phase: state.random() * 14, hailMm };
  if (drop.solid && drop.kind !== 'hail') {
    drop.flightMass = mass;
    drop.phase = particle.phase;
  }
  // Change origin only while invisible. The gap prevents consecutive near-identical tracks.
  drop.origin = drop.origin == null ? state.random() : (drop.origin + .16 + state.random() * .68) % 1;
  const y = 35 + state.random() * 5;
  const distance = (state.gentle ? 59.5 : 63) - y;
  const duration = distance / (hourlyRainUnitsPerMetre * precipitationTerminalMps(drop.kind, mass, wind, hailMm));
  drop.duration = duration * (state.gentle ? 1.36 : 1) / (state.gentle && !drop.solid ? reducedRainSpeedRatio : 1);
  const track = precipitationFallTrack(wind, particle, drop.duration, state.elapsed);
  // Compress strong crosswinds smoothly inside the icon rather than pinning
  // all strong winds to the same horizontal displacement.
  const projected = Math.max(...track.map(point => Math.abs(point.cross))) * 11;
  const sway = 11 / Math.hypot(1, projected / 21);
  const end = track.at(-1);
  if (!drop.solid) {
    const speed = Math.hypot(end.fall * distance, end.cross * sway) / drop.duration;
    drop.trail = state.gentle || end.fall <= 0 ? 0
      : drop.kind === 'drizzle' ? Math.min(4, Math.hypot(2.6, speed * rainExposureSeconds(mass)) / drop.scale)
        : Math.min(11, Math.hypot(7, speed * rainExposureSeconds(mass)) / drop.scale);
  }
  const flow = [{ cross: 0, depth: 0, fall: 0 }, ...track];
  // Sample the available width after allowing for the whole flight. Clamping
  // the final position would collect windblown particles on the same edge.
  const room = drop.solid ? 26 : 28;
  let left = -room, right = room;
  for (const point of flow) {
    const spread = 1 + .65 * Math.max(-.26, Math.min(.28, point.depth * .052));
    left = Math.max(left, (-room - point.cross * sway) / spread);
    right = Math.min(right, (room - point.cross * sway) / spread);
  }
  const x = 32 + left + (right - left) * drop.origin;
  const points = flow.map(point => {
    // North is toward the viewer in this scene. Close particles spread out
    // from the center and grow; depth does not create vertical acceleration.
    const scale = Math.max(.74, Math.min(1.28, 1 + point.depth * .052));
    return {
      x: x + point.cross * sway + (x - 32) * (scale - 1) * .65,
      y: y + point.fall * distance,
      scale,
    };
  });
  if (drop.kind === 'blizzard' && !state.gentle) {
    state.gusts ??= [{}, {}, {}];
    state.gustSeed ??= Math.floor(state.random() * 0x100000000);
    state.gustWind = wind;
    drop.eddy = { wind, kind: drop.kind, mass, phase: particle.phase, x: x - 6, y: state.random() * 26,
      gust: wind.speedMps > 0 && state.random() < .62 ? state.gusts[Math.floor(state.random() * state.gusts.length)] : null,
      start: state.random(), offset: (state.random() - .5) * .44, loft: .6 + state.random() * .65, rate: .82 + state.random() * .36 };
  }
  drop.xCurve = hourlyFlightCurve(points, 'x');
  drop.yCurve = hourlyFlightCurve(points, 'y');
  drop.scaleCurve = hourlyFlightCurve(points, 'scale');
}

// Continuous tangents keep the drop and its wake from snapping at the trajectory knots.
function hourlyFlightCurve(points, axis) {
  const values = points.map(point => point[axis]);
  const widths = hourlyPrecipitationStops.slice(1).map((stop, i) => stop - hourlyPrecipitationStops[i]);
  const slopes = widths.map((width, i) => (values[i + 1] - values[i]) / width);
  const average = (a, b) => a * b > 0 ? 2 * a * b / (a + b) : 0;
  const tangents = [slopes[0], average(slopes[0], slopes[1]), average(slopes[1], slopes[2]), slopes[2]];
  return widths.map((width, index) => {
    const start = values[index];
    const distance = values[index + 1] - start;
    const enter = tangents[index] * width;
    const leave = tangents[index + 1] * width;
    return [start, enter, 3 * distance - 2 * enter - leave, enter + leave - 2 * distance];
  });
}

const hourlyCurveAt = ([a, b, c, d], x) => ((d * x + c) * x + b) * x + a;
const hourlyCurveRate = ([, b, c, d], x) => (3 * d * x + 2 * c) * x + b;

function hourlyParticlePose(drop, progress) {
  const index = progress <= .48 ? 0 : progress <= .72 ? 1 : 2;
  const portion = (progress - hourlyPrecipitationStops[index]) / (hourlyPrecipitationStops[index + 1] - hourlyPrecipitationStops[index]);
  const x = hourlyCurveAt(drop.xCurve[index], portion);
  const y = hourlyCurveAt(drop.yCurve[index], portion);
  const cross = hourlyCurveRate(drop.xCurve[index], portion);
  const fall = hourlyCurveRate(drop.yCurve[index], portion);
  const tilt = Math.max(-35, Math.min(35, -Math.atan2(cross, Math.max(.1, fall)) * 180 / Math.PI));
  const scale = drop.scale * hourlyCurveAt(drop.scaleCurve[index], portion);
  const fade = Math.max(0, Math.min(1, progress / .12, (1 - progress) / .16, (64 - y) / 3));
  return { x, y, tilt, scale, opacity: fade * fade * (3 - 2 * fade) };
}

function hourlyParticleStyle(drop, pose, time) {
  const unit = WEATHER_HOUR_ICON_SIZE / 64;
  const wet = drop.kind === 'wet-snow';
  const turn = drop.flightMass !== undefined && !drop.eddy ? snowTumble(drop.kind, drop.flightMass, drop.phase, time) : 0;
  const angle = pose.tilt + turn * (wet ? 19 : 44);
  const scale = pose.scale * unit;
  const height = scale * (pose.aspect ?? (1 - Math.abs(turn) * (wet ? .13 : .34)));
  return {
    transform: `translate3d(${(pose.x * unit).toFixed(3)}px, ${(pose.y * unit).toFixed(3)}px, 0) rotate(${angle.toFixed(1)}deg) scale(${scale.toFixed(4)},${height.toFixed(4)})`,
    opacity: pose.opacity,
  };
}

// Batch liquid icons into one surface per hour. Use the same wind curves,
// optical diameter and exposure as the independent sprite fallback.
function startHourlyWaterField(state, schedule) {
  if (state.gentle || state.drops.some(d => d.solid) || !supportsWaterField(state.host.ownerDocument.defaultView)) return false;
  const unit = WEATHER_HOUR_ICON_SIZE / 64;
  const paths = state.drops.map((drop, i) => {
    const poses = [0, .12, .29, .48, .61, .72, .84, 1].map(t => [t, hourlyParticlePose(drop, t)]);
    const x0 = poses[0][1].x;
    const points = poses.map(([t, p]) => [t, (p.x - x0) * unit, p.y * unit, p.scale * unit]);
    const shifts = points.map(p => p[1]);
    const left = 2 - Math.min(...shifts), right = WEATHER_HOUR_ICON_SIZE - 2 - Math.max(...shifts);
    return {
      points, duration: drop.duration, phase: drop.age / drop.duration,
      left, span: Math.max(0, right - left), origin: drop.origin,
      seed: Math.floor(state.random() * 4294967296), opacity: 1,
      width: 2.96, height: 2.96, trail: drop.trail,
      col: (i % 3) * 5 + Math.round(drop.mass * 4), row: Math.round(drop.mass * 7),
    };
  });
  const field = mountWaterField(state.rainLayer, WEATHER_HOUR_ICON_SIZE, WEATHER_HOUR_ICON_SIZE, paths, () => {
    state.batched = true;
    for (const drop of state.drops) drop.node.remove();
    schedule();
  }, () => {
    state.field = null;
    state.batched = false;
    for (const drop of state.drops) state.rainLayer.appendChild(drop.node);
    animateHourlyRain(state);
    schedule();
  });
  if (!field) return false;
  state.field = field;
  field.play(!state.host.ownerDocument.hidden);
  return true;
}

function animateHourlyRain(state) {
  const samples = [0, .12, .29, .48, .61, .72, .84, 1];
  for (const drop of state.drops) {
    if (drop.eddy || typeof drop.node.animate !== 'function') continue;
    let seconds = 0;
    const frames = [];
    // Independent loop lengths keep adjacent particles out of phase on the compositor.
    const flights = (drop.solid ? 3 : 5) + Math.floor(state.random() * 4);
    for (let pass = 0; pass < flights; pass += 1) {
      planHourlyParticle({ ...state, elapsed: seconds }, drop);
      for (const progress of samples) {
        const offset = seconds + drop.duration * progress;
        const pose = hourlyParticlePose(drop, progress);
        frames.push({ offset, ...hourlyParticleStyle(drop, pose, offset) });
      }
      seconds += drop.duration + .008 + state.random() * .012;
    }
    frames.push({ ...frames.at(-1), offset: seconds });
    for (const frame of frames) frame.offset /= seconds;
    try {
      drop.animation = drop.node.animate(frames, {
        duration: seconds * 1000, delay: -state.random() * seconds * 1000, iterations: Infinity,
      });
    } catch { /* The same trajectory runs on the shared frame loop. */ }
  }
  if (state.gusts) animateHourlyGusts(state);
}

// Sample the same gusts as the scene on a shared timeline. The browser
// interpolates the folds and lift between samples even during a UI stall.
function animateHourlyGusts(state) {
  const flakes = state.drops.filter(drop => drop.eddy && drop.node.animate);
  if (!flakes.length) return;
  const samples = 48, dt = .1, tracks = flakes.map(() => []);
  for (let i = 0; i <= samples; i++) {
    state.elapsed = i * dt;
    prepareSnowGusts(state.gusts, state.gustWind, state.elapsed, 2, .54, state.gustSeed);
    flakes.forEach((drop, index) => {
      const pose = hourlyBlizzardPose(state, drop, i ? dt : 0);
      const frames = tracks[index];
      // Never interpolate across a wrap from one edge to the other.
      if (i && Math.hypot(pose.x - drop.previousX, pose.y - drop.previousY) > 12) {
        frames.at(-1).opacity = pose.opacity = 0;
      }
      drop.previousX = pose.x;
      drop.previousY = pose.y;
      if (!i || i === samples) pose.opacity = 0;
      frames.push(hourlyParticleStyle(drop, pose, state.elapsed));
    });
  }
  flakes.forEach((drop, i) => {
    try {
      drop.animation = drop.node.animate(tracks[i], {
        duration: samples * dt * 1000 / blizzardVisual.speed, delay: -((i * 553) % 2153), iterations: Infinity,
      });
    } catch { /* Shared frame loop remains available. */ }
  });
}

// A few low folds share the same wind as the snow crossing the icon.
function hourlyBlizzardPose(state, drop, dt) {
  const flake = drop.eddy;
  const spin = flake.phase + state.elapsed * (flake.mass < .5 ? 1 : -1) * (.8 + flake.mass);
  if (flake.gust) {
    sampleSnowGust(flake, flake.gust, flake);
    const scale = drop.scale * (.72 + .35 * flake.gust.near);
    const fade = Math.max(0, Math.min(1, flake.x * 8, (2 - flake.x) * 8, (1 - flake.y) * 8));
    return { x: 6 + 26 * flake.x, y: 36 + 26 * flake.y, tilt: spin * 180 / Math.PI,
      scale, aspect: .85 + .15 * Math.cos(spin), opacity: flake.alpha * fade };
  }
  const steps = Math.max(1, Math.ceil(dt * 60));
  const step = dt / steps;
  for (let i = 0; i < steps; i++) {
    samplePrecipitationVelocity(flake.wind, state.elapsed - dt + (i + .5) * step, flake, flake);
    flake.crossMps *= .35;
    flake.x += flake.crossMps * 13 * step;
    flake.y += flake.fallMps * 13 * step;
    if (flake.y < 0 || flake.y >= 26) {
      flake.y = (flake.y + 26) % 26;
      flake.x = state.random() * 52;
    } else if (flake.x < 0 || flake.x >= 52) {
      flake.x = (flake.x + 52) % 52;
      flake.y = state.random() * 26;
    }
  }
  const fade = Math.min(1, flake.x / 3, (52 - flake.x) / 3, flake.y / 3, (26 - flake.y) / 3);
  return { x: 6 + flake.x, y: 36 + flake.y, tilt: spin * 180 / Math.PI,
    scale: drop.scale, aspect: .85 + .15 * Math.cos(spin), opacity: fade };
}

function paintHourlyPrecipitation(state, deltaSeconds) {
  const animationDelta = state.gusts ? deltaSeconds * blizzardVisual.speed : deltaSeconds;
  state.elapsed += animationDelta;
  if (state.gusts) prepareSnowGusts(state.gusts, state.gustWind, state.elapsed, 2, .54, state.gustSeed);
  for (const drop of state.drops) {
    if (drop.animation) continue;
    if (drop.eddy) {
      const pose = hourlyBlizzardPose(state, drop, Math.min(.25, animationDelta));
      Object.assign(drop.node.style, hourlyParticleStyle(drop, pose, state.elapsed));
      continue;
    }
    drop.age += deltaSeconds;
    if (drop.age >= drop.duration) {
      do {
        drop.age -= drop.duration;
        planHourlyParticle(state, drop);
      } while (drop.age >= drop.duration);
    }
    const pose = hourlyParticlePose(drop, drop.age / drop.duration);
    Object.assign(drop.node.style, hourlyParticleStyle(drop, pose, state.elapsed));
  }
}

function parseHourlyMotionSvg(markup, view) {
  if (markup.length > 32_000 || /<!DOCTYPE\b/i.test(markup)) throw new Error('Invalid hourly weather icon document');
  const parsed = new view.DOMParser().parseFromString(markup, 'image/svg+xml');
  const svg = parsed.documentElement;
  // An SVG in an img runs in a restricted mode. Once mounted into the page,
  // keep only our local drawing elements and animation rules.
  if (parsed.doctype || svg.localName !== 'svg' || svg.getAttribute('viewBox') !== '0 0 64 64') {
    throw new Error('Invalid hourly weather icon');
  }
  for (const element of [svg, ...svg.querySelectorAll('*')]) {
    if (element.namespaceURI !== hourlySvgNamespace || !hourlySvgTags.has(element.localName)) {
      throw new Error('Unexpected hourly weather icon element');
    }
    for (const { name, value } of element.attributes) {
      if (!hourlySvgAttributes.has(name) || (/url\s*\(/i.test(value) && !/^url\(#[\w-]+\)$/.test(value))) {
        throw new Error('Unexpected hourly weather icon attribute');
      }
    }
  }
  for (const animation of svg.querySelectorAll('style')) {
    const css = animation.textContent;
    if (/[\\'"</]|url\s*\(|@(?!(?:media|keyframes)\b)/i.test(css)) {
      throw new Error('Unexpected hourly weather animation rule');
    }
    // The ruler applies the system preference before mounting any live icon.
    animation.textContent = css.replace(/@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/g, '@media all');
  }
  // The live particle layer is independent of the decorative sky template.
  svg.querySelectorAll('.p.rain, .p.snow, .p.wet, .p.hail').forEach(drop => drop.remove());
  svg.setAttribute('width', String(WEATHER_HOUR_ICON_SIZE));
  svg.setAttribute('height', String(WEATHER_HOUR_ICON_SIZE));
  svg.style.display = 'block';
  return svg;
}

function loadHourlyMotionSvg(icon, view) {
  if (!hourlyMotionTemplates.has(icon)) {
    const url = `${hourlyIconPath}motion/${icon}.svg${hourlyIconVersion}`;
    const pending = view.fetch(url, { mode: 'same-origin', redirect: 'error' }).then(response => {
      if (!response.ok || !response.headers.get('content-type')?.includes('image/svg+xml')) {
        throw new Error('Hourly weather icon unavailable');
      }
      return response.text();
    }).then(markup => parseHourlyMotionSvg(markup, view)).catch(error => {
      hourlyMotionTemplates.delete(icon);
      throw error;
    });
    hourlyMotionTemplates.set(icon, pending);
  }
  return hourlyMotionTemplates.get(icon);
}

function parseHourlyCloudData(value) {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

function startHourlyCloudDrift(nodes, { hourCloudWindLayers }, motion) {
  if (!hourCloudWindLayers) return [];
  let windLayers;
  try { windLayers = JSON.parse(hourCloudWindLayers); } catch { return []; }
  if (!Array.isArray(windLayers)) return [];
  const sampleTime = .125;
  const flow = motion.createCloudFlow();
  motion.advanceCloudLayerFlow(flow, sampleTime, windLayers);
  return nodes.flatMap(node => {
    if (typeof node.animate !== 'function') return [];
    const band = node.classList.contains('far') ? 1 : 0;
    const x = (motion.sampleCloudAdvection(flow, .5, .5, 1, band) - .5) * 64 / sampleTime;
    const y = (motion.sampleCloudVerticalAdvection(flow, .5, .5, 1, 1, band) - .5) * 64 / sampleTime;
    if (!x && !y) return [];
    const halfTravel = Math.min(2.5 / Math.abs(x), 1.8 / Math.abs(y));
    const duration = 2 * halfTravel * 1000;
    const position = offset => {
      const step = (2 * offset - 1) * halfTravel;
      return `translate(${Number((x * step).toFixed(4))}px,${Number((y * step).toFixed(4))}px)`;
    };
    const frames = [[0, 0], [.28, 0], [.43, 1], [.78, 1], [.93, 0], [1, 0]].map(([offset, opacity]) => ({
      offset, opacity, transform: position(offset),
    }));
    // Each bank travels in its own wind and returns upstream only while transparent.
    const repeat = node.cloneNode(true);
    repeat.removeAttribute('class');
    repeat.setAttribute('data-hour-cloud-repeat', '');
    node.after(repeat);
    const timing = { duration, iterations: Infinity };
    return [node.animate(frames, timing), repeat.animate(frames, { ...timing, delay: -duration / 2 })];
  });
}

function hourlyCloudCondition(icon) {
  if (icon.startsWith('partly-')) return 'partly cloudy';
  if (icon.startsWith('storm')) return 'thunderstorm';
  if (Object.hasOwn(hourlyRainProfiles, icon)) return 'rain';
  if (hourlySolidIcons.has(icon)) return 'snow';
  return icon;
}

function loadProceduralCloudPainter() {
  if (!proceduralCloudModule) {
    const url = new URL('../../assets/js/weather-procedural-clouds.js', import.meta.url);
    url.search = hourlyIconVersion;
    proceduralCloudModule = import(url.href).catch(() => { proceduralCloudModule = null; return null; });
  }
  return proceduralCloudModule;
}

function createHourlyCloudArtwork(host, nodes, motion, module, windLayers, showFallback) {
  const document = host.ownerDocument;
  if (!document.defaultView?.SVGForeignObjectElement) return null;
  const painter = module.getProceduralCloudPainter(document);
  if (typeof painter?.schedule !== 'function' || typeof painter.cancel !== 'function') return null;
  const { hourIcon, hourCloudReport } = host.dataset;
  const { timeMs, latitude, longitude, cloud, isNight, layers } = parseHourlyCloudData(hourCloudReport) ?? {};
  const appearance = motion.resolveCloudAppearance({
    current: { cloud, condition: { text: hourlyCloudCondition(hourIcon) } },
    weatherMeta: { appearanceTimeMs: timeMs, forecastCloudLayers: layers, cloudWindLayers: windLayers },
  });
  if (!appearance || appearance.coverage <= 0) return null;
  const canvas = document.createElement('canvas');
  const density = Math.min(4, Math.max(3, document.defaultView.devicePixelRatio || 1));
  canvas.width = canvas.height = Math.round(WEATHER_HOUR_ICON_SIZE * density);
  canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none';
  const context = canvas.getContext('2d');
  if (!context) return null;
  // Insert our own canvas between the sanitized SVG's sky and foreground layers.
  const layer = document.createElementNS(hourlySvgNamespace, 'foreignObject');
  layer.setAttribute('width', '64');
  layer.setAttribute('height', '64');
  layer.setAttribute('aria-hidden', 'true');
  layer.setAttribute('data-hour-cloud-procedural', '');
  layer.appendChild(canvas);
  return {
    host, nodes, motion, windLayers, showFallback, layer, canvas, context, painter,
    appearance, seed: motion.cloudSeed([latitude, longitude, Math.floor((timeMs ?? 0) / 60_000)]),
    light: module.proceduralCloudLight(
      cloudAstronomy?.solarPosition(timeMs, latitude, longitude),
      cloudAstronomy?.moonPosition(timeMs, latitude, longitude),
      isNight,
    ),
    flow: motion.createCloudFlow(), time: 0, lastPaint: null, nextPaint: 0, queued: false,
  };
}

function paintHourlyCloudArtwork(state, now, budget) {
  const { canvas, context, motion, flow, windLayers, appearance, seed, light, painter, layer, nodes } = state;
  if (state.lastPaint !== null) state.time += Math.max(0, (now - state.lastPaint) / 1000);
  state.lastPaint = now;
  // Particle and cloud playback clocks stay independent of texture uploads.
  state.nextPaint = now + (budget === 'fast' ? 1000 / 3 : budget === 'balanced' ? 250 : hourlyCloudPaintInterval);
  motion.advanceCloudLayerFlow(flow, state.time, windLayers, {
    continuous: true, surfaceSpeed: hourlyNumber(state.host.dataset.hourWindKph),
  });
  if (!painter.paint(context, canvas.width, canvas.height, { appearance, seed, time: state.time,
    tracks: flow.windTracks, extraMixing: flow.extraMixing, light, variant: 'icon', preview: !layer.isConnected, replace: true })) return false;
  if (!layer.isConnected) {
    state.retireFallback();
    nodes.at(-1).after(layer);
    for (const node of nodes) node.style.visibility = 'hidden';
  }
  return true;
}

function mountVisibleHourlyMotion(scroller, reduceEffects) {
  const view = scroller?.ownerDocument.defaultView;
  if (!view?.Element?.prototype.attachShadow) return undefined;
  // Match the visible sky for wind and precipitation, while allowing
  // decorative SVG animations and meteors to remain reduced independently.
  const reducedMotion = view.__nikaWeatherMotionMedia?.matches ?? reduceEffects;
  const artworkMotion = !reduceEffects;
  const widget = scroller.getRootNode?.().host;
  const document = scroller.ownerDocument;
  const hosts = new Set(), visible = new Set(), active = new Map(), precipitation = new Map();
  const cloudArtwork = new Map();
  let frame = null, lastPaint = null;
  let cloudTimer = null, disposed = false;
  const stopFrame = () => {
    if (frame !== null) view.cancelAnimationFrame(frame);
    frame = null;
    lastPaint = null;
  };
  const scheduleHourlyMotion = () => {
    const needsFrame = [...precipitation.values()].some(state => !state.batched && state.drops.some(drop => !drop.animation));
    if (document.hidden || !needsFrame) stopFrame();
    else if (frame === null) frame = view.requestAnimationFrame(updateHourlyMotion);
  };
  function updateHourlyMotion(now) {
    frame = null;
    if (!document.hidden && precipitation.size) {
      // Short rain flights must track elapsed time even on slower displays.
      // Bound the recovery work after a long stall.
      const delta = lastPaint === null ? 0 : Math.max(0, (now - lastPaint) / 1000);
      // Reduced motion keeps a sparse, slower shower and avoids full-speed refresh.
      if (!reducedMotion || lastPaint === null || delta >= 1 / 30 - .0005) {
        lastPaint = now;
        for (const state of precipitation.values()) {
          if (!state.batched) paintHourlyPrecipitation(state, Math.min(.4, delta));
        }
      }
    }
    scheduleHourlyMotion();
  }
  function stopCloudTimer() {
    if (cloudTimer !== null) view.clearTimeout(cloudTimer);
    cloudTimer = null;
  }
  function cancelCloudPaint(cloud) {
    // The paint queue may already have handed this icon to a worker.
    if (!cloud) return;
    cloud.painter.cancel(cloud);
    cloud.queued = false;
  }
  function scheduleHourlyClouds() {
    stopCloudTimer();
    if (disposed || document.hidden) return;
    const now = view.performance.now();
    let nextPaint = Infinity;
    for (const [host, cloud] of cloudArtwork) {
      if (cloud.queued) continue;
      if (cloud.nextPaint > now) {
        nextPaint = Math.min(nextPaint, cloud.nextPaint);
        continue;
      }
      cloud.queued = true;
      cloud.painter.schedule(cloud, timestamp => {
        cloud.queued = false;
        if (disposed || document.hidden || !host.isConnected || cloudArtwork.get(host) !== cloud) return;
        let painted = false;
        try { painted = paintHourlyCloudArtwork(cloud, timestamp, widget?.dataset?.weatherPerformance); } catch { /* Keep the original SVG on renderer failure. */ }
        if (!painted || reducedMotion) cloudArtwork.delete(host);
        if (!painted) {
          cloud.layer.remove();
          for (const node of cloud.nodes) node.style.removeProperty('visibility');
          cloud.showFallback();
        }
        scheduleHourlyClouds();
      }, { firstFrame: !cloud.layer.isConnected });
    }
    if (Number.isFinite(nextPaint)) cloudTimer = view.setTimeout(scheduleHourlyClouds, Math.ceil(nextPaint - now));
  }
  const hide = host => {
    active.get(host)?.meteor?.cancel();
    active.get(host)?.cloudAnimations?.forEach(animation => animation.cancel());
    precipitation.get(host)?.field?.dispose();
    for (const drop of precipitation.get(host)?.drops || []) drop.animation?.cancel();
    active.delete(host);
    precipitation.delete(host);
    cancelCloudPaint(cloudArtwork.get(host));
    cloudArtwork.delete(host);
    host.parentElement?.removeAttribute('data-hour-motion-ready');
    if (host.shadowRoot) host.shadowRoot.textContent = '';
    if (!precipitation.size) stopFrame();
    if (!cloudArtwork.size) stopCloudTimer();
  };
  const show = host => {
    const { hourIcon } = host.dataset;
    if (active.has(host) || typeof hourIcon !== 'string' || !/^[a-z-]+$/.test(hourIcon)) return;
    const state = hasHourlyPrecipitation(hourIcon) ? createHourlyPrecipitation(host, reducedMotion) : null;
    if (!state && !artworkMotion && (hourIcon === 'sun' || hourIcon === 'moon')) return;
    const activation = {};
    active.set(host, activation);
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    if (state?.rainLayer) {
      root.appendChild(state.rainLayer);
      if (!reducedMotion && !startHourlyWaterField(state, scheduleHourlyMotion)) animateHourlyRain(state);
      precipitation.set(host, state);
      scheduleHourlyMotion();
    }
    void loadHourlyMotionSvg(hourIcon, view).then(template => {
      if (active.get(host) !== activation || !host.isConnected || host.dataset.hourIcon !== hourIcon) return;
      // Every instance has local gradient and clip-path IDs, even when adjacent hours match.
      const artwork = document.importNode(template, true);
      const clouds = [...artwork.querySelectorAll('.near, .far')];
      for (const cloud of clouds) cloud.style.animation = 'none';
      if (!artworkMotion) artwork.querySelectorAll('style').forEach(style => style.remove());
      root.insertBefore(artwork, state?.rainLayer ?? null);
      if (artworkMotion && artwork.querySelector('.stars') && host.animate) {
        const hour = Number(host.closest('[data-forecast-hour]')?.dataset.forecastHour || 0) / 3600000;
        const trail = document.createElement('span');
        trail.style.cssText = 'position:absolute;left:2px;top:3px;width:7px;height:1px;opacity:0;background:linear-gradient(to right,transparent,#fff8d8);border-radius:1px;pointer-events:none';
        root.appendChild(trail);
        activation.meteor = trail.animate([
          { transform: 'translate(0,0) rotate(25deg)', opacity: 0 },
          { offset: .015, transform: 'translate(7px,3px) rotate(25deg)', opacity: .94 },
          { offset: .035, transform: 'translate(19px,9px) rotate(25deg)', opacity: 0 },
          { opacity: 0 },
        ], { duration: 12500 + (hour % 4) * 950, delay: -(hour * 3221 % 12000), iterations: Infinity });
      }
      host.parentElement?.setAttribute('data-hour-motion-ready', '');
      if (clouds.length) void cloudMotionReady.then(async motion => {
        if (!motion || active.get(host) !== activation || !host.isConnected || host.dataset.hourIcon !== hourIcon) return;
        const windLayers = parseHourlyCloudData(host.dataset.hourCloudWindLayers);
        const showFallback = () => {
          if (!reducedMotion) activation.cloudAnimations ??= startHourlyCloudDrift(clouds, host.dataset, motion);
        };
        // Keep the small vector banks drifting while the detailed sky loads.
        showFallback();
        const module = await loadProceduralCloudPainter();
        if (active.get(host) !== activation || !host.isConnected || host.dataset.hourIcon !== hourIcon) return;
        let cloud;
        try {
          if (module) cloud = createHourlyCloudArtwork(host, clouds, motion, module, windLayers, showFallback);
        } catch { /* The SVG continues to supply the cloud artwork. */ }
        if (cloud) {
          cloud.retireFallback = () => {
            activation.cloudAnimations?.forEach(animation => animation.cancel());
            artwork.querySelectorAll('[data-hour-cloud-repeat]').forEach(node => node.remove());
            activation.cloudAnimations = null;
          };
          cloudArtwork.set(host, cloud);
          scheduleHourlyClouds();
        }
      }).catch(() => null);
    }).catch(() => {
      if (!state?.rainLayer && active.get(host) === activation) active.delete(host);
    });
  };
  const applyVisibility = entries => {
    for (const { target: host, isIntersecting, boundingClientRect, rootBounds } of entries) {
      if (!hosts.has(host)) continue;
      const partial = isIntersecting && rootBounds &&
        (boundingClientRect.left < rootBounds.left - .5 || boundingClientRect.right > rootBounds.right + .5);
      host.parentElement?.toggleAttribute('data-hour-edge-hidden', Boolean(partial));
      if (isIntersecting && !partial) {
        visible.add(host);
        show(host);
      } else {
        visible.delete(host);
        hide(host);
      }
    }
  };
  // WebKit can deliver the first intersection long after a day switch.
  // Read every box before mounting any sprites and only on real layout changes.
  const measure = () => {
    if (disposed || document.hidden) return;
    const rootBounds = scroller.getBoundingClientRect();
    if (!rootBounds.width || !rootBounds.height) return;
    applyVisibility(Array.from(hosts, target => {
      const boundingClientRect = target.getBoundingClientRect();
      const { width, left, right, top, bottom } = boundingClientRect;
      return { target, boundingClientRect, rootBounds, isIntersecting:
        width > 0 && right > rootBounds.left && left < rootBounds.right &&
        bottom > rootBounds.top && top < rootBounds.bottom };
    }));
  };
  const observer = view.IntersectionObserver && new view.IntersectionObserver(applyVisibility, {
    root: scroller, threshold: [0, 1],
  });
  const resize = view.ResizeObserver && new view.ResizeObserver(measure);
  resize?.observe(scroller);
  if (!observer) scroller.addEventListener('scroll', measure, { passive: true });
  function syncHosts() {
    const current = new Set(scroller.querySelectorAll('[data-hour-icon]'));
    for (const host of hosts) {
      if (current.has(host)) continue;
      observer?.unobserve(host);
      visible.delete(host);
      hosts.delete(host);
      hide(host);
    }
    for (const host of current) {
      if (hosts.has(host)) continue;
      hosts.add(host);
      observer?.observe(host);
    }
    measure();
  }
  const changes = view.MutationObserver ? new view.MutationObserver(records => {
    if (records.some(record => record.type === 'childList')) syncHosts();
    const restyled = new Set(records.filter(record => record.type === 'attributes').map(record => record.target));
    for (const host of restyled) {
      if (!visible.has(host)) continue;
      hide(host);
      show(host);
    }
  }) : null;
  changes?.observe(scroller, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-hour-icon', 'data-hour-rain-tier', 'data-hour-wind-kph', 'data-hour-wind-degree',
      'data-hour-gust-kph', 'data-hour-vertical-wind', 'data-hour-surface-pressure', 'data-hour-temperature',
      'data-hour-snow-profile', 'data-hour-hail-mm', 'data-hour-cloud-wind-layers', 'data-hour-cloud-report'] });
  syncHosts();
  // A cancelled or stalled Web Animation must not leave the first bitmap
  // on screen forever. Check the timeline infrequently, without layout reads.
  const checkPlayback = () => {
    if (disposed || document.hidden) return;
    for (const state of precipitation.values()) {
      if (state.field) continue;
      for (const drop of state.drops) {
        const a = drop.animation;
        if (!a) continue;
        const time = a.currentTime;
        if (a.playState !== 'running' || (drop.checkedTime !== undefined && time === drop.checkedTime)) {
          a.cancel();
          drop.animation = null;
          scheduleHourlyMotion();
        } else drop.checkedTime = time;
      }
    }
  };
  const health = reducedMotion ? null : view.setInterval(checkPlayback, 850);
  const onVisibility = () => {
    if (!document.hidden) measure();
    for (const activation of active.values()) {
      if (document.hidden) activation.meteor?.pause();
      else activation.meteor?.play();
    }
    for (const state of precipitation.values()) {
      state.field?.play(!document.hidden);
      for (const drop of state.drops) {
        drop.checkedTime = undefined;
        if (document.hidden) drop.animation?.pause();
        else drop.animation?.play();
      }
    }
    if (document.hidden) {
      for (const cloud of cloudArtwork.values()) {
        cancelCloudPaint(cloud);
        cloud.lastPaint = null;
        cloud.nextPaint = 0;
      }
    }
    scheduleHourlyClouds();
    scheduleHourlyMotion();
  };
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    disposed = true;
    if (health !== null) view.clearInterval(health);
    changes?.disconnect();
    observer?.disconnect();
    resize?.disconnect();
    if (!observer) scroller.removeEventListener('scroll', measure);
    document.removeEventListener('visibilitychange', onVisibility);
    for (const host of hosts) {
      hide(host);
      host.parentElement?.removeAttribute('data-hour-edge-hidden');
    }
    stopFrame();
    stopCloudTimer();
  };
}

function hourlyWeatherImage(jsx, jsxs, hour, prioritize, location) {
  const icon = weatherHourIcon(hour);
  if (!icon) return null;
  return jsxs('span', {
    className: 'weather-hour-ruler__illustration', 'aria-hidden': 'true',
    children: [
      jsx('img', {
        src: `${hourlyIconPath}${hasHourlyPrecipitation(icon) ? 'overcast' : icon}.svg${hourlyIconVersion}`,
        width: WEATHER_HOUR_ICON_SIZE, height: WEATHER_HOUR_ICON_SIZE, alt: '',
        decoding: 'async', loading: prioritize ? 'eager' : 'lazy',
      }),
      jsx('span', {
        className: 'weather-hour-ruler__icon-live', 'data-hour-icon': icon,
        'data-hour-rain-tier': Object.hasOwn(hourlyRainProfiles, icon)
          ? forecastRainDensity(hour, icon === 'drizzle' ? 'drizzle' : undefined, hourlyPrecipitationRate(hour)) : undefined,
        'data-hour-wind-kph': hour.wind_kph, 'data-hour-wind-degree': hour.wind_degree,
        'data-hour-gust-kph': hour.gust_kph, 'data-hour-vertical-wind': hour.verticalWindMps,
        'data-hour-surface-pressure': hour.surfacePressure, 'data-hour-temperature': hour.surfacePressure != null ? hour.temp_c : undefined,
        'data-hour-hail-mm': icon === 'hail' || icon === 'storm-hail' ? hailSizeMm(hour) ?? undefined : undefined,
        'data-hour-snow-profile': icon === 'snow' ? snowPrecipitationProfile({
          kind: hour.precipitationForm ?? hour.precipitationKind, code: hour.weatherCode ?? hour.condition?.code, text: hour.condition?.text,
        }) : undefined,
        'data-hour-cloud-wind-layers': Array.isArray(hour.cloudWindLayers) ? JSON.stringify(hour.cloudWindLayers) : undefined,
        'data-hour-cloud-report': icon !== 'sun' && icon !== 'moon' ? JSON.stringify({
          timeMs: hour.timeMs, latitude: hourlyNumber(location?.lat), longitude: hourlyNumber(location?.lon),
          cloud: resolveForecastCloudCover({ day: hour }), isNight: hourlyNumber(hour.is_day) === 0,
          layers: hour.cloudLayers,
        }) : undefined,
      }),
    ],
  });
}

export function createWeatherHourRuler(React, { jsx, jsxs }) {
  return function WeatherHourRuler({ entries, selectedTimeMs, initialTimeMs, locale, timeZone, location,
    conditionLabel, onSelect, onReset, expanded = true, onToggle }) {
    const language = Object.hasOwn(WEATHER_HOUR_COPY, locale) ? locale : 'en';
    const copy = WEATHER_HOUR_COPY[language];
    const hours = React.useMemo(() => formatWeatherHours(entries || [], language, timeZone), [entries, language, timeZone]);
    const anchorIndex = findWeatherHourIndex(hours, selectedTimeMs ?? initialTimeMs);
    const viewport = React.useRef(null);
    // Keep every snap target and accessible label. Only build artwork and
    // observer targets for the viewport and a buffer on either side.
    const [windowPosition, moveWindow] = React.useState(() => null);
    const position = windowPosition?.anchor === anchorIndex ? windowPosition : null;
    const windowCenter = Math.min(hours.length - 1, position?.index ?? anchorIndex);
    const drag = React.useRef(null);
    const retainedCenter = React.useRef(anchorIndex);
    const headingId = React.useId();
    const [reducedMotion, setReducedMotion] = React.useState(() => Boolean(globalThis.matchMedia?.(hourlyReduceMotion)?.matches));
    const hasHours = hours.length > 0;
    const visible = hasHours && expanded;
    // Stop live effects immediately but keep the stills until the fold ends.
    const [retainHours, setRetainHours] = React.useState(() => visible);
    React.useEffect(() => {
      const fold = !visible && !reducedMotion && viewport.current?.parentElement?.getAnimations?.()
        .find(animation => animation.transitionProperty === 'height');
      if (!fold) {
        setRetainHours(visible);
        return;
      }
      // A slow frame can outlast the nominal CSS duration. Ignore a cancelled
      // close after the user has already opened the hours again.
      let current = true;
      const release = () => { if (current) setRetainHours(false); };
      fold.finished.then(release, release);
      return () => { current = false; };
    }, [visible, reducedMotion]);

    React.useEffect(() => {
      const media = viewport.current?.ownerDocument.defaultView?.matchMedia?.(hourlyReduceMotion);
      if (!media) return undefined;
      const update = () => setReducedMotion(media.matches);
      update();
      if (media.addEventListener) {
        media.addEventListener('change', update);
        return () => media.removeEventListener('change', update);
      }
      media.addListener?.(update);
      return () => media.removeListener?.(update);
    }, [hasHours]);

    React.useEffect(() => {
      if (visible) return mountVisibleHourlyMotion(viewport.current, reducedMotion);
      return undefined;
    }, [visible, reducedMotion]);

    // Centre an interior selection, but fill the row with real hours at both ends.
    function hourOffset(strip, width, index) {
      const centre = index * width - (strip.clientWidth - width) / 2;
      return Math.max(0, Math.min(centre, strip.scrollWidth - strip.clientWidth));
    }

    function visibleHour(strip, width) {
      const centre = (strip.scrollLeft + (strip.clientWidth - width) / 2) / width;
      return Math.max(0, Math.min(hours.length - 1, Math.round(centre)));
    }

    function centerHour(index) {
      const scroller = viewport.current;
      const slot = scroller?.firstElementChild?.children[index];
      if (!slot || !scroller.clientWidth) return;
      const desired = hourOffset(scroller, slot.getBoundingClientRect().width, index);
      if (Math.abs(scroller.scrollLeft - desired) > 1) scroller.scrollLeft = desired;
    }

    function fitVisibleHours() {
      const scroller = viewport.current;
      const width = scroller?.clientWidth;
      if (!width) return;
      // An odd number of full slots keeps the active hour exactly in the centre.
      const slots = Math.min(7, Math.max(1, 2 * Math.floor((Math.floor(width / 42) - 1) / 2) + 1));
      const slotWidth = `${width / slots}px`;
      if (scroller.style.getPropertyValue('--hour-slot-width') !== slotWidth) {
        scroller.style.setProperty('--hour-slot-width', slotWidth);
      }
    }

    // Browsing is independent of the selected forecast. A flick, wheel
    // gesture or resize must never change the hero or restart the weather.
    function handleScroll() {
      const strip = viewport.current;
      const width = parseFloat(strip?.style.getPropertyValue('--hour-slot-width'));
      if (!visible || !strip?.clientWidth || !width) return;
      const index = visibleHour(strip, width);
      retainedCenter.current = index;
      const first = strip.scrollLeft <= 1;
      const last = strip.scrollLeft >= strip.scrollWidth - strip.clientWidth - 1;
      moveWindow(prev => prev?.anchor === anchorIndex && prev.index === index &&
        prev.first === first && prev.last === last ? prev : { anchor: anchorIndex, index, first, last });
    }

    React.useLayoutEffect(() => {
      if (!visible) return;
      fitVisibleHours();
      centerHour(anchorIndex);
      handleScroll();
    }, [anchorIndex, selectedTimeMs, hours.length, visible, location?.lat, location?.lon]);

    React.useEffect(() => {
      if (!visible) return undefined;
      const scroller = viewport.current;
      const ResizeObserver = scroller?.ownerDocument.defaultView?.ResizeObserver;
      let width = scroller.clientWidth;
      const observer = ResizeObserver && new ResizeObserver(() => {
        if (width === scroller.clientWidth) return;
        width = scroller.clientWidth;
        fitVisibleHours();
        centerHour(retainedCenter.current);
        handleScroll();
      });
      observer?.observe(scroller);
      return () => observer?.disconnect();
    }, [anchorIndex, hours.length, visible]);

    React.useEffect(() => {
      const scroller = viewport.current;
      if (!visible || !scroller) return;
      let distance = 0, lastWheel = 0;
      function handleWheel(event) {
        if (event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        const direction = Math.sign(event.deltaY);
        if (direction < 0 ? scroller.scrollLeft <= 1 : scroller.scrollLeft >= scroller.scrollWidth - scroller.clientWidth - 1) return;
        event.preventDefault();
        event.stopPropagation();
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroller.clientWidth : 1;
        if (event.timeStamp - lastWheel > 180 || direction !== Math.sign(distance)) distance = 0;
        lastWheel = event.timeStamp;
        distance += event.deltaY * unit;
        const steps = Math.trunc(distance / 48);
        if (steps) {
          scrollHours(Math.max(-3, Math.min(3, steps)), false);
          distance %= 48;
        }
      }
      scroller.addEventListener('wheel', handleWheel, { passive: false });
      return () => {
        scroller.removeEventListener('wheel', handleWheel);
        scroller.removeAttribute('data-dragging');
        drag.current = null;
      };
    }, [visible]);

    if (!hasHours) return null;
    const anchor = hours[anchorIndex];
    const browsed = hours[windowCenter];
    const repeatedOffset = browsed.dateChip && browsed.dateChip === browsed.offsetLabel;
    const today = !onReset && browsed.entry.date === anchor.entry.date;

    function scrollHours(steps, smooth = true) {
      const strip = viewport.current;
      const width = parseFloat(strip.style.getPropertyValue('--hour-slot-width'));
      if (width) strip.scrollBy({ left: steps * width, behavior: smooth && !reducedMotion ? 'smooth' : 'instant' });
    }

    function startDrag(event) {
      drag.current = event.pointerType === 'mouse' && event.button === 0
        ? { id: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft } : null;
    }
    function moveDrag(event) {
      const gesture = drag.current;
      if (!gesture || event.pointerId !== gesture.id || !(event.buttons & 1)) return;
      const strip = event.currentTarget;
      const distance = event.clientX - gesture.x;
      if (!gesture.moved) {
        if (Math.abs(distance) < 5) return;
        gesture.moved = true;
        strip.setPointerCapture(event.pointerId);
        strip.setAttribute('data-dragging', '');
      }
      strip.scrollLeft = gesture.left - distance;
    }
    function endDrag(event) {
      if (drag.current?.id !== event.pointerId) return;
      event.currentTarget.removeAttribute('data-dragging');
      // Keep the flag through the synthetic click following pointerup.
      if (event.type === 'pointercancel') drag.current = null;
    }
    function selectHour(index, focus = false) {
      const bounded = Math.min(hours.length - 1, Math.max(0, index));
      centerHour(bounded);
      if (focus) viewport.current?.firstElementChild?.children[bounded]?.focus({ preventScroll: true });
      onSelect(hours[bounded].entry);
    }

    function handleHourKey(event, index) {
      const destination = {
        ArrowLeft: index - 1,
        ArrowRight: index + 1,
        Home: 0,
        End: hours.length - 1,
      }[event.key];
      if (!Number.isFinite(destination)) return;
      event.preventDefault();
      selectHour(destination, true);
    }

    return jsxs('section', {
      className: 'weather-hour-ruler',
      'data-collapsed': expanded ? undefined : '',
      'aria-labelledby': headingId,
      children: [
        jsx('style', { children: WEATHER_HOUR_RULER_STYLES }),
        jsxs('div', {
          className: 'weather-hour-ruler__header',
          children: [
            jsx('h3', {
              className: 'weather-hour-ruler__heading', id: headingId,
              children: jsxs('button', {
                type: 'button', className: 'weather-hour-ruler__toggle', 'data-hour-toggle': '',
                'aria-expanded': expanded, 'aria-controls': headingId + '-hours', onClick: onToggle,
                children: [
                  jsx('img', { src: '/assets/images/icons/chevron-down.png', alt: '', width: 16, height: 16 }),
                  copy.title,
                  jsx('span', {
                    className: 'weather-hour-ruler__day',
                    'data-today': today ? '' : undefined,
                    'data-hour-offset': repeatedOffset ? '' : undefined,
                    children: repeatedOffset ? browsed.offsetLabel : today ? copy.today : browsed.dateLabel,
                  }),
                ],
              }),
            }),
            onReset && jsx('button', {
              type: 'button', className: 'weather-hour-ruler__button',
              'data-hour-reset': '',
              onClick: onReset,
              children: copy.now,
            }),
          ],
        }),
        jsxs('div', {
          className: 'weather-hour-ruler__details', id: headingId + '-hours',
          inert: !expanded, 'aria-hidden': expanded ? undefined : true,
          children: [
            jsx('div', {
              className: 'weather-hour-ruler__viewport', ref: viewport, onScroll: handleScroll,
              onPointerDown: startDrag, onPointerMove: moveDrag, onPointerUp: endDrag,
              onPointerCancel: endDrag, onLostPointerCapture: endDrag,
              children: jsx('div', {
                className: 'weather-hour-ruler__track',
                children: hours.map(({ entry, dateChip, temperature, timeLabel, timeSummary }, index) => jsxs('button', {
                  type: 'button',
                  className: 'weather-hour-ruler__hour',
                  'data-forecast-hour': entry.timeMs,
                  'data-hour-anchor': String(index === anchorIndex),
                  'data-hour-boundary': dateChip && index > 0 ? '' : undefined,
                  'aria-label': [timeSummary, conditionLabel?.(entry)].filter(Boolean).join(', '),
                  'aria-pressed': entry.timeMs === selectedTimeMs,
                  tabIndex: index === anchorIndex ? 0 : -1,
                  onClick: event => { if (!event.detail || !drag.current?.moved) selectHour(index); },
                  onKeyDown: event => handleHourKey(event, index),
                  children: (!visible && (!retainHours || reducedMotion)) || Math.abs(index - windowCenter) > 10 ? null : [
                    jsx('span', { className: 'weather-hour-ruler__temperature', children: temperature }),
                    hourlyWeatherImage(jsx, jsxs, entry, Math.abs(index - windowCenter) <= 2, location),
                    jsx('span', { className: 'weather-hour-ruler__time', children: timeLabel }),
                  ],
                }, entry.timeMs)),
              }),
            }),
            jsxs('div', {
              className: 'weather-hour-ruler__navigation',
              children: [
                jsx('button', {
                  type: 'button', className: 'weather-hour-ruler__button', 'data-hour-adjust': 'previous',
                  'aria-label': copy.previous, disabled: position?.first ?? anchorIndex === 0, onClick: () => scrollHours(-1),
                  children: jsx('span', { className: 'weather-hour-ruler__arrow', 'aria-hidden': true }),
                }),
                jsx('output', {
                  className: 'weather-hour-ruler__summary', 'aria-live': 'polite',
                  children: anchor.timeSummary,
                }),
                jsx('button', {
                  type: 'button', className: 'weather-hour-ruler__button', 'data-hour-adjust': 'next',
                  'aria-label': copy.next, disabled: position?.last ?? anchorIndex === hours.length - 1, onClick: () => scrollHours(1),
                  children: jsx('span', { className: 'weather-hour-ruler__arrow', 'aria-hidden': true }),
                }),
              ],
            }),
          ],
        }),
      ],
    });
  };
}

export function useHeaderWeatherPanelPresence(React, expanded, panelRef, now = Date.now) {
  // Advance the local date and hour even if no new weather report arrives.
  const [, tick] = React.useState(0);
  React.useEffect(() => {
    if (!expanded) return undefined;
    let timer;
    function schedule() {
      timer = setTimeout(update, 60_000 - now() % 60_000);
    }
    function update() {
      clearTimeout(timer);
      if (document.hidden) return;
      tick(previous => previous + 1);
      schedule();
    }
    schedule();
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [expanded, now]);

  const [retained, setRetained] = React.useState(false);
  const [sceneReady, setSceneReady] = React.useState(false);
  React.useLayoutEffect(() => {
    if (expanded) setRetained(true);
    if (expanded ? sceneReady : !retained) return;

    const panel = panelRef.current;
    const view = panel?.ownerDocument.defaultView;
    const host = panel?.getRootNode().host;
    const hasCurtain = host?.matches('.header-weather-widget') && view?.matchMedia('(max-width: 900px)').matches;
    const finish = () => {
      if (expanded) setSceneReady(true);
      else {
        host?.removeAttribute('data-weather-curtain-armed');
        setSceneReady(false);
        setRetained(false);
      }
    };
    const curtainOpen = () => host.hasAttribute('data-weather-curtain-open');
    if (!hasCurtain || (!expanded && !curtainOpen() && !host.hasAttribute('data-weather-curtain-armed'))) {
      finish();
      return;
    }

    if (!expanded) host?.setAttribute('data-weather-panel-retained', '');
    const opacitySettled = () => Number(view.getComputedStyle(panel).opacity) === Number(expanded);
    const end = event => {
      if (event.target === panel && event.propertyName === 'opacity' &&
        curtainOpen() === expanded && opacitySettled()) finish();
    };
    let fallback, remainingChecks = 8;
    const checkCompletion = () => {
      if (curtainOpen() !== expanded) return;
      if (opacitySettled() || remainingChecks-- === 0) finish();
      else fallback = view.setTimeout(checkCompletion, 150);
    };
    const waitForTarget = () => {
      if (fallback === undefined && curtainOpen() === expanded) {
        const duration = view.getComputedStyle(panel).getPropertyValue('--weather-curtain-duration').trim();
        const durationMs = (Number.parseFloat(duration) || 0) * (duration.endsWith('ms') ? 1 : 1000);
        fallback = view.setTimeout(checkCompletion, durationMs + 150);
      }
    };
    const observer = new view.MutationObserver(waitForTarget);
    observer.observe(host, { attributes: true, attributeFilter: ['data-weather-curtain-open'] });
    waitForTarget();
    panel.addEventListener('transitionend', end);
    return () => {
      observer.disconnect();
      view.clearTimeout(fallback);
      panel.removeEventListener('transitionend', end);
      if (!expanded) host?.removeAttribute('data-weather-panel-retained');
    };
  }, [expanded, panelRef, retained, sceneReady]);
  return { panelPresent: expanded || retained, panelSceneReady: sceneReady };
}

export function weatherCurrentTimestamp(data) {
  const number = value => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') &&
    Number.isFinite(Number(value)) ? Number(value) : null;
  for (const value of [data?.weatherMeta?.observedAt, data?.weatherMeta?.validAt]) {
    const timestamp = number(value);
    if (timestamp !== null) return timestamp;
  }
  const epoch = number(data?.current?.last_updated_epoch);
  return epoch === null ? parseWeatherCurrentTime(data?.weatherMeta?.time) : epoch * 1000;
}

export function formatWeatherObservationTime(data, locale = 'en') {
  const timestamp = weatherCurrentTimestamp(data);
  if (timestamp === null) return null;
  const timeZone = data?.location?.tz_id || data?.location?.timezone || data?.weatherMeta?.timezone || 'UTC';
  try {
    return new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(timestamp);
  } catch { return null; }
}

// Keep observed, calculated and retained values distinguishable, including
// a tab opened before an outage. Never use fetchedAt as the time of a reading.
export function weatherTimeLabel(data, lang, fallback, now = Date.now()) {
  const meta = data?.weatherMeta;
  const time = weatherCurrentTimestamp(data);
  const model = meta?.source === 'dwd-mosmix' || meta?.source === 'met-norway-locationforecast' || meta?.source === 'open-meteo';
  const delayed = meta?.freshness === 'delayed' || (time !== null && now - time > 30 * 60_000);
  const index = data?.stale || delayed ? 0 : data?.reserve ? 1 : model ? 2 : -1;
  if (index < 0) return fallback;
  const labels = {
    ru: ['Задержка', 'Резерв', 'Расчёт на'],
    uk: ['Затримка', 'Резерв', 'Розрахунок на'],
    de: ['Verzögert', 'Gespeichert', 'Modell für'],
    en: ['Delayed', 'Saved', 'Model for'],
  };
  return (labels[lang] || labels.en)[index];
}

export function isCurrentWeatherFresh(data, nowMs = Date.now()) {
  const timestamp = weatherCurrentTimestamp(data);
  return timestamp !== null && Number.isFinite(nowMs) && timestamp >= nowMs - 2 * 60 * 60 * 1000 &&
    timestamp <= nowMs + 10 * 60 * 1000;
}

// Open-Meteo's timezone=auto ISO values have no zone suffix. Use its explicit
// utc_offset_seconds, never the browser's timezone or the time of retrieval.
export function parseWeatherCurrentTime(value, offsetSeconds) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '0', fraction = '', zone] = match;
  const utc = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second), Number((fraction + '000').slice(0, 3)));
  const calendar = new Date(utc);
  if (calendar.getUTCFullYear() !== Number(year) || calendar.getUTCMonth() !== Number(month) - 1 ||
    calendar.getUTCDate() !== Number(day) || calendar.getUTCHours() !== Number(hour) ||
    calendar.getUTCMinutes() !== Number(minute) || calendar.getUTCSeconds() !== Number(second)) return null;
  let offset;
  if (zone === 'Z') offset = 0;
  else if (zone) {
    const hours = Number(zone.slice(1, 3)), minutes = Number(zone.slice(4));
    if (hours > 23 || minutes > 59) return null;
    offset = (hours * 3600 + minutes * 60) * (zone[0] === '-' ? -1 : 1);
  } else if (typeof offsetSeconds === 'number' && Number.isFinite(offsetSeconds) && Math.abs(offsetSeconds) <= 86400) offset = offsetSeconds;
  else return null;
  return utc - offset * 1000;
}

// Tiles start tomorrow. The hourly ruler also needs today's remaining hours.
// All four tiles follow one wall clock in the selected place. The civil
// label is independent of daylight (a winter evening may already be dark).
function localForecastClock(data, timeZone, nowMs, minutes) {
  const hour = Math.floor(minutes / 60);
  const phase = hour < 5 || hour >= 22 ? 'night' : hour < 11 ? 'morning' : hour < 17 ? 'day' : 'evening';
  const epoch = hourlyNumber(data.current?.last_updated_epoch);
  const observed = hourlyNumber(data.weatherMeta?.observedAt) ?? (epoch === null ? null : epoch * 1000);
  const fresh = observed === null || Math.abs(nowMs - observed) <= 90 * 60_000;
  const daytime = fresh ? hourlyNumber(data.current?.is_day) ?? data.weatherMeta?.isDay : null;
  const day = daytime == null ? hour >= 6 && hour < 18 : Boolean(daytime);
  return { phase, period: day ? 'day' : 'night', minutes, timeZone };
}

function forecastAtClock(slot) {
  const { phase, period, minutes, timeZone } = slot.forecastClock;
  const target = resolveForecastPeriodMs(slot.date, timeZone, period, minutes);
  if (target !== null) {
    // Stay on this date and in the same daylight period. A distant model
    // sample must not masquerade as an observation at the requested hour.
    const entries = buildForecastHourEntries([slot]).filter(hour => {
      const flag = hourlyNumber(hour.is_day);
      return hour.condition && (flag === null || flag === (period === 'day' ? 1 : 0));
    });
    const instant = forecastHourAnchor(entries, slot.date, target);
    if (instant !== null && Math.abs(instant - target) < 60 * 60_000) {
      // The sky follows the local minute. The nearest forecast sample keeps its own timestamp.
      return { ...forecastSlotForHour(entries, instant), period, clockPhase: phase, clockTimeMs: target };
    }
  }
  // With sparse feeds keep the period summary. Only the sky uses the clock.
  return { ...forecastSlotForPeriod(slot, period), clockPhase: phase, clockTimeMs: target };
}

export function buildForecastSlots(data, nowMs = Date.now(), { includeToday = false, followClock = false } = {}) {
  if (!data?.current) return [];
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  const time = Number.isFinite(nowMs) && Number.isFinite(new Date(nowMs).getTime()) ? nowMs : Date.now();
  let today, forecastClock;
  const timeZone = data.location?.tz_id || data.location?.timezone;
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        ...(followClock ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
      }).formatToParts(time);
      const part = type => parts.find(value => value.type === type)?.value;
      const date = `${part('year')}-${part('month')}-${part('day')}`;
      if (validDate(date)) today = date;
      if (followClock && today) {
        forecastClock = localForecastClock(data, timeZone, time, Number(part('hour')) * 60 + Number(part('minute')));
      }
    } catch { /* A provider without a valid IANA zone still supplies its local calendar date. */ }
  }
  if (!today) {
    const localDate = String(data.location?.localtime || '').match(/^(\d{4}-\d{2}-\d{2})(?:[T ]|$)/)?.[1];
    today = validDate(localDate) ? localDate : new Date(time).toISOString().slice(0, 10);
    const localClock = /[T ]([01]\d|2[0-3]):([0-5]\d)/.exec(data.location?.localtime || '');
    if (followClock && validDate(localDate) && localClock) {
      forecastClock = localForecastClock(data, null, time, Number(localClock[1]) * 60 + Number(localClock[2]));
    }
  }
  const finiteTemperature = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
    Number.isFinite(Number(value));
  const actualDays = new Map();
  for (const day of Array.isArray(data.forecast?.forecastday) ? data.forecast.forecastday : []) {
    if (!validDate(day?.date) || day.available === false || !finiteTemperature(day.day?.maxtemp_c) || !finiteTemperature(day.day?.mintemp_c)) continue;
    if (!actualDays.has(day.date)) actualDays.set(day.date, day);
  }
  // Advance the local calendar label in UTC, independent of DST day length.
  const midnight = Date.parse(`${today}T00:00:00Z`);
  const start = includeToday ? 0 : 1;
  return Array.from({ length: includeToday ? 5 : 4 }, (_, offset) => {
    const date = new Date(midnight + (start + offset) * 86400000).toISOString().slice(0, 10);
    const actual = actualDays.get(date);
    const clock = date !== today && forecastClock;
    if (!actual) return {
      date, available: false,
      ...(clock ? { period: clock.period, clockPhase: clock.phase } : {}),
    };
    return { ...actual, available: true, ...(clock ? { forecastClock: clock } : {}) };
  });
}

export function hasCompleteForecast(data, nowMs = Date.now()) {
  const slots = buildForecastSlots(data, nowMs, { includeToday: true });
  return slots.length === 5 && slots.every(day => day.available);
}

function hourlyNumber(value) {
  return (typeof value === 'number' || typeof value === 'string' && value.trim()) && Number.isFinite(Number(value))
    ? Number(value) : null;
}

export function buildForecastHourEntries(slots) {
  const entries = new Map();
  for (const slot of slots) {
    if (!slot.available || !Array.isArray(slot.hour)) continue;
    for (const hour of slot.hour) {
      const epoch = hourlyNumber(hour?.time_epoch);
      const timeMs = hourlyNumber(hour?.appearanceTimeMs) ?? (epoch === null ? null : epoch * 1000);
      const temperature = hourlyNumber(hour?.temp_c);
      if (timeMs === null || !Number.isSafeInteger(timeMs) || !Number.isFinite(new Date(timeMs).getTime()) ||
          temperature === null || entries.has(timeMs)) continue;
      entries.set(timeMs, { ...hour, timeMs, date: slot.date, temp_c: temperature });
    }
  }
  return [...entries.values()].sort((first, second) => first.timeMs - second.timeMs);
}

export function forecastSlotForHour(entries, timeMs) {
  if (!Number.isFinite(timeMs)) return null;
  const hour = entries.find(entry => entry.timeMs === timeMs);
  if (!hour) return null;
  // Some feeds report only cloud cover in the sky code. Use the ruler's
  // precipitation decision for that hour, preserving the original provider
  // code in forecastHour and keeping specific hazards (e.g. storms) intact.
  const sky = resolveForecastTileWeather({ available: true, day: hour });
  const icon = !sky || ['clear', 'partly-cloudy', 'cloudy', 'overcast'].includes(sky) ? weatherHourIcon(hour) : null;
  const condition = icon === 'rain' || icon === 'downpour' ? { code: 1183, text: 'Rain' }
    : icon === 'drizzle' ? { code: 1153, text: 'Drizzle' }
    : icon === 'snow' ? { code: 1210, text: 'Snow' } : null;
  const rate = hourlyPrecipitationRate(hour);
  const forecastHour = condition && rate > 0 && hourlyNumber(hour.precipitationRateMmPerHour) === null
    ? { ...hour, precipitationRateMmPerHour: rate } : hour;
  return {
    date: hour.date,
    available: true,
    period: hourlyNumber(hour.is_day) === 0 ? 'night' : 'day',
    forecastHour,
    day: {
      ...forecastHour,
      ...(condition ? { weatherCode: null, condition } : {}),
      avghumidity: hour.humidity,
      maxwind_kph: hour.wind_kph,
      maxwind_mph: hour.wind_mph,
      avgvis_km: hour.vis_km,
      avgvis_miles: hour.vis_miles,
      totalprecip_mm: hour.precip_mm,
      totalprecip_in: hour.precip_in,
    },
  };
}

export function forecastHourAnchor(entries, date, preferredTimeMs, { current = false } = {}) {
  // Prefer the actual hourly interval. A sparse feed may start later today.
  // Never borrow tomorrow's first hour or present an expired forecast as current.
  if (current) {
    let running, upcoming;
    for (const entry of entries) {
      if (entry.date !== date) continue;
      if (entry.timeMs > preferredTimeMs) {
        if (!upcoming || entry.timeMs < upcoming.timeMs) upcoming = entry;
      } else if (preferredTimeMs - entry.timeMs < 3600000 && (!running || entry.timeMs > running.timeMs)) {
        running = entry;
      }
    }
    return running?.timeMs ?? upcoming?.timeMs ?? null;
  }
  let closest = null;
  for (const entry of entries) {
    if (entry.date !== date) continue;
    if (!closest || Math.abs(entry.timeMs - preferredTimeMs) < Math.abs(closest.timeMs - preferredTimeMs)) closest = entry;
  }
  return closest?.timeMs ?? null;
}

export function formatWeatherForecastHour(hour, locale, timeZone) {
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(hour.timeMs);
    } catch { /* The provider's local time remains available when the timezone is unknown. */ }
  }
  return String(hour.time || '').match(/[T ](\d{2}:\d{2})/)?.[1] ||
    new Date(hour.timeMs).toISOString().slice(11, 16) + ' UTC';
}

function resolveWeatherHazard(code, text) {
  if ([95, 96, 97, 99, 1087, 1273, 1276, 1279, 1282].includes(code) || /thunder|lightning|t-?storm|gewitter|гроз|гріз|блискавк/.test(text)) return 'stormy';
  if ([1066, 1069, 1114, 1117, 1204, 1207, 1210, 1213, 1216, 1219, 1222, 1225, 1237, 1249, 1252, 1255, 1258, 1261, 1264].includes(code) || /snow|sleet|blizzard|ice pellet/.test(text)) return 'snowy';
  if ([1063, 1072, 1150, 1153, 1168, 1171, 1180, 1183, 1186, 1189, 1192, 1195, 1198, 1201, 1240, 1243, 1246].includes(code) || /rain|drizzle|shower|regenschauer|niesel|дожд|лив[не]|дощ|злив|морос|мряк/.test(text)) return 'rainy';
  if ([1030, 1135, 1147].includes(code) || /fog|mist/.test(text)) return 'foggy';
  return null;
}

const forecastHazardVisual = { stormy: 'storm', snowy: 'snow', rainy: 'rain', foggy: 'fog' };
const forecastSkyVisual = { 2: 'partly-cloudy', 3: 'overcast', 1000: 'clear', 1003: 'partly-cloudy', 1006: 'cloudy', 1009: 'overcast' };
const forecastPrecipitationForms = {
  1072: 'drizzle', 1150: 'drizzle', 1153: 'drizzle',
  1069: 'sleet', 1204: 'sleet', 1207: 'sleet', 1249: 'sleet', 1252: 'sleet',
  1279: 'snow', 1282: 'snow',
};

export function resolveForecastTileWeather(slot) {
  if (!slot?.available) return undefined;
  const { condition, weatherCode } = slot.day ?? {};
  const providerCode = hourlyNumber(weatherCode);
  const code = hourlyNumber(condition?.code) ?? ([2, 3, 95, 96, 97, 99].includes(providerCode) ? providerCode : null), text = String(condition?.text || '').trim().toLowerCase();
  if ([95, 96, 97, 99].includes(providerCode) || text === 'thunderstorm with hail') return 'storm';
  if ([68, 69, 71, 73, 75, 77, 85, 86, 89, 90].includes(providerCode ?? code) ||
    snowPrecipitationProfile({ kind: slot.day?.precipitationForm ?? slot.day?.precipitationKind, code: code ?? providerCode, text }) === 'blizzard') return 'snow';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(providerCode ?? code)) return 'rain';
  if (Number(weatherCode) === 1 || code === 1 || /^(mainly clear|mostly clear|fair)$/.test(text)) return 'partly-cloudy';
  const knownVisual = forecastSkyVisual[code] || forecastHazardVisual[resolveWeatherHazard(code, '')];
  if (knownVisual) return knownVisual;
  const hazard = resolveWeatherHazard(null, text);
  if (hazard) return forecastHazardVisual[hazard];
  if (/overcast|covered sky/.test(text)) return 'overcast';
  if (/partly cloudy|scattered|few clouds|broken clouds/.test(text)) return 'partly-cloudy';
  if (/cloudy/.test(text)) return 'cloudy';
  if (code === 0 ||
    /^(sunny|clear|clear sky|ясно|солнечно|klar|sonnig|bezchmurnie|безхмарно)$/.test(text)) return 'clear';
  return undefined;
}

function resolveForecastPrecipitationForm(day, weather) {
  const code = hourlyNumber(day?.condition?.code);
  const providerCode = hourlyNumber(day?.weatherCode) ?? code;
  const text = String(day?.condition?.text || '').toLowerCase();
  const forms = [day?.precipitationForm, day?.precipitationKind];
  if (snowPrecipitationProfile({ kind: forms[0] ?? forms[1], code: code ?? providerCode, text }) === 'blizzard') return 'blizzard';
  if (forms.includes('hail') || [89, 90, 96, 99].includes(providerCode) || [1237, 1261, 1264].includes(code) || /\bhail\b|град|hagel/.test(text)) return 'hail';
  // The MET Norway adapter also uses code 67 for explicitly mixed precipitation.
  const explicit = forms.find(form => ['wet-snow', 'mixed', 'sleet'].includes(form));
  if (forms.includes('freezing-rain') || [56, 57, 66].includes(providerCode) || (providerCode === 67 && !explicit) ||
      [1168, 1171, 1198, 1201].includes(code) || /freezing (?:rain|drizzle)|gefrierend|ледян.{0,6}дожд|крижан.{0,6}дощ/.test(text)) return 'freezing-rain';
  if (explicit) return explicit === 'wet-snow' ? explicit : 'sleet';
  if ([68, 69].includes(providerCode)) return 'sleet';
  if (/wet snow|nassschnee|мокр\p{L}*\s*(?:снег|сніг)/iu.test(text)) return 'wet-snow';
  if (forecastPrecipitationForms[code]) return forecastPrecipitationForms[code];
  if (weather === 'snow' && snowPrecipitationProfile({ kind: forms[0] ?? forms[1], code: providerCode, text }) === 'heavy-snow') return 'heavy-snow';
  if ((weather === 'rain' || weather === 'storm') && ([65, 82, 97].includes(providerCode) ||
      [1192, 1195, 1246, 1276].includes(code) || /heavy (?:rain|showers)|starkregen|сильн.{0,8}(?:дожд|дощ)|злив/.test(text))) return 'heavy-rain';
  if ([51, 53, 55].includes(providerCode) || /drizzle|niesel|морось|мряк/.test(text)) return 'drizzle';
  return undefined;
}

function validRainTier(value) {
  const tier = hourlyNumber(value);
  return Number.isInteger(tier) && tier >= 0 && tier <= 3 ? tier : undefined;
}

function forecastRainDensity(day, form = day?.precipitationForm ?? day?.precipitationKind, rateMmPerHour = day?.precipitationRateMmPerHour) {
  return Math.max(validRainTier(day?.rainDensityTier) ?? 0, rainDensityTier({
    form, weatherCode: day?.weatherCode, conditionCode: day?.condition?.code, text: day?.condition?.text,
    rateMmPerHour,
  }));
}

function rainTierForForecast(day, weather, form) {
  if (form === 'hail' || !(weather === 'rain' || weather === 'storm' || ['sleet', 'wet-snow', 'freezing-rain'].includes(form))) {
    return undefined;
  }
  return forecastRainDensity(day, form);
}

function periodRainTier(details, hours, period) {
  if (!details) return undefined;
  const tierFor = day => {
    const weather = resolveForecastTileWeather({ available: true, day });
    return rainTierForForecast(day, weather, resolveForecastPrecipitationForm(day, weather));
  };
  let tier = tierFor(details);
  // A rainy period can represent its strongest hour without treating its accumulation as a rate.
  if (tier !== undefined) {
    for (const hour of Array.isArray(hours) ? hours : []) {
      if (hourlyNumber(hour.is_day) === (period === 'day' ? 1 : 0)) tier = Math.max(tier, tierFor(hour) ?? 0);
    }
  }
  return tier;
}

const FALLING_RAIN_BACKGROUND = `
  linear-gradient(154deg, rgb(189 217 238 / 18%), rgb(233 249 255 / 92%) 28%,
    rgb(171 205 225 / 50%) 49%, rgb(112 154 182 / 28%) 70%, rgb(171 202 225 / 15%))
`;

export const FORECAST_TILE_STYLES = `
.weather-forecast-card {
  --forecast-controls-height: 44px;
  grid-template-columns: minmax(0, 1fr);
  position: relative;
  min-inline-size: 0;
  display: grid;
  isolation: isolate;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date] {
  grid-area: 1 / 1;
  inline-size: 100%;
  min-block-size: 107px;
  padding: 8px 9px calc(var(--forecast-controls-height) + 10px) !important;
  gap: 4px !important;
  align-content: start;
  justify-content: start;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-period='night'] {
  background: linear-gradient(135deg, #0b1720, #263445) !important;
}

.weather-header-dropdown__forecast-pill[data-forecast-date][data-forecast-weather='overcast'] {
  --forecast-overcast-light: 151 162 169;
  --forecast-overcast-shade: 36 46 57;
  --forecast-overcast-base: #4c5964;

  background:
    radial-gradient(ellipse 103% 116% at 72% -16%, rgb(var(--forecast-overcast-light) / 32%), transparent),
    radial-gradient(ellipse 114% 120% at -17% 81%, rgb(var(--forecast-overcast-shade) / 26%), transparent),
    var(--forecast-overcast-base) !important;
}

.weather-header-dropdown__forecast-pill[data-forecast-weather='overcast'][data-forecast-period='night'] {
  --forecast-overcast-light: 75 89 101;
  --forecast-overcast-shade: 19 26 36;
  --forecast-overcast-base: #26313d;
}

.weather-forecast-card .weather-forecast-card__weekday {
  font-size: clamp(12px, 3.2vw, 14px);
  color: #fff1d9;
  font-weight: 400;
  letter-spacing: .01em;
  line-height: 1.15;
  text-transform: none;
  overflow-wrap: normal;
}

.weather-forecast-card .weather-forecast-card__condition {
  font-weight: 400;
  font-size: 11px;
  line-height: 1.18;
  font-style: normal;
  color: #d7d2c2;
}

.weather-forecast-card__periods {
  grid-area: 1 / 1;
  align-self: end;
  position: relative;
  z-index: 4;
  margin-inline: 5px;
  display: flex;
  justify-content: space-between;
  gap: 6px;
  pointer-events: none;
}

.weather-forecast-card__period {
  --forecast-glass-opacity: 14%;

  position: relative;
  isolation: isolate;
  appearance: none;
  box-sizing: border-box;
  flex: 0 1 clamp(44px, 36%, 58px);
  min-inline-size: min(44px, calc((100% - 6px) / 2));
  min-block-size: var(--forecast-controls-height);
  padding: 3px 2px;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 1px;
  border: 0;
  border-radius: 10px;
  outline: none;
  background: transparent;
  text-shadow:
    0 1px 2px rgb(3 12 10 / 94%),
    0 0 3px rgb(3 12 10 / 82%),
    0 0 7px rgb(3 12 10 / 48%);
  cursor: pointer;
  pointer-events: auto;
  text-align: center;
  white-space: nowrap;
  line-height: 1;
}

.weather-forecast-card__period[data-forecast-period-choice='day'] {
  --forecast-glass-light: 255 221 159;
  --forecast-glass-tint: 171 121 63;
  --forecast-glass-depth: 84 61 39;

  color: #fff0cf;
}

.weather-forecast-card__period[data-forecast-period-choice='night'] {
  --forecast-glass-light: 169 205 242;
  --forecast-glass-tint: 77 122 163;
  --forecast-glass-depth: 42 64 92;

  color: #e1efff;
}

.weather-forecast-card__period-glass {
  position: absolute;
  inset: 5px 1px;
  z-index: -1;
  border-radius: inherit;
  background: radial-gradient(
    ellipse 96% 120% at 30% 0%,
    rgb(var(--forecast-glass-light) / var(--forecast-glass-opacity)),
    rgb(var(--forecast-glass-tint) / var(--forecast-glass-opacity)) 60%,
    rgb(var(--forecast-glass-depth) / var(--forecast-glass-opacity))
  );
  -webkit-backdrop-filter: blur(3px) saturate(1.1);
  backdrop-filter: blur(3px) saturate(1.1);
  pointer-events: none;
}

/* Keep a little contrast under the text while the weather shows through the glass. */
.weather-forecast-card:has(> [data-forecast-weather]:not([data-forecast-weather='clear'])) {
  --forecast-controls-scrim: 12%;
}

.weather-forecast-card:has(> [data-forecast-period='night'][data-forecast-weather]:not([data-forecast-weather='clear'])) {
  --forecast-controls-scrim: 8%;
}

.weather-forecast-card__period[aria-pressed='true'] {
  --forecast-glass-opacity: 20%;
}

.weather-forecast-card__period:focus-visible > .weather-forecast-card__period-label {
  text-decoration: underline;
  text-underline-offset: .22em;
}

.weather-forecast-card__period:disabled {
  opacity: .63;
  cursor: default;
}

.weather-forecast-card__period strong {
  font-size: 13px;
  line-height: 1.08;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.weather-forecast-card__period-label {
  font-size: 10px;
  line-height: 1.05;
  letter-spacing: .015em;
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .weather-forecast-card__period {
    --forecast-glass-opacity: 78%;
  }

  .weather-forecast-card__period-glass {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .weather-forecast-card__period[data-forecast-period-choice='day'] {
    --forecast-glass-light: 94 71 42;
    --forecast-glass-tint: 56 41 27;
  }

  .weather-forecast-card__period[data-forecast-period-choice='night'] {
    --forecast-glass-light: 57 77 104;
    --forecast-glass-tint: 25 38 56;
  }

  .weather-forecast-card__period[aria-pressed='true'] {
    --forecast-glass-opacity: 94%;
  }
}

.weather-header-dropdown__forecast-pill[data-forecast-date] {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  min-block-size: 82px;
}

.weather-header-dropdown__forecast-pill > canvas.weather-header-dropdown__forecast-art {
  display: none;
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  z-index: 0;
  inline-size: 78%;
  block-size: 100%;
  pointer-events: none;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 42%);
  mask-image: linear-gradient(90deg, transparent, #000 42%);
  opacity: 0;
}

.weather-header-dropdown__forecast-pill[data-forecast-weather] > canvas.weather-header-dropdown__forecast-art {
  display: block;
}

.weather-header-dropdown__forecast-pill > canvas[data-forecast-scene='ready'] {
  opacity: .94;
}

.weather-header-dropdown__forecast-pill[data-forecast-date] > .weather-forecast-card__glass-backdrop {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(0deg, rgb(6 13 14 / var(--forecast-controls-scrim, 0%)) 0% 35%, transparent 61%);
}

.weather-header-dropdown__forecast-pill[data-forecast-date]::after {
  content: '';
  position: absolute;
  inset: 0;
  inset-block-end: calc(var(--forecast-controls-height) + 6px);
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(90deg,
    rgb(6 13 14 / 87%) 0%, rgb(6 13 14 / 69%) 43%, rgb(6 13 14 / 33%) 74%, transparent 100%);
  -webkit-mask-image: linear-gradient(#000 76%, transparent);
  mask-image: linear-gradient(#000 76%, transparent);
}

.weather-header-dropdown__forecast-pill[data-forecast-date] > :is(span, strong, em):not(.weather-forecast-rain, .weather-forecast-card__glass-backdrop) {
  position: relative;
  z-index: 3;
  text-shadow: 0 1px 3px rgb(3 9 10 / 65%);
}

/* Rain moves separately from the painted sky, including when that sky is still. */
.weather-forecast-rain {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: block;
  overflow: hidden;
  pointer-events: none;
}

.weather-forecast-rain--entering { animation: forecast-rain-in 220ms ease-out both; }
.weather-forecast-rain--leaving { animation: forecast-rain-out 220ms ease-out both; }
@keyframes forecast-rain-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes forecast-rain-out { from { opacity: 1; } to { opacity: 0; } }

.weather-forecast-rain__drop {
  position: absolute;
  inset: 0 auto 0 var(--drop-x);
  width: var(--drop-width);
  animation: forecast-rain-fall var(--drop-duration) linear var(--drop-phase) infinite paused;
}

.weather-forecast-rain__shape {
  position: absolute;
  display: block;
  top: var(--drop-origin);
  left: 0;
  width: 100%;
  height: var(--drop-height);
  transform: translateY(-100%) rotate(var(--drop-slant));
  transform-origin: 50% 50%;
}

.weather-forecast-rain__shape > canvas {
  display: block;
  position: absolute;
  left: -16.6667%;
  bottom: -16.6667%;
  width: 133.3333%;
}

/* The recovery layer also works before enhanced weather graphics load. */
.weather-scene-recovery__rain-drop[data-rain-wake]::after {
  content: '';
  position: absolute;
  width: 72%;
  background: linear-gradient(180deg, transparent, rgb(192 216 231 / 20%) 34%, rgb(211 231 242 / 48%) 73%, rgb(220 237 245 / 69%));
  clip-path: polygon(50% 0, 57% 31%, 68% 66%, 100% 100%, 0 100%, 32% 66%, 43% 31%);
  pointer-events: none;
}
.weather-forecast-rain[data-forecast-rain-active] .weather-forecast-rain__drop {
  animation-play-state: running;
}

@keyframes forecast-rain-fall {
  0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0; }
  8%, 93% { opacity: var(--drop-opacity); }
  48% { transform: var(--drop-path-mid); }
  72% { transform: var(--drop-path-late); }
  100% { transform: var(--drop-path-end); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .weather-forecast-rain { opacity: .85; }
  .weather-forecast-rain__drop { animation-duration: calc(var(--drop-duration) * ${(1.24 / reducedRainSpeedRatio).toFixed(3)}); }
  .weather-forecast-rain[data-rain-tier='0'] .weather-forecast-rain__drop:nth-child(n + 10),
  .weather-forecast-rain[data-rain-tier='1'] .weather-forecast-rain__drop:nth-child(n + 16),
  .weather-forecast-rain[data-rain-tier='2'] .weather-forecast-rain__drop:nth-child(n + 25),
  .weather-forecast-rain[data-rain-tier='3'] .weather-forecast-rain__drop:nth-child(n + 33) { display: none; }
}

.weather-header-dropdown__forecast-pill[data-forecast-date]:focus-visible {
  outline: 2px solid #d6bd82;
  outline-offset: -3px;
}
`;

export function resolveForecastCloudCover(forecastDay) {
  const percent = value => value === null || value === undefined || (typeof value === 'string' && !value.trim()) || !Number.isFinite(Number(value))
    ? null : Math.max(0, Math.min(100, Number(value)));
  for (const value of [forecastDay?.day?.cloud, forecastDay?.day?.cloud_cover, forecastDay?.day?.avgcloud]) {
    const cloud = percent(value);
    if (cloud !== null) return cloud;
  }
  const hours = Array.isArray(forecastDay?.hour) ? forecastDay.hour : [];
  const clouds = hours.map(hour => percent(hour?.cloud ?? hour?.cloud_cover)).filter(value => value !== null);
  return clouds.length ? clouds.reduce((sum, cloud) => sum + cloud, 0) / clouds.length : null;
}

export function forecastTileSceneProps(slot) {
  const weather = resolveForecastTileWeather(slot);
  if (!weather) return {};
  const day = slot.day;
  const windLayers = slot.forecastHour ? slot.forecastHour.cloudWindLayers : day.cloudWindLayers;
  const cloudSurfaceSpeed = slot.forecastHour ? null : day.cloudSurfaceWind?.speedKph;
  const precipitationForm = resolveForecastPrecipitationForm(day, weather);
  const rainTier = rainTierForForecast(day, weather, precipitationForm);
  const hailMm = precipitationForm === 'hail' ? hailSizeMm(day) : null;
  const number = value => value == null || value === '' || !Number.isFinite(Number(value)) ? undefined : Number(value);
  return {
    'data-forecast-weather': weather,
    'data-forecast-cloud': resolveForecastCloudCover(slot) ?? undefined,
    ...(number(day.avgvis_km) === undefined ? {} : { 'data-forecast-visibility': number(day.avgvis_km) }),
    'data-forecast-wind': number(day.avgwind_kph ?? day.maxwind_kph),
    ...(number(cloudSurfaceSpeed) !== undefined ? { 'data-forecast-cloud-surface-speed': number(cloudSurfaceSpeed) } : {}),
    'data-forecast-direction': (slot.period ? normalizePrecipitationBearing(day.wind_degree)
      : forecastWindBearing(day.wind_degree, slot.hour)) ?? undefined,
    'data-forecast-gust': number(day.gust_kph ?? day.maxgust_kph),
    'data-forecast-vertical-wind': number(day.verticalWindMps),
    ...(number(day.surfacePressure) !== undefined && number(day.temp_c) !== undefined ? {
      'data-forecast-surface-pressure': number(day.surfacePressure), 'data-forecast-temperature': number(day.temp_c),
    } : {}),
    ...(number(day.precipitationRateMmPerHour) !== undefined ? { 'data-forecast-rate': number(day.precipitationRateMmPerHour) } : {}),
    'data-forecast-precipitation': number(day.totalprecip_mm),
    'data-forecast-precipitation-form': precipitationForm,
    ...(hailMm === null ? {} : { 'data-forecast-hail-mm': hailMm }),
    ...(rainTier === undefined ? {} : { 'data-forecast-rain-tier': rainTier }),
    ...(day.cloudLayers ? { 'data-forecast-cloud-layers': JSON.stringify(day.cloudLayers) } : {}),
    ...(Array.isArray(windLayers) ? { 'data-forecast-cloud-wind-layers': JSON.stringify(windLayers) } : {}),
  };
}

const FORECAST_PERIOD_LABELS = {
  ru: { day: 'День', night: 'Ночь' },
  uk: { day: 'День', night: 'Ніч' },
  de: { day: 'Tag', night: 'Nacht' },
  en: { day: 'Day', night: 'Night' },
};

export function forecastPeriodLabel(locale, period) {
  return (FORECAST_PERIOD_LABELS[locale] || FORECAST_PERIOD_LABELS.en)[period === 'night' ? 'night' : 'day'];
}

export function forecastSlotForPeriod(slot, requestedPeriod) {
  if (!slot?.available) return slot;
  if (requestedPeriod == null && slot.forecastClock) return forecastAtClock(slot);
  const period = requestedPeriod === 'night' ? 'night' : 'day';
  const day = slot.day;
  const sample = day.periods?.[period];
  // A whole-day aggregate cannot fill an unavailable daytime/nighttime period.
  // Legacy daily-only forecasts retain their daily details in the default view.
  const details = sample || (!day.periods && period === 'day' ? day : null);
  const direction = details ? forecastWindBearing(details.wind_degree, slot.hour, sample ? period : undefined) : null;
  const temperature = period === 'night' ? 'mintemp' : 'maxtemp';
  return {
    ...slot,
    period,
    ...(sample ? { hour: undefined } : {}),
    day: {
      ...day,
      ...sample,
      temp_c: sample?.temp_c ?? day[temperature + '_c'],
      temp_f: sample?.temp_f ?? day[temperature + '_f'],
      avgwind_kph: details?.avgwind_kph ?? null,
      maxwind_kph: details?.maxwind_kph ?? null,
      maxwind_mph: details?.maxwind_mph ?? null,
      feelslike_c: details?.feelslike_c ?? null,
      feelslike_f: details?.feelslike_f ?? null,
      avghumidity: details?.avghumidity ?? null,
      pressure_mb: details?.pressure_mb ?? null,
      pressure_in: details?.pressure_in ?? null,
      avgvis_km: details?.avgvis_km ?? null,
      avgvis_miles: details?.avgvis_miles ?? null,
      gust_kph: details?.gust_kph ?? details?.maxgust_kph ?? null,
      gust_mph: details?.gust_mph ?? details?.maxgust_mph ?? null,
      verticalWindMps: details?.verticalWindMps ?? null,
      // Do not pair a daily pressure or rate with another period's temperature.
      surfacePressure: sample?.temp_c != null ? sample.surfacePressure ?? null : null,
      precipitationRateMmPerHour: details?.precipitationRateMmPerHour ?? null,
      wind_degree: direction,
      rainDensityTier: periodRainTier(details, slot.hour, period),
      cloudLayers: details?.cloudLayers ?? null,
      cloudWindLayers: details?.cloudWindLayers ?? null,
      cloudSurfaceWind: details?.cloudSurfaceWind ?? null,
      ...(sample ? {
        cloud: resolveForecastCloudCover({ day: sample }),
        cloud_cover: null,
        avgcloud: sample.avgcloud ?? null,
        weatherCode: sample.weatherCode ?? sample.condition?.code ?? null,
        precipitationKind: sample.precipitationKind ?? null,
        precipitationForm: sample.precipitationForm ?? null,
        hailDiameterMm: sample.hailDiameterMm ?? sample.hailSizeMm ?? null,
        hailSizeMm: null,
        largeHail: sample.largeHail === true,
        totalprecip_mm: sample.totalprecip_mm ?? null,
        totalprecip_in: sample.totalprecip_in ?? null,
      } : {}),
    },
  };
}

export function renderWeatherCardRim({ jsx, jsxs }) {
  return jsxs('span', {
    className: 'weather-forecast-card__rim',
    'aria-hidden': true,
    children: [
      jsx('span', { className: 'weather-forecast-card__rim-segment' }),
      jsx('span', { className: 'weather-forecast-card__rim-segment' }),
    ],
  });
}

export function renderWeatherForecastTile({ jsx, jsxs }, {
  slot, weekday, locale, period, location, active, artVisible, condition, onToggle, onPeriodChange,
  selected = forecastSlotForPeriod(slot, period),
}) {
  const title = weekday.replace(/^\p{L}/u, letter => letter.toLocaleUpperCase(locale));
  const options = ['day', 'night'];
  const { lat, lon, tz_id: timeZone, timezone } = location ?? {};
  const skyTime = artVisible && slot.available
    ? selected.clockTimeMs ?? selected.forecastHour?.timeMs ?? resolveForecastPeriodMs(slot.date, timeZone || timezone, period)
    : null;
  const hasSkyContext = Number.isFinite(skyTime) && lat != null && lon != null && lat !== '' && lon !== '' &&
    Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180;
  return jsxs('div', {
    className: 'weather-forecast-card',
    role: 'group',
    'aria-label': title,
    children: [
      jsxs('button', {
        type: 'button',
        className: `weather-header-dropdown__forecast-pill${active ? ' is-active' : ''}`,
        'data-forecast-date': slot.date,
        'data-forecast-period': period,
        'data-forecast-phase': selected?.clockPhase,
        'data-forecast-sample': selected?.forecastHour?.timeMs,
        'data-forecast-lunar-context': hasSkyContext ? [skyTime, Number(lat), Number(lon)].join(',') : undefined,
        ...forecastTileSceneProps(selected),
        'aria-pressed': active,
        disabled: !slot.available,
        onClick: onToggle,
        children: [
          artVisible && jsx('canvas', { className: 'weather-header-dropdown__forecast-art', 'aria-hidden': true }),
          jsx('span', { className: 'weather-forecast-card__weekday', children: title }),
          jsx('em', { className: 'weather-forecast-card__condition', children: condition }),
          artVisible && jsx('span', { className: 'weather-forecast-card__glass-backdrop', 'aria-hidden': true }),
        ],
      }),
      jsx('div', {
        className: 'weather-forecast-card__periods',
        children: options.map(option => {
          const value = forecastSlotForPeriod(slot, option)?.day?.temp_c;
          const temperature = slot.available && Number.isFinite(Number(value)) && value != null ? `${Math.round(value)}°C` : '—';
          const label = forecastPeriodLabel(locale, option);
          return jsxs('button', {
            type: 'button',
            className: 'weather-forecast-card__period',
            'data-forecast-period-choice': option,
            'aria-pressed': slot.available && period === option,
            'aria-label': `${label}, ${temperature}`,
            disabled: !slot.available,
            onClick: () => onPeriodChange(option),
            children: [
              jsx('strong', { children: temperature }),
              jsx('span', { className: 'weather-forecast-card__period-label', children: label }),
              jsx('span', { className: 'weather-forecast-card__period-glass', 'aria-hidden': true }),
            ],
          }, option);
        }),
      }),
      renderWeatherCardRim({ jsx, jsxs }),
    ],
  }, slot.date);
}

export function createForecastTileSceneRef() {
  const url = new URL('../../assets/js/weather-forecast-tile-scenes.js', import.meta.url);
  url.search = new URL(import.meta.url).search;
  let revision = 0, dispose;
  return list => {
    const current = ++revision;
    dispose?.();
    dispose = undefined;
    if (!list) return;
    void import(url.href).then(module => {
      if (current === revision && list.isConnected) dispose = module.mountForecastTileScenes(list);
    }).catch(() => { /* Keep forecast text usable if optional scene art is unavailable. */ });
  };
}

function resolveForecastPeriodMs(date, timeZone, period, minutes = period === 'night' ? 0 : 720) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  const targetMs = Date.parse(date + 'T00:00:00Z') + minutes * 60_000;
  if (!Number.isFinite(targetMs) || new Date(targetMs).toISOString().slice(0, 10) !== date) return null;
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    let result = targetMs;
    for (let index = 0; index < 3; index += 1) {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(result)).map(part => [part.type, part.value]));
      const observed = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
        Number(parts.hour), Number(parts.minute), Number(parts.second));
      if (observed === targetMs) return result;
      result += targetMs - observed;
    }
  } catch {
    // An invalid timezone must not invent a forecast scene time.
  }
  return null;
}

export function resolveForecastNoonMs(date, timeZone) {
  return resolveForecastPeriodMs(date, timeZone, 'day');
}

export function resolveForecastSceneMeta(weatherMeta, forecastDay, timeZone) {
  const { observedAt, validAt, time, fetchedAt, latitude, longitude, timezone } = weatherMeta ?? {};
  const hour = forecastDay?.forecastHour;
  const sample = hour ?? forecastDay?.day;
  const form = sample && resolveForecastPrecipitationForm(sample, resolveForecastTileWeather({ available: true, day: sample }));
  const hailMm = form === 'hail' ? hailSizeMm(sample) : null;
  const rainTier = validRainTier(forecastDay?.day?.rainDensityTier);
  const forecastCloudLayers = hour ? hour.cloudLayers : forecastDay?.day?.cloudLayers;
  const cloudWindLayers = hour ? hour.cloudWindLayers : forecastDay?.day?.cloudWindLayers;
  const cloudSurfaceWind = hour ? null : forecastDay?.day?.cloudSurfaceWind;
  return {
    observedAt, validAt, time, fetchedAt, latitude, longitude, timezone,
    cloudCover: resolveForecastCloudCover(forecastDay),
    cloudLayers: null,
    ...(forecastCloudLayers ? { forecastCloudLayers } : {}),
    ...(Array.isArray(cloudWindLayers) ? { cloudWindLayers } : {}),
    ...(cloudSurfaceWind ? { cloudSurfaceWind } : {}),
    appearanceTimeMs: forecastDay?.clockTimeMs ?? hour?.timeMs ?? resolveForecastPeriodMs(forecastDay?.date, timeZone, forecastDay?.period),
    ...(!hour && sample?.weatherCode != null ? { weatherCode: sample.weatherCode } : {}),
    ...(forecastDay?.clockPhase ? { forecastPhase: forecastDay.clockPhase } : {}),
    ...(forecastDay?.period ? { forecastPeriod: forecastDay.period } : {}),
    ...(rainTier === undefined ? {} : { rainDensityTier: rainTier }),
    ...(forecastDay?.day?.surfacePressure != null ? { surfacePressure: forecastDay.day.surfacePressure } : {}),
    ...(forecastDay?.day?.verticalWindMps != null ? { verticalWindMps: forecastDay.day.verticalWindMps } : {}),
    ...(form === 'blizzard' && !hour ? { precipitationRateMmPerHour: hourlyNumber(sample?.precipitationRateMmPerHour) } : {}),
    ...(hour ? {
      forecastHour: true,
      validAt: hour.timeMs,
      precipitation: hourlyNumber(hour.precip_mm),
      precipitationRateMmPerHour: hourlyNumber(hour.precipitationRateMmPerHour),
      precipitationKind: hour.precipitationKind,
      weatherCode: hour.weatherCode ?? hour.condition?.code,
    } : {}),
    ...(['heavy-snow', 'wet-snow', 'blizzard', 'hail'].includes(form) ? { precipitationKind: form } : {}),
    ...(hailMm === null ? {} : { hailDiameterMm: hailMm }),
  };
}

export function buildForecastSceneContext(projected, date, presentation, geoState, timeZone) {
  const meta = projected?.weatherMeta;
  const appearanceTimeMs = meta?.forecastHour || meta?.forecastPhase ? meta.appearanceTimeMs
    : projected ? resolveForecastPeriodMs(date, timeZone, meta?.forecastPeriod) : null;
  if (!Number.isFinite(appearanceTimeMs)) return { presentation, geoState, forecast: false };
  const isDay = projected.current?.is_day === 1;
  return {
    forecast: true,
    geoState: { ...geoState, appearanceTimeMs },
    presentation: {
      ...presentation,
      dominantKind: isDay ? 'sun' : 'moon',
      sun: { ...presentation?.sun, active: isDay, opacity: isDay ? 1 : 0 },
      moon: { ...presentation?.moon, active: !isDay, opacity: isDay ? 0 : 1 },
    },
  };
}

export const HEADER_WEATHER_RECOVERY_STYLES = `
.weather-wind-reading,
.weather-wind-compass {
  display: inline-flex;
  align-items: center;
  gap: .28em;
  min-inline-size: 0;
}
.weather-wind-reading__speed {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.weather-wind-reading--expanded {
  display: flex;
  justify-content: space-between;
  gap: .4em;
}
.weather-wind-reading--expanded .weather-wind-compass {
  color: #ffe4ab;
  font-size: .73em;
  font-weight: 600;
  line-height: 1.15;
}
.weather-wind-compass__dial {
  display: block;
  inline-size: 1.55em;
  block-size: 1.55em;
  flex: 0 0 auto;
}
.weather-wind-compass[data-weather-wind-compass='unavailable'] .weather-wind-compass__dial {
  opacity: .58;
}
.weather-wind-compass__glint {
  opacity: .48;
  animation: weather-compass-glint 5.4s ease-in-out infinite;
}
.weather-wind-compass__needle-motion {
  transform-box: view-box;
  transform-origin: center;
}
@keyframes weather-compass-glint {
  0%, 100% { opacity: .35; }
  50% { opacity: .92; }
}
@media (prefers-reduced-motion: reduce) {
  .weather-wind-compass__glint { animation: none; }
}
.weather-header-dropdown__details-grid {
  grid-auto-rows: clamp(56px, calc(51px + 1.3vw), 59px);
}
.weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card {
  display: grid;
  align-content: center;
  min-inline-size: 0;
  min-block-size: 0;
  gap: 4px;
  padding: 5px 10px;
}
.weather-header-dropdown__detail-card > span {
  font-size: clamp(8px, 2.2vw, 9.5px);
  font-weight: 400;
  letter-spacing: .08em;
  line-height: 1.16;
  overflow-wrap: anywhere;
}
.weather-header-dropdown__detail-card > strong {
  font-size: clamp(11px, 2.85vw, 14px);
  font-weight: 400;
  line-height: 1.22;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card--wind {
  grid-template: 'label direction' min-content 'speed direction' min-content / max-content minmax(0, 1fr);
  padding: 4px 8px;
  align-items: center;
}

.weather-header-dropdown__detail-card--wind > span:first-child { grid-area: label; }
.weather-header-dropdown__detail-card--wind > strong,
.weather-header-dropdown__detail-card--wind .weather-wind-reading { display: contents; }
.weather-header-dropdown__detail-card--wind .weather-wind-reading__speed { grid-area: speed; }

.weather-header-dropdown__detail-card--wind .weather-wind-compass {
  grid-area: direction;
  font-weight: inherit;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 2px;
  font-size: clamp(8.5px, 2.2vw, 10px);
  line-height: 1.08;
  text-align: center;
}

.weather-header-dropdown__detail-card--wind .weather-wind-compass__dial {
  inline-size: clamp(18px, 5vw, 22px);
  block-size: clamp(18px, 5vw, 22px);
}

.weather-header-dropdown__detail-card--wind .weather-wind-compass__direction {
  max-inline-size: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
  text-wrap: balance;
}

:host([data-weather-variant='header']) .weather-header-preview .weather-header-state--recovery {
  position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important;
  min-width: 0 !important; min-height: 0 !important; box-sizing: border-box !important;
  padding: 4px 8px !important; overflow: hidden !important; pointer-events: none !important; z-index: 50 !important;
}
:host([data-weather-variant='header']) .weather-header-preview .weather-header-state--recovery .weather-header-state__inner {
  display: flex !important; align-items: center !important; justify-content: center !important;
  width: 100% !important; min-width: 0 !important; max-height: 100% !important;
  padding: 0 !important; overflow: hidden !important; pointer-events: none !important;
}
:host([data-weather-variant='header']) .weather-header-preview .weather-header-state--recovery .weather-header-state__inner--error .weather-header-state__notice {
  margin: 0 !important; padding: 0 !important; overflow-wrap: anywhere; text-align: center;
  font-size: 10px !important; line-height: 1.25 !important; letter-spacing: 0 !important; text-transform: none !important;
}
:host([data-weather-variant='header']) .weather-header-preview .weather-header-state--recovery .weather-header-state__inner--geolocation {
  flex-direction: column !important; gap: 4px !important; padding-bottom: 24px !important; box-sizing: border-box !important;
}
:host([data-weather-variant='header']) .weather-header-preview .weather-header-state--recovery .weather-header-state__geolocation {
  pointer-events: auto !important; min-height: 24px !important; max-width: 100% !important; margin: 0 !important;
  padding: 3px 10px !important; border: 1px solid #d6c38a88 !important; border-radius: 999px !important;
  background: #0a2419cc !important; color: #fff2c5 !important; font-size: 11px !important; line-height: 1.25 !important;
  letter-spacing: 0 !important; text-transform: none !important; cursor: pointer;
}
:host([data-weather-variant='header']) .weather-header-preview .weather-header-state--recovery .weather-header-state__geolocation:focus-visible {
  outline: 2px solid #fff2c5; outline-offset: 2px;
}
.weather-header-dropdown-frame {
  --weather-dropdown-radius: 28px;
  --weather-dropdown-corner-offset: calc(var(--weather-dropdown-radius) * 0.293);
  position: absolute;
  inset: calc(100% + 14px) auto auto 0;
  z-index: 44;
  width: min(520px, 100vw - 32px);
}
.weather-header-dropdown-frame > .weather-header-dropdown {
  position: relative;
  inset: auto;
  width: 100%;
  transform: none;
  border-radius: var(--weather-dropdown-radius);
}
.weather-header-dropdown-frame > .weather-header-dropdown__close {
  position: absolute;
  inset: var(--weather-dropdown-corner-offset) var(--weather-dropdown-corner-offset) auto auto;
  translate: 50% -50%;
  z-index: 150;
}
@media (width <= 900px) {
  .weather-header-dropdown-frame {
    left: 50%;
    width: min(420px, 100vw - 32px);
    transform: translateX(-50%);
  }
}
.weather-scene-recovery,
:host([data-weather-variant='header']) .weather-header-preview .weather-scene-recovery,
:host([data-weather-variant='header']) .weather-header-dropdown .weather-scene-recovery {
  position: absolute; inset: 0; overflow: hidden !important; pointer-events: none; isolation: isolate;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 24%, #000 76%, transparent) !important;
  mask-image: linear-gradient(90deg, transparent, #000 24%, #000 76%, transparent) !important;
}
.weather-scene-recovery:has(> [data-weather-rain-coverage='full']),
:host([data-weather-variant='header']) :is(.weather-header-preview, .weather-header-dropdown)
  .weather-scene-recovery:has(> [data-weather-rain-coverage='full']) {
  -webkit-mask-image: none !important;
  mask-image: none !important;
}
.weather-scene-recovery:has(> [data-weather-rain-coverage='full']) > :not([data-weather-rain-coverage='full']) {
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 24%, #000 76%, transparent);
  mask-image: linear-gradient(90deg, transparent, #000 24%, #000 76%, transparent);
}
.weather-scene-recovery__clouds { position: absolute; inset: -18% -8% 0; }
.weather-scene-recovery__clouds:is([data-weather-cloud-procedural-ready], [data-cloud-handoff]) > .weather-scene-recovery__cloud {
  display: none;
}
.weather-scene-recovery__cloud {
  position: absolute; top: 0; left: -16%; width: 72%; aspect-ratio: 2;
  background: url('/assets/images/weather/cloud-cumulus-natural.webp') center / contain no-repeat;
  opacity: .52; filter: brightness(1.17) saturate(.82);
}
.weather-scene-recovery__cloud-shape {
  display: none; position: absolute; inset: 0;
  background-position: center; background-size: contain; background-repeat: no-repeat;
}
.weather-scene-recovery__cloud[data-cloud-morph] > .weather-scene-recovery__cloud-shape {
  display: block;
}
.weather-scene-recovery__cloud-shape + .weather-scene-recovery__cloud-shape {
  mix-blend-mode: plus-lighter;
}
.weather-scene-recovery__cloud:nth-child(2) { left: 24%; top: 8%; opacity: .45; }
.weather-scene-recovery__cloud:nth-child(3) {
  left: 62%; top: -8%; width: 49%; opacity: .4; filter: brightness(1.12) saturate(.72);
  background-image: url('/assets/images/weather/cloud-deck-natural.webp');
}
.weather-scene-recovery:is(.weather-scene-recovery--rainy,.weather-scene-recovery--snowy,.weather-scene-recovery--foggy) .weather-scene-recovery__cloud {
  background-image: url('/assets/images/weather/cloud-deck-natural.webp');
}
.weather-scene-recovery:is(.weather-scene-recovery--rainy,.weather-scene-recovery--stormy) .weather-scene-recovery__cloud {
  filter: contrast(1.09) brightness(.84) saturate(.63);
}
.weather-scene-recovery--snowy .weather-scene-recovery__cloud { filter: brightness(1.02) saturate(.78); }
.weather-scene-recovery--night .weather-scene-recovery__cloud {
  filter: brightness(.43) sepia(.28) saturate(1.12) hue-rotate(150deg);
}
.weather-scene-recovery--unknown .weather-scene-recovery__cloud { filter: brightness(.65) saturate(.4); }
[data-weather-overcast-deck] .weather-scene-recovery__cloud {
  width: 86%;
  background-image: url('/assets/images/weather/cloud-deck-natural.webp');
  filter: contrast(1.07) brightness(.94) saturate(.63);
}
[data-weather-overcast-deck]:not(.weather-scene-recovery--night,.weather-scene-recovery--unknown) .weather-scene-recovery__cloud:nth-child(2) {
  filter: contrast(1.16) brightness(1.02) saturate(.66);
}
[data-weather-overcast-deck].weather-scene-recovery--night .weather-scene-recovery__cloud {
  filter: brightness(.51) saturate(.64) hue-rotate(10deg);
}
.weather-scene-recovery--foggy .weather-scene-recovery__clouds { inset: 14% -13% -17%; opacity: .58; filter: blur(3px); }
.weather-scene-recovery__overcast-surface {
  --overcast-light: 195 204 213;
  --overcast-mid: 117 128 140;
  --overcast-dark: 35 46 58;
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse at 70% 26%, rgb(var(--overcast-light) / 17%), transparent 72%),
    radial-gradient(ellipse at 8% 68%, rgb(var(--overcast-dark) / 15%), transparent 72%),
    linear-gradient(164deg, rgb(var(--overcast-mid) / 11%), rgb(var(--overcast-mid) / 19%));
  -webkit-mask-image: linear-gradient(180deg, transparent, #000 23% 72%, transparent);
  mask-image: linear-gradient(180deg, transparent, #000 23% 72%, transparent);
}
.weather-scene-recovery--night .weather-scene-recovery__overcast-surface {
  --overcast-light: 89 105 121;
  --overcast-mid: 55 66 82;
  --overcast-dark: 14 21 32;
}
.weather-scene-recovery--unknown .weather-scene-recovery__overcast-surface {
  --overcast-light: 127 139 150;
  --overcast-mid: 80 93 105;
}
.weather-scene-recovery--night:is(.weather-scene-recovery--rainy,.weather-scene-recovery--snowy,.weather-scene-recovery--stormy) .weather-scene-recovery__cloud:nth-child(n) {
  filter: brightness(.39) sepia(.25) saturate(.9) hue-rotate(156deg);
}
.weather-scene-recovery .weather-scene-recovery__cloud[data-cloud-morph] {
  background-image: none; isolation: isolate;
}
[data-weather-renderer='primary'] { width:100%; height:100%; transition:opacity .4s ease; }
[data-weather-renderer='primary'][data-weather-visible='false'] { opacity:0!important; pointer-events:none!important; transition:none!important; }
@media(prefers-reduced-motion:reduce) { [data-weather-renderer='primary'] { transition:none!important; } }
.weather-scene-recovery__orb {
  position: absolute; left: 50%; top: 18%; width: min(26%, 120px); aspect-ratio: 1;
  border-radius: 50%; transform: translateX(-50%);
  background: radial-gradient(circle at 35% 30%, #fffde5 0%, #ffdc81 42%, #ee9e31 76%, #d77525 100%);
  box-shadow: 0 0 22px #ffce6055, 0 0 48px #f1b74222;
  animation: weatherRecoveryOrbGlow 5s ease-in-out infinite alternate;
}
.weather-scene-recovery--night .weather-scene-recovery__orb {
  background: radial-gradient(circle at 28% 36%, #adb2ba 0 6%, transparent 7%), radial-gradient(circle at 65% 60%, #9299a4 0 9%, transparent 10%), radial-gradient(circle at 38% 30%, #f3f1e5, #a8b0bd 75%, #6f7c8b);
  box-shadow: 0 0 20px #dce9ff33;
}
.weather-scene-recovery__precipitation { position: absolute; inset: 25% 0 0; opacity: .78; overflow: hidden; }
.weather-scene-recovery__precipitation[data-weather-rain-coverage='full'] { inset: 0; opacity: .94; }
.weather-scene-recovery__precipitation[data-weather-rain-coverage='full'] .weather-scene-recovery__rain-drop::before {
  transform: rotate(var(--rain-slant, 0deg));
}
.weather-scene-recovery__rain-drop[data-rain-wake]::after {
  top: calc(var(--rain-size) * .28);
  left: 50%;
  height: clamp(1.7px, var(--rain-wake-size), 11px);
  transform-origin: 50% 100%;
  transform: translate(-50%, -100%) rotate(var(--rain-slant, 0deg));
}
.weather-scene-recovery__rain-drop {
  position: absolute; left: var(--rain-x); top: var(--rain-start); width: var(--rain-size); height: 100%;
  animation: weatherRecoveryRain var(--rain-duration) linear var(--rain-delay) infinite;
}
.weather-scene-recovery__rain-drop::before {
  content: ''; display: block; width: 100%; aspect-ratio: var(--rain-aspect, 1.14);
  border-radius: 52% 52% 42% 42% / 63% 63% 39% 39%;
  background: ${FALLING_RAIN_BACKGROUND};
}
.weather-scene-recovery__snow-flake::before {
  aspect-ratio: 1;
  border-radius: 0;
  animation: weatherRecoverySnowTurn var(--rain-duration) ease-in-out var(--rain-delay) infinite alternate;
  background: radial-gradient(ellipse at 42% 38%, #fff, #dceffaac 56%, #bdd5e755);
  clip-path: var(--snow-grain);
}
.weather-scene-recovery__snow-flake[data-crystal='wet']::before {
  background: var(--rain-snow-texture) center / contain no-repeat;
}
.weather-scene-recovery__precipitation[data-recovery-form='hail'] .weather-scene-recovery__rain-drop::before {
  border-radius: 47% 54% 42% 55% / 50% 46% 55% 48%;
  aspect-ratio: 1.06;
  background: radial-gradient(circle at 34% 28%, #f5fcff, #b9d1db 48%, #66858d 92%);
}
.weather-scene-recovery__precipitation[data-recovery-form='drizzle'] .weather-scene-recovery__rain-drop {
  width: calc(var(--rain-size) * .67);
}
.weather-scene-recovery--stormy::after,
:host([data-weather-variant='header']) .weather-header-preview .weather-scene-recovery--stormy::after {
  content: ''; position: absolute; top: 28%; left: 58%; width: 9%; height: 35%; opacity: 0;
  clip-path: polygon(50% 0, 10% 58%, 45% 55%, 25% 100%, 95% 35%, 56% 40%, 78% 0) !important;
  background: #eef4ff; filter: drop-shadow(0 0 8px #c4e6ff); animation: weatherRecoveryLightning 17s linear infinite;
}
@keyframes weatherRecoveryOrbGlow { from { filter: brightness(.96); } to { filter: brightness(1.08); } }
@keyframes weatherRecoveryRain {
  0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0; }
  14%, 83% { opacity: .9; }
  48% { transform: var(--rain-path-mid); }
  72% { transform: var(--rain-path-late); }
  100% { transform: var(--rain-path-end); opacity: 0; }
}
@keyframes weatherRecoverySnowTurn {
  from { transform: rotate(var(--rain-snow-angle)) scaleX(.71); }
  to { transform: rotate(calc(var(--rain-snow-angle) + 108deg)) scaleX(1); }
}
@keyframes weatherRecoveryLightning {
  0%, 62%, 62.6%, 63.2%, 100% { opacity: 0; }
  62.1% { opacity: .76; }
  62.8% { opacity: .34; }
}
@media (prefers-reduced-motion: reduce) {
  .weather-scene-recovery__rain-drop { animation-duration: calc(var(--rain-duration) * var(--rain-gentle, 1.6)); }
  .weather-scene-recovery__rain-drop[data-rain-wake]::after { display: none; }
  .weather-scene-recovery__precipitation:not([data-rain-tier='2'], [data-rain-tier='3']) .weather-scene-recovery__rain-drop:nth-child(n + 7),
  .weather-scene-recovery__precipitation[data-rain-tier='2'] .weather-scene-recovery__rain-drop:nth-child(n + 12),
  .weather-scene-recovery__precipitation[data-rain-tier='3'] .weather-scene-recovery__rain-drop:nth-child(n + 17) { display:none; }
  .weather-scene-recovery__snow-flake::before { animation-duration: calc(var(--rain-duration) * var(--snow-gentle, 2)); }
  .weather-scene-recovery--stormy::after,
  :host([data-weather-variant='header']) .weather-header-preview .weather-scene-recovery--stormy::after { animation: none; }
}
.weather-scene-recovery--effects::after,
.weather-scene-recovery--stormy:has(> canvas[data-weather-lightning-ready])::after,
:host([data-weather-variant='header']) .weather-header-preview .weather-scene-recovery--stormy:has(> canvas[data-weather-lightning-ready])::after { display: none !important; }
.weather-scene-recovery__lightning-art { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.weather-scene-recovery--primary-lightning {
  z-index: 1;
  -webkit-mask-image: none !important;
  mask-image: none !important;
}
`;

export function resolveWeatherSceneFallback(weather, { getSolarPhase, now = Date.now } = {}) {
  if (!weather?.current) return null;
  const current = weather.current;
  const code = Number(current.condition?.code);
  const text = String(current.condition?.text || '').toLowerCase();
  let phase;
  const appearanceTime = weather.weatherMeta?.appearanceTimeMs;
  try {
    // A current sky callback must not overwrite a selected future forecast's time.
    if (!Number.isFinite(appearanceTime)) phase = getSolarPhase?.(now());
  } catch { /* A failed optional clock leaves the valid provider day flag usable. */ }
  if (!['day', 'night', 'dawn', 'sunset'].includes(phase?.phase)) {
    const coordinate = value => (typeof value === 'number' || typeof value === 'string' && value.trim()) && Number.isFinite(Number(value)) ? Number(value) : NaN;
    const latitude = coordinate(weather.location?.lat ?? weather.weatherMeta?.latitude);
    const longitude = coordinate(weather.location?.lon ?? weather.weatherMeta?.longitude);
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
      try { phase = resolveSolarPhase?.(Number.isFinite(appearanceTime) ? appearanceTime : now(), null, latitude, longitude); }
      catch { /* Unknown astronomy stays neutral instead of inventing local fixed hours. */ }
    }
  }
  const astronomical = ['day', 'night', 'dawn', 'sunset'].includes(phase?.phase);
  const night = astronomical ? Number.isFinite(phase.starOpacity) ? phase.starOpacity > .02 : phase.phase === 'night'
    : Number.isFinite(appearanceTime) ? null
      : current.is_day === 0 || current.is_day === '0' ? true : current.is_day === 1 || current.is_day === '1' ? false : null;
  const meta = weather.weatherMeta;
  // Use the same precipitation codes as the selected tile and hourly icon.
  // Some providers describe the cloud cover in condition.text during a shower.
  const weatherCode = meta?.weatherCode ?? current.weatherCode;
  const sky = resolveForecastTileWeather({ available: true, day: { condition: current.condition, weatherCode } });
  const hazard = sky === 'storm' ? 'stormy' : sky === 'rain' ? 'rainy' : sky === 'snow' ? 'snowy'
    : resolveWeatherHazard(code, text);
  const blizzard = hazard !== 'stormy' && snowPrecipitationProfile({
    kind: current.precipitationForm ?? current.precipitationKind ?? meta?.precipitationKind,
    code: current.condition?.code ?? weatherCode, text,
  }) === 'blizzard';
  const kind = blizzard ? 'snowy' : hazard || (sky === 'clear' ? 'clear' : 'cloudy');
  const high = !Number.isFinite(meta?.appearanceTimeMs) && (meta?.skyProfile === 'high' || meta?.skyProfile === 'thin-high');
  const overcast = !high && kind === 'cloudy' && (code === 1009 || code === 3 || /overcast|covered sky|пасмур|похмур|bedeckt/.test(text));
  const clouds = kind !== 'clear' && (!resolveCloudAppearance || resolveCloudAppearance(weather).opacity > 0);
  return {
    kind, night, overcast, clouds, ...(blizzard ? { blizzard } : {}),
    orb: !overcast && (kind === 'clear' || kind === 'cloudy' && sky === 'partly-cloudy'),
    precipitation: ['rainy', 'snowy', 'stormy'].includes(kind),
  };
}

function fallbackCloudRef(weather, now) {
  let node, controller, revision = 0;
  return element => {
    const current = ++revision;
    controller?.dispose({ preserveFrame: !element }); controller = null; node = element;
    if (!node) return;
    Promise.all([cloudMotionReady, loadProceduralCloudPainter(), weatherSceneSolarReady]).then(([motion, renderer]) => {
      if (current !== revision || node?.isConnected === false) return;
      if (!motion) {
        node.setAttribute('data-weather-cloud-raster-fallback', '');
        return;
      }
      if (renderer) controller = motion.createProceduralCloudMotion(node, weather, renderer, cloudAstronomy, now);
      if (!controller) {
        node.setAttribute('data-weather-cloud-raster-fallback', '');
        controller = motion.createFallbackCloudMotion(node, weather);
      }
    }).catch(() => {
      if (current === revision && node) node.setAttribute('data-weather-cloud-raster-fallback', '');
    });
  };
}

let lightningModule;
function stormArtworkRef(seed) {
  let cleanup, revision = 0;
  return node => {
    const current = ++revision;
    cleanup?.(); cleanup = null;
    if (!node) return;
    if (!lightningModule) {
      const url = new URL('../../assets/js/weather-forecast-lightning.js', import.meta.url);
      url.search = new URL(import.meta.url).search;
      lightningModule = import(url.href).catch(error => { lightningModule = null; throw error; });
    }
    lightningModule.then(module => {
      if (revision !== current || !node.isConnected) return;
      const release = module.mountWeatherLightning(node, seed);
      if (!release) return;
      node.setAttribute('data-weather-lightning-ready', '');
      cleanup = () => {
        release();
        node.removeAttribute('data-weather-lightning-ready');
      };
    }).catch(() => {});
  };
}

const recoveryParticleOrigins = [
  [7, -13, 1.8, 820, -693], [18, 3, 2.7, 1018, -87],
  [27, -6, 1.5, 693, -515], [38, 9, 2.1, 866, -290],
  [46, -3, 1.7, 1072, -980], [53, 5, 2.9, 774, -359],
  [65, -12, 1.6, 1160, -184], [76, 11, 2.4, 917, -603],
  [85, -8, 1.8, 722, -187], [94, 1, 2.6, 1051, -830],
];

function recoveryParticleX(position, lead) {
  const offset = lead > 0 ? -lead * (1 - position / 100) : -lead * position / 100;
  return `calc(${position.toFixed(2)}% ${offset < 0 ? '-' : '+'} ${Math.abs(offset).toFixed(2)}px)`;
}

function recoveryPrecipitation(jsx, weather, model) {
  const { current, weatherMeta } = weather;
  const form = model.blizzard ? 'blizzard' : resolveForecastPrecipitationForm({
    ...current, weatherCode: weatherMeta?.weatherCode, precipitationKind: current.precipitationKind ?? weatherMeta?.precipitationKind,
  }, forecastHazardVisual[model.kind]);
  const mixed = form === 'sleet';
  const snow = form !== 'hail' && (model.kind === 'snowy' || mixed || form === 'wet-snow' ||
    form === 'snow' || form === 'blizzard' || form === 'heavy-snow');
  const snowProfile = snowPrecipitationProfile({ kind: form, code: current.condition?.code, text: current.condition?.text });
  const wind = normalizePrecipitationWind({
    speedKph: current.wind_kph ?? weatherMeta?.windSpeedKph,
    directionDegrees: current.wind_degree ?? weatherMeta?.windDirection,
    gustKph: current.gust_kph ?? weatherMeta?.windGustKph,
    verticalMps: current.verticalWindMps ?? weatherMeta?.verticalWindMps,
    surfacePressure: current.surfacePressure ?? weatherMeta?.surfacePressure, temperatureC: current.temp_c,
  });
  const tier = !snow && form !== 'hail' ? forecastRainDensity({
    ...current, weatherCode: weatherMeta?.weatherCode ?? current.weatherCode,
    precipitationRateMmPerHour: weatherMeta?.precipitationRateMmPerHour ?? current.precipitationRateMmPerHour,
    rainDensityTier: weatherMeta?.rainDensityTier,
  }, form) : undefined;
  const fullRain = tier !== undefined || mixed || form === 'hail';
  const hailLimit = form === 'hail' ? hailSizeMm(current) ?? hailSizeMm(weatherMeta) : null;
  const count = tier !== undefined ? [6, 10, 19, 28][tier] : snowProfile === 'blizzard' ? 34 * blizzardVisual.density
    : snowProfile === 'heavy-snow' ? 25 : form === 'wet-snow' ? 14 : recoveryParticleOrigins.length;
  return jsx('div', {
    className: 'weather-scene-recovery__precipitation',
    'data-recovery-form': form,
    'data-recovery-snow': snow ? '' : undefined,
    'data-rain-tier': tier,
    'data-weather-rain-coverage': fullRain ? 'full' : undefined,
    children: Array.from({ length: count }, (_, index) => {
      const slots = recoveryParticleOrigins.length;
      const lap = Math.floor(index / slots);
      const [origin, start, baseSize, , delay] = recoveryParticleOrigins[index % slots];
      // Distribute the first pass across the width, even in reduced motion.
      const lane = [0, 9, 4, 7, 2, 6, 3, 8, 1, 5][index % slots];
      const x = fullRain ? 1 + (98 * lane / (slots - 1)) + (lap - 1) * 1.2 : (origin + lap * 13.7) % 100;
      const size = baseSize * (lap === 2 ? 1.12 : lap === 1 ? .84 : 1);
      const snowflake = snow && (!mixed || index % 2 === 0);
      const rainProfile = ['drizzle', 'rain', 'rain-shower', 'heavy-rain'][tier] ?? 'rain';
      const profile = snowflake ? snowProfile : mixed ? 'rain' : form === undefined || form === 'rain' ? rainProfile : form;
      const compactFlake = profile === 'wet-snow' || profile === 'heavy-snow';
      const mass = clampRecoveryMass(size);
      const liquid = !snowflake && profile !== 'hail';
      const hailMm = profile === 'hail' ? hailParticleDiameter(hailLimit, mass) : undefined;
      const blizzard = profile === 'blizzard';
      const diameter = hailMm ? hailScreenDiameter(hailMm, (index % 7) / 6)
        : blizzard ? size * 1.65 * blizzardVisual.size * blizzardGrainSize(mass)
        : size * (snowflake ? compactFlake ? 1.8 : 2.1 : .57);
      // The visible corridor is a small, close-up section of the falling rain.
      const corridorMetres = 1.85 + (index % 7) * .17;
      const flightSeconds = corridorMetres / precipitationTerminalMps(profile, mass, wind, hailMm);
      const track = precipitationFallTrack(wind, { kind: profile, mass, phase: index * 2.4, hailMm },
        flightSeconds, index * .71);
      const [middle, late, end] = projectPrecipitationTrack(track, {
        horizontalScale: 14, fallPercent: fullRain ? 122 : 107, perspectiveAnchorPx: (x / 100 - .5) * 70,
      });
      const { cross, fall } = track.at(-1);
      const lead = fullRain ? Math.max(-120, Math.min(120, cross * 14)) : 0;
      let position = x;
      const originY = fall <= 0 ? (lane + .5) * 100 / slots : fullRain ? -5 - (index % 5) : start;
      const hasWake = fullRain && liquid && profile !== 'drizzle' && size > 1.55 && fall > 0;
      const exposureSeconds = rainExposureSeconds(mass);
      const crystal = profile === 'wet-snow' ? 'wet' : 'grain';
      const shapes = blizzard ? blizzardFlakes : dryFlakes;
      return jsx('span', {
        className: `weather-scene-recovery__rain-drop${snowflake ? ' weather-scene-recovery__snow-flake' : ''}`,
        'data-crystal': snowflake ? crystal : undefined,
        'data-rain-wake': hasWake ? '' : undefined,
        onAnimationIteration(event) {
          // Reposition while faded out. The pseudo-element's spin is a separate animation.
          if (event.animationName !== 'weatherRecoveryRain') return;
          position = (position + 14 + Math.random() * 72) % 100;
          event.currentTarget.style.setProperty('--rain-x', recoveryParticleX(position, lead));
        },
        style: {
          '--rain-x': recoveryParticleX(x, lead),
          '--rain-start': `${originY}%`,
          ...(fullRain ? { '--rain-slant': `${(-Math.atan2(cross * 14, 110) * 180 / Math.PI).toFixed(1)}deg` } : {}),
          '--rain-size': `${diameter}px`,
          ...(hasWake ? { '--rain-wake-size': `${(fall * 122 * exposureSeconds / flightSeconds).toFixed(2)}%` } : {}),
          ...(liquid ? {
            '--rain-gentle': 1.6 / reducedRainSpeedRatio,
            '--rain-aspect': profile === 'drizzle' ? 1.02 : 1 + .19 * mass,
          } : {}),
          '--rain-duration': `${Math.round(flightSeconds * 1000 / (blizzard ? blizzardVisual.speed : 1))}ms`, '--rain-delay': `${delay - lap * 173}ms`,
          '--rain-path-mid': middle, '--rain-path-late': late, '--rain-path-end': end,
          ...(snowflake ? { '--rain-snow-angle': `${index * 37}deg` } : {}),
          ...(snowflake && crystal === 'grain' ? { '--snow-grain': shapes[index % shapes.length].clip } : {}),
          ...(blizzard ? {
            '--rain-gentle': 1.6 * blizzardVisual.speed, '--snow-gentle': 2 * blizzardVisual.speed,
          } : {}),
          ...(snowflake && crystal === 'wet' ? {
            '--rain-snow-texture': `url('/assets/images/weather/wet-flake-natural-${index % 5}.svg${hourlyIconVersion}')`,
          } : {}),
        },
      }, index);
    }),
  }, 'precipitation');
}

const clampRecoveryMass = size => Math.max(0, Math.min(1, (size - 1.4) / 1.6));

export function renderWeatherSceneFallback(jsx, { weatherData, embedded, variant, getSolarPhase, now, layer = 'all', cloudRef, lightningRef } = {}, loadingFallback) {
  const model = resolveWeatherSceneFallback(weatherData, { getSolarPhase, now });
  if (!model) return loadingFallback;
  const children = [];
  // The header panel's Sun and Moon are shared shell overlays, not duplicate icons.
  if (layer !== 'clouds' && model.orb && !(embedded && variant === 'header-panel')) children.push(jsx('span', { className: 'weather-scene-recovery__orb' }, 'orb'));
  const overcastDeck = model.overcast;
  const cloudAppearance = overcastDeck ? 'overcast' : !model.clouds ? undefined
    : model.kind === 'cloudy' ? 'broken' : model.kind;
  if (layer !== 'effects' && overcastDeck) children.push(jsx('div', {
    className: 'weather-scene-recovery__overcast-surface',
  }, 'overcast'));
  if (layer !== 'effects' && model.clouds) children.push(jsx('div', {
    className: 'weather-scene-recovery__clouds',
    ref: cloudRef || fallbackCloudRef(weatherData, now),
    children: [0, 1, 2].map(key => jsx('span', {
      className: 'weather-scene-recovery__cloud',
      children: [0, 1, 2].map(layer => jsx('span', { className: 'weather-scene-recovery__cloud-shape' }, layer)),
    }, key)),
  }, 'clouds'));
  if (layer !== 'clouds' && model.precipitation) {
    children.push(recoveryPrecipitation(jsx, weatherData, model));
  }
  if (model.kind === 'stormy' && layer !== 'effects' && lightningRef) children.push(jsx('canvas', {
    className: 'weather-scene-recovery__lightning-art', 'aria-hidden': true, ref: lightningRef,
  }, 'lightning'));
  return jsx('div', {
    className: `weather-scene-recovery weather-scene-recovery--${model.kind}${model.night === true ? ' weather-scene-recovery--night' : model.night === null ? ' weather-scene-recovery--unknown' : ''}${layer === 'effects' ? ' weather-scene-recovery--effects' : ''}`,
    'data-weather-fallback-kind': model.kind,
    'data-weather-cloud-appearance': cloudAppearance,
    'data-weather-overcast-deck': overcastDeck ? '' : undefined,
    'data-weather-cloud-field': layer === 'clouds' ? '' : undefined,
    'aria-hidden': true,
    children,
  }, layer);
}

export function resolveWeatherLocationNotice(state, copy) {
  if (state.geoStatus === 'pending') return null;
  const keys = {
    denied: ['locationDeniedStatus', 'locationPermissionDenied'],
    timeout: ['locationTimeoutStatus', 'locationTimeout'],
    unavailable: ['locationUnavailableStatus', 'locationUnavailable'],
    aborted: ['locationUnavailableStatus', 'locationUnavailable'],
  };
  if (keys[state.geoStatus]) return keys[state.geoStatus].map(key => copy[key]).find(Boolean);
  return state.error ? copy.unavailable || copy.loadError : null;
}

const coordinateSearch = /^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/;

export function resolveWeatherSearchSelection(query, results, resultQuery) {
  const clean = value => String(value || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  const text = query.trim();
  const coordinates = text.match(coordinateSearch);
  if (coordinates && Math.abs(Number(coordinates[1])) <= 90 && Math.abs(Number(coordinates[2])) <= 180) return text;

  const normalized = clean(text);
  if (!normalized || clean(resultQuery) !== normalized) return null;
  const exact = results.filter(place => [place.name, place.label, place.query].some(value => clean(value) === normalized));
  if (exact.length === 1) return exact[0];
  return !exact.length && results.length === 1 ? results[0] : null;
}

const locationKey = location => typeof location === 'string'
  ? location.trim()
  : JSON.stringify([Number(location?.latitude), Number(location?.longitude),
      location?.name, location?.region, location?.countryCode, location?.manual, location?.deviceSelection]);

export function renderWeatherLocationProgress({ jsx }, label) {
  return jsx('div', {
    className: 'weather-header-location-progress',
    'data-weather-location-progress': '',
    role: 'status',
    children: label,
  });
}

export function renderHeaderWeatherDropdown({ jsx, jsxs }, { ref, label, closeLabel, onClose, expanded }, panel) {
  return jsxs('div', {
    ref,
    id: 'weatherHeaderDropdown',
    className: 'weather-header-dropdown-frame',
    role: 'dialog',
    'aria-label': label,
    'aria-hidden': expanded ? undefined : true,
    inert: !expanded,
    children: [
      jsx('button', {
        type: 'button',
        className: 'weather-header-dropdown__close',
        onClick: onClose,
        'aria-label': closeLabel,
        children: '×',
      }),
      panel,
    ],
  });
}

export function createWeatherController({ service, locale = 'en', initialLocation = '', fallbackLocation = 'Leipzig', useGeolocation = false, requireLocation = false, now = Date.now, schedule = setTimeout, cancelSchedule = clearTimeout }) {
  let location = initialLocation || null;
  let generation = 0;
  let pending = null;
  let locating = null;
  let disposed = false;
  let partialRetry = null;
  const clearPartialRetry = () => {
    if (partialRetry !== null) cancelSchedule(partialRetry);
    partialRetry = null;
  };
  const listeners = new Set();
  let state = { weather: null, location, lastUpdatedAt: 0, loading: false, error: null, geoStatus: requireLocation && !location ? 'pending' : null };
  let frameTimer = null;
  const publish = patch => {
    if (patch.weather) {
      if (frameTimer !== null) cancelSchedule(frameTimer);
      frameTimer = null;
      const at = now();
      const weather = currentSatelliteFrames(patch.weather, at);
      patch = { ...patch, weather };
      const frames = Object.values(weather.weatherMeta?.satelliteClouds || {}).filter(Boolean);
      if (frames.length) {
        const expires = Math.min(...frames.map(frame => Date.parse(frame.time))) + SATELLITE_MAX_AGE_MS;
        frameTimer = schedule(() => {
          if (disposed || state.weather !== weather) return;
          frameTimer = null;
          publish({ weather });
        }, expires - at + 1);
        frameTimer?.unref?.();
      }
    }
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
  };
  const request = target => {
    if (disposed) return Promise.reject(new Error('Weather widget is unmounted.'));
    clearPartialRetry();
    const key = locationKey(target);
    if (pending?.key === key) return pending.promise;
    location = target;
    const token = ++generation;
    const explicitSelection = target?.manual || target?.deviceSelection;
    publish({ loading: true, error: null, geoStatus: null });
    const promise = Promise.resolve().then(() => service.getCurrentWeather(target, { locale, forceRefresh: true })).then(weather => {
      if (disposed || token !== generation) return false;
      if (!weather?.current || !Array.isArray(weather.forecast?.forecastday)) throw new Error('Incomplete weather response.');
      if (weather.stale) {
        if (!state.weather && !explicitSelection) publish({ weather });
        throw new Error('Only stale weather is available.');
      }
      publish({ weather, location: target, lastUpdatedAt: now(), error: null });
      if (!disposed && token === generation && !hasCompleteForecast(weather, now())) {
        partialRetry = schedule(() => {
          if (disposed || token !== generation) return;
          partialRetry = null;
          request(target).catch(() => {});
        }, 30000);
        partialRetry?.unref?.();
      }
      return weather;
    }).catch(error => {
      if (disposed || token !== generation) return false;
      if (explicitSelection) location = state.location;
      publish({ error });
      throw error;
    }).finally(() => {
      if (!disposed && token === generation) publish({ loading: false });
      if (pending?.promise === promise) pending = null;
    });
    pending = { key, promise };
    return promise;
  };
  const currentLocation = () => {
    if (disposed) return Promise.reject(new Error('Weather widget is unmounted.'));
    if (locating) return locating;
    clearPartialRetry();
    const token = ++generation;
    pending = null;
    publish({ loading: true, error: null, geoStatus: 'pending' });
    const promise = Promise.resolve().then(() => service.getCurrentLocation()).then(target => {
      if (disposed || token !== generation) return false;
      return request(target);
    }, error => {
      if (disposed || token !== generation) return false;
      publish({ loading: false, geoStatus: error?.code === 1 ? 'denied' : error?.code === 3 ? 'timeout' : 'unavailable' });
      throw error;
    }).finally(() => { if (locating === promise) locating = null; });
    locating = promise;
    return promise;
  };
  return {
    refresh: () => {
      if (!location && requireLocation) {
        const error = new Error('Device location is required.');
        return Promise.reject(error);
      }
      return location ? request(location) : useGeolocation ? currentLocation() : request(fallbackLocation);
    },
    setLocation: request,
    setLocationStatus({ status, code } = {}) {
      if (disposed) return;
      if (status === 'none' || status === 'aborted') {
        publish({ geoStatus: null });
        return;
      }
      const geoStatus = status === 'pending' ? 'pending' : status === 'denied' || code === 1 ? 'denied' : status === 'timeout' || code === 3 ? 'timeout' : 'unavailable';
      publish({ geoStatus });
    },
    currentLocation,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    cancel() {
      clearPartialRetry();
      generation += 1;
      pending = null;
      locating = null;
    },
    dispose() {
      clearPartialRetry();
      if (frameTimer !== null) cancelSchedule(frameTimer);
      disposed = true;
      generation += 1;
      pending = null;
      locating = null;
      listeners.clear();
    },
  };
}

export function createRetryableModuleLoader(url, importModule = value => import(value), pause = delay => new Promise(resolve => setTimeout(resolve, delay))) {
  let pending;
  let retry = 0;
  const loader = () => {
    if (pending) return pending;
    const load = async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const target = new URL(url);
        if (retry) target.searchParams.set('weather-retry', String(retry));
        try {
          return await importModule(target.href);
        } catch (error) {
          retry += 1;
          if (attempt === 2) throw error;
          await pause(300 * 2 ** attempt);
        }
      }
    };
    pending = load().catch(error => { pending = null; throw error; });
    return pending;
  };
  loader.reset = () => { pending = null; retry += 1; };
  return loader;
}

export function createRecoverableScene(React, jsx, load, environment = globalThis) {
  const window = environment.window || environment;
  const document = environment.document;
  return class WeatherSceneBoundary extends React.Component {
    constructor(props) {
      super(props);
      this.state = { error: null, contextLost: false, readyWeather: null, generationReady: false, recovering: false, readiness: 0, Scene: React.lazy(load), version: 0 };
      this.attempts = 0;
      this.lossTimers = new Map();
      this.retry = () => {
        if (!this.mounted || !this.state.error || document?.hidden) return;
        window.clearTimeout(this.retryTimer);
        for (const timer of this.lossTimers.values()) window.clearTimeout(timer);
        this.lossTimers.clear();
        load.reset?.();
        this.setState(state => ({ error: null, contextLost: false, readyWeather: null, generationReady: false, recovering: true, readiness: state.readiness + 1, Scene: React.lazy(load), version: state.version + 1 }));
      };
      this.resume = () => {
        if (document?.hidden) return;
        this.attempts = 0;
        this.retry();
      };
      this.lost = event => {
        event.preventDefault?.();
        const canvas = event.target;
        if (this.lossTimers.has(canvas)) return;
        this.setState(state => ({ contextLost: true, readyWeather: null, generationReady: false, recovering: true, readiness: state.readiness + 1 }));
        this.lossTimers.set(canvas, window.setTimeout(() => {
          this.lossTimers.delete(canvas);
          if (!this.mounted) return;
          this.setState({ error: new Error('Weather WebGL context did not restore.') }, () => this.scheduleRetry());
        }, 5000));
      };
      this.restored = event => {
        window.clearTimeout(this.lossTimers.get(event.target));
        this.lossTimers.delete(event.target);
        this.setState({ contextLost: this.lossTimers.size > 0 });
      };
      this.sceneReady = (weather, readiness) => {
        if (!this.mounted || this.state.error || this.state.contextLost || readiness !== this.state.readiness ||
            !weather?.current || weather !== this.props.weatherData || this.state.readyWeather === weather) return;
        this.setState({ readyWeather: weather, generationReady: true, recovering: false });
      };
    }
    static getDerivedStateFromError(error) { return { error, readyWeather: null, generationReady: false, recovering: true }; }
    componentDidCatch() { this.scheduleRetry(); }
    scheduleRetry() {
      window.clearTimeout(this.retryTimer);
      if (!this.mounted || this.attempts >= 3 || document?.hidden) return;
      this.retryTimer = window.setTimeout(this.retry, [1000, 4000, 12000][this.attempts++]);
    }
    componentDidMount() {
      this.mounted = true;
      void weatherSceneSolarReady.then(ready => {
        if (ready && this.mounted && !this.state.generationReady) this.forceUpdate?.();
      }).catch(() => null);
      window.addEventListener?.('online', this.resume);
      document?.addEventListener('visibilitychange', this.resume);
      this.node?.addEventListener('webglcontextlost', this.lost, true);
      this.node?.addEventListener('webglcontextrestored', this.restored, true);
    }
    componentWillUnmount() {
      this.mounted = false;
      window.clearTimeout(this.retryTimer);
      for (const timer of this.lossTimers.values()) window.clearTimeout(timer);
      this.lossTimers.clear();
      window.removeEventListener?.('online', this.resume);
      document?.removeEventListener('visibilitychange', this.resume);
      this.node?.removeEventListener('webglcontextlost', this.lost, true);
      this.node?.removeEventListener('webglcontextrestored', this.restored, true);
    }
    screenCloudRef(weather) {
      const { current, location, weatherMeta: meta } = weather;
      const forecastTime = Number.isFinite(meta?.appearanceTimeMs) ? meta.appearanceTimeMs : null;
      const layers = forecastTime === null ? meta?.cloudLayers : meta?.forecastCloudLayers;
      const windLayers = Array.isArray(meta?.cloudWindLayers)
        ? meta.cloudWindLayers.map(layer => layer && [layer.heightMetres, layer.speedKph, layer.directionDegrees, layer.heightSource, layer.cloudCover])
        : null;
      // Clock, text and scene readiness rerenders must reuse the live field.
      const input = JSON.stringify([
        location?.lat, location?.lon, String(location?.localtime ?? '').slice(0, 10),
        current.cloud, current.condition?.code, current.condition?.text,
        meta?.cloudCover, windLayers, meta?.skyProfile, meta?.skyOpticalThickness, meta?.cloudObservation?.layers,
        cloudMixingSpeed?.(weather),
        forecastTime, layers?.low, layers?.mid, layers?.high, layers?.total, layers?.source,
        layers?.validTime, layers?.aggregation, layers?.validFrom, layers?.validThrough,
      ]);
      if (this.cloudInput !== input) {
        this.cloudInput = input;
        this.cloudRef = fallbackCloudRef(weather, this.props.now);
      }
      return this.cloudRef;
    }
    snowfieldRef(weather, night) {
      const { current, weatherMeta: meta } = weather;
      const wind = normalizePrecipitationWind({
        speedKph: current.wind_kph ?? meta?.windSpeedKph,
        directionDegrees: current.wind_degree ?? meta?.windDirection,
        gustKph: current.gust_kph ?? meta?.windGustKph ?? meta?.gustKph,
      });
      const visibilityKm = hourlyNumber(current.vis_km);
      const rate = hourlyNumber(meta?.precipitationRateMmPerHour ?? current.precipitationRateMmPerHour);
      const key = [night, wind.speedMps, wind.gustExcessMps, wind.cross, wind.toward, visibilityKm, rate].join(':');
      if (this.snowKey !== key) {
        this.snowKey = key;
        this.groundSeed ??= Math.floor(Math.random() * 0x100000000);
        let release, revision = 0;
        this.snowRef = node => {
          const ticket = ++revision;
          release?.();
          release = null;
          if (!node) return;
          loadSnowfield().then(module => {
            if (ticket === revision && node.isConnected) {
              release = module.mountSnowfield(node, night, this.groundSeed, wind, blizzardVisual.speed, visibilityKm, rate);
            }
          }).catch(() => { /* Keep the weather usable without the decorative layer. */ });
        };
      }
      return this.snowRef;
    }
    stormRef(weather) {
      const key = [weather?.location?.name, weather?.location?.lat, weather?.location?.lon,
        weather?.weatherMeta?.appearanceTimeMs ?? 'current'].join(':');
      if (this.stormKey !== key) {
        this.stormKey = key;
        let seed = 2166136261;
        for (const value of key) seed = Math.imul(seed ^ value.charCodeAt(0), 16777619);
        this.stormCanvas = stormArtworkRef(seed >>> 0);
      }
      return this.stormCanvas;
    }
    render() {
      const { fallback, ...props } = this.props;
      const model = resolveWeatherSceneFallback(props.weatherData, props);
      const storm = model?.kind === 'stormy';
      const lightningRef = storm ? this.stormRef(props.weatherData) : undefined;
      const visualFallback = renderWeatherSceneFallback(jsx, { ...props, lightningRef }, fallback);
      const readiness = this.state.readiness;
      const recovering = Boolean(this.state.error || this.state.contextLost || this.state.recovering);
      const primaryVisible = this.state.generationReady && !recovering;
      const header = props.embedded && props.variant === 'header-panel';
      const overcastDeck = visualFallback?.props?.['data-weather-overcast-deck'] !== undefined;
      const screenClouds = overcastDeck || props.embedded && ['header', 'header-panel'].includes(props.variant) &&
        Boolean(visualFallback?.props?.['data-weather-cloud-appearance']);
      // The field stays on screen across WebGL startup and recovery.
      // The primary renderer still paints precipitation and light.
      const cloudField = screenClouds
        ? renderWeatherSceneFallback(jsx, { ...props, layer: 'clouds', cloudRef: this.screenCloudRef(props.weatherData), lightningRef }) : null;
      const showFallback = Boolean(visualFallback && (recovering || !primaryVisible && (!header || overcastDeck)));
      const recovery = showFallback || this.state.error
        ? screenClouds ? renderWeatherSceneFallback(jsx, { ...props, layer: 'effects' }, fallback) : visualFallback
        : null;
      const scene = jsx(React.Suspense, {
        fallback: null,
        children: jsx(this.state.Scene, { ...props, externalClouds: screenClouds, sceneRecoveryVersion: readiness,
          onSceneReady: weather => this.sceneReady(weather, readiness) }, this.state.version),
      });
      // Opacity retains Canvas layout and frame production while the fallback
      // takes over precipitation during asset/context recovery.
      const primary = jsx('div', {
        'data-weather-renderer': 'primary', 'data-weather-visible': String(primaryVisible),
        style: { width: '100%', height: '100%', opacity: primaryVisible ? 1 : 0,
          transition: overcastDeck ? 'none' : undefined }, children: scene,
      }, 'primary');
      return jsx('div', {
        ref: node => { this.node = node; },
        'data-weather-scene-owner': primaryVisible ? 'primary' : showFallback ? 'fallback' : 'loading',
        style: { position: 'relative', width: '100%', height: '100%' },
        children: [cloudField, ...(model?.blizzard ? [jsx('div', {
          ref: this.snowfieldRef(props.weatherData, model.night),
          'data-weather-layer': 'snow-dunes', 'aria-hidden': true,
          style: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none', overflow: 'hidden',
            bottom: props.variant === 'header' ? 'var(--header-weather-cloud-extra-h, 24px)' : 0 },
        }, 'snow-dunes')] : []), this.state.error ? null : primary, recovery,
          primaryVisible && storm && !screenClouds ? jsx('div', {
            className: 'weather-scene-recovery weather-scene-recovery--primary-lightning weather-scene-recovery--stormy',
            'aria-hidden': true,
            children: jsx('canvas', { className: 'weather-scene-recovery__lightning-art', ref: lightningRef }),
          }, 'lightning') : null],
      });
    }
  };
}
