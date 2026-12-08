const cloudAppearanceUrl = new URL('../../assets/js/weather-cloud-motion.js', import.meta.url);
cloudAppearanceUrl.search = new URL(import.meta.url).search;
let resolveCloudAppearance;
// Cloud enhancement must neither block current weather nor disable its static recovery.
void import(cloudAppearanceUrl.href).then(module => { resolveCloudAppearance = module.resolveCloudAppearance; }).catch(() => null);
const solarClockUrl = new URL('../../assets/js/weather-solar-time.js', import.meta.url);
solarClockUrl.search = new URL(import.meta.url).search;
let resolveSolarPhase;
// Weather text/recovery must not wait for optional celestial-clock loading.
export const weatherSceneSolarReady = import(solarClockUrl.href).then(module => {
  resolveSolarPhase = module.solarPhase; return true;
}).catch(() => false);

export const WEATHER_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const WEATHER_HOUR_COPY = {
  de: { title: 'Stündliche Vorhersage', now: 'Jetzt', previous: 'Vorherige Prognosezeit', next: 'Nächste Prognosezeit', unavailable: 'Keine Stundenprognose für diesen Tag.' },
  en: { title: 'Hourly forecast', now: 'Now', previous: 'Previous forecast time', next: 'Next forecast time', unavailable: 'No hourly forecast for this day.' },
  ru: { title: 'Почасовой прогноз', now: 'Сейчас', previous: 'Предыдущее время прогноза', next: 'Следующее время прогноза', unavailable: 'Для этого дня нет почасового прогноза.' },
  uk: { title: 'Погодинний прогноз', now: 'Зараз', previous: 'Попередній час прогнозу', next: 'Наступний час прогнозу', unavailable: 'На цей день немає погодинного прогнозу.' },
};

export function forecastHourUnavailableLabel(locale) {
  return (Object.hasOwn(WEATHER_HOUR_COPY, locale) ? WEATHER_HOUR_COPY[locale] : WEATHER_HOUR_COPY.en).unavailable;
}

const WEATHER_HOUR_RULER_STYLES = `
.weather-hour-ruler {
  --hour-slot-width: clamp(50px, 14vw, 62px);
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 44px;
  grid-template-rows: auto 44px auto;
  align-items: center;
  min-width: 0;
  margin: 0 0 8px;
  padding-block: 3px 4px;
  border-radius: 14px;
  background: linear-gradient(145deg, rgb(29 76 57 / 43%), rgb(9 26 21 / 67%) 62%, rgb(21 46 36 / 42%));
  box-shadow: inset 0 1px 0 rgb(235 213 157 / 12%);
  color: #f3e5c4;
  font-variant-numeric: tabular-nums;
}

.weather-hour-ruler__header {
  grid-area: 1 / 1 / 2 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 20px;
  padding-inline: 11px 8px;
}

.weather-hour-ruler__navigation {
  display: contents;
}

.weather-hour-ruler__heading {
  margin: 0;
  color: #f4e3ba;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.028em;
}

.weather-hour-ruler__summary {
  grid-area: 3 / 1 / 4 / -1;
  color: #e7d2a5;
  text-align: center;
  font-size: 10px;
  line-height: 12px;
}

.weather-hour-ruler__button {
  flex: 0 0 auto;
  min-width: 44px;
  min-height: 20px;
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

.weather-hour-ruler__button[data-hour-adjust] {
  display: grid;
  place-items: center;
  min-height: 44px;
  padding: 0;
  background: transparent;
}

.weather-hour-ruler__button[data-hour-adjust='previous'] {
  grid-area: 2 / 1;
  --arrow-rotate: rotate(90deg);
}

.weather-hour-ruler__button[data-hour-adjust='next'] {
  grid-area: 2 / 3;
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
  .weather-hour-ruler__button[data-hour-adjust]:not(:disabled) .weather-hour-ruler__arrow {
    animation: none;
  }
}

.weather-hour-ruler__viewport {
  grid-area: 2 / 2;
  min-width: 0;
  overflow: auto hidden;
  overscroll-behavior-inline: contain;
  scrollbar-width: none;
  scroll-snap-type: x mandatory;
  -webkit-mask-image: linear-gradient(to right, transparent, #000 14%, #000 86%, transparent);
  mask-image: linear-gradient(to right, transparent, #000 14%, #000 86%, transparent);
}

.weather-hour-ruler__viewport::-webkit-scrollbar {
  display: none;
}

.weather-hour-ruler__track {
  display: flex;
  box-sizing: content-box;
  width: max-content;
  padding-inline: calc((100% - var(--hour-slot-width)) / 2);
}

.weather-hour-ruler__hour {
  --hour-tick: rgb(217 186 121 / 68%);
  display: grid;
  grid-template-rows: 9px 13px 8px 12px;
  place-items: center;
  flex: 0 0 var(--hour-slot-width);
  box-sizing: border-box;
  width: var(--hour-slot-width);
  min-height: 42px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #e9dcbf;
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  scroll-snap-align: center;
  cursor: pointer;
}

.weather-hour-ruler__hour[data-hour-anchor='true'] {
  --hour-tick: #f4d791;
  color: #ffe8ad;
}

.weather-hour-ruler__hour[aria-pressed='true'] {
  background: radial-gradient(ellipse at 50% 65%, rgb(55 142 101 / 30%), transparent 75%);
}

.weather-hour-ruler__hour:focus-visible,
.weather-hour-ruler__button:focus-visible {
  outline: 2px solid #e6c982;
  outline-offset: -2px;
}

.weather-hour-ruler__date {
  color: #c1be9e;
  font-size: 8px;
  white-space: nowrap;
}

.weather-hour-ruler__time {
  font-weight: 650;
}

.weather-hour-ruler__tick {
  align-self: stretch;
  width: 100%;
  background:
    linear-gradient(var(--hour-tick), var(--hour-tick)) 50% 100% / 2px 8px no-repeat,
    linear-gradient(rgb(177 156 112 / 35%), rgb(177 156 112 / 35%)) 18% 100% / 1px 4px no-repeat,
    linear-gradient(rgb(177 156 112 / 35%), rgb(177 156 112 / 35%)) 82% 100% / 1px 4px no-repeat;
}

.weather-hour-ruler__temperature {
  color: #d6d3bc;
  font-size: 11px;
}

.weather-hour-ruler__hour[aria-pressed='true'] .weather-hour-ruler__temperature {
  color: #f9e3ac;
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
    const offsetLabel = formats?.offset.formatToParts(instant).find(part => part.type === 'timeZoneName')?.value;
    const temperature = Number.isFinite(entry.temp_c) ? Math.round(entry.temp_c) + '°' : '—';
    return { entry, timeLabel, dateLabel, offsetLabel, temperature };
  });
  return hours.map((hour, index) => {
    const repeatedWallTime = [hours[index - 1], hours[index + 1]].some(other =>
      other?.entry.date === hour.entry.date && other?.timeLabel === hour.timeLabel);
    const dateChip = hours[index - 1]?.entry.date !== hour.entry.date && hour.entry.date ? hour.dateLabel : '';
    const timeSummary = [hour.dateLabel, hour.timeLabel, repeatedWallTime && hour.offsetLabel, hour.temperature]
      .filter(Boolean).join(' · ');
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

export function createWeatherHourRuler(React, { jsx, jsxs }) {
  return function WeatherHourRuler({ entries, selectedTimeMs, initialTimeMs, locale, timeZone, conditionLabel, onSelect, onReset }) {
    const language = Object.hasOwn(WEATHER_HOUR_COPY, locale) ? locale : 'en';
    const copy = WEATHER_HOUR_COPY[language];
    const hours = React.useMemo(() => formatWeatherHours(entries || [], language, timeZone), [entries, language, timeZone]);
    const anchorIndex = findWeatherHourIndex(hours, selectedTimeMs ?? initialTimeMs);
    const viewport = React.useRef(null);
    const settledIndex = React.useRef(anchorIndex);
    const scrollTimer = React.useRef(undefined);
    const headingId = React.useId();

    function centerHour(index) {
      const scroller = viewport.current;
      const slot = scroller?.firstElementChild?.children[index];
      if (!slot || !scroller.clientWidth) return;
      const desired = index * slot.getBoundingClientRect().width;
      if (Math.abs(scroller.scrollLeft - desired) > 1) scroller.scrollLeft = desired;
    }

    React.useLayoutEffect(() => {
      clearTimeout(scrollTimer.current);
      settledIndex.current = anchorIndex;
      centerHour(anchorIndex);
    }, [anchorIndex, hours.length]);

    React.useEffect(() => {
      const scroller = viewport.current;
      const ResizeObserver = scroller?.ownerDocument.defaultView?.ResizeObserver;
      const observer = ResizeObserver && new ResizeObserver(() => centerHour(settledIndex.current));
      if (observer) observer.observe(scroller);
      return () => {
        observer?.disconnect();
        clearTimeout(scrollTimer.current);
      };
    }, [hours.length]);

    React.useEffect(() => {
      const scroller = viewport.current;
      if (!scroller) return;
      let wheelDistance = 0;
      function handleWheel(event) {
        event.stopPropagation();
        if (event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        event.preventDefault();
        const unit = event.deltaMode === 1 ? 36 : event.deltaMode === 2 ? scroller.clientHeight : 1;
        if (Math.sign(event.deltaY) !== Math.sign(wheelDistance)) wheelDistance = 0;
        wheelDistance += event.deltaY * unit;
        if (Math.abs(wheelDistance) >= 32) {
          selectHour(settledIndex.current + Math.sign(wheelDistance));
          wheelDistance = 0;
        }
      }
      scroller.addEventListener('wheel', handleWheel, { passive: false });
      return () => scroller.removeEventListener('wheel', handleWheel);
    });

    if (!hours.length) return null;

    function selectHour(index, focus = false) {
      const bounded = Math.min(hours.length - 1, Math.max(0, index));
      clearTimeout(scrollTimer.current);
      settledIndex.current = bounded;
      centerHour(bounded);
      if (focus) viewport.current?.firstElementChild?.children[bounded]?.focus({ preventScroll: true });
      onSelect(hours[bounded].entry);
    }

    function handleScroll() {
      clearTimeout(scrollTimer.current);
      scrollTimer.current = setTimeout(() => {
        const scroller = viewport.current;
        const tickWidth = scroller?.firstElementChild?.firstElementChild?.getBoundingClientRect().width;
        if (!tickWidth) return;
        const index = Math.min(hours.length - 1, Math.max(0, Math.round(scroller.scrollLeft / tickWidth)));
        if (index !== settledIndex.current) selectHour(index);
      }, 140);
    }

    function handleHourKey(event) {
      const destination = {
        ArrowLeft: anchorIndex - 1,
        ArrowRight: anchorIndex + 1,
        Home: 0,
        End: hours.length - 1,
      }[event.key];
      if (!Number.isFinite(destination)) return;
      event.preventDefault();
      selectHour(destination, true);
    }

    return jsxs('section', {
      className: 'weather-hour-ruler',
      'aria-labelledby': headingId,
      children: [
        jsx('style', { children: WEATHER_HOUR_RULER_STYLES }),
        jsxs('div', {
          className: 'weather-hour-ruler__header',
          children: [
            jsx('h3', { className: 'weather-hour-ruler__heading', id: headingId, children: copy.title }),
            onReset && jsx('button', {
              type: 'button', className: 'weather-hour-ruler__button',
              'data-hour-reset': '',
              onClick: onReset,
              children: copy.now,
            }),
          ],
        }),
        jsx('div', {
          className: 'weather-hour-ruler__viewport', ref: viewport, onScroll: handleScroll,
          children: jsx('div', {
            className: 'weather-hour-ruler__track',
            children: hours.map(({ entry, dateChip, temperature, timeLabel, timeSummary }, index) => jsxs('button', {
              type: 'button',
              className: 'weather-hour-ruler__hour',
              'data-forecast-hour': entry.timeMs,
              'data-hour-anchor': String(index === anchorIndex),
              'aria-label': [timeSummary, conditionLabel?.(entry)].filter(Boolean).join(', '),
              'aria-pressed': entry.timeMs === selectedTimeMs,
              tabIndex: index === anchorIndex ? 0 : -1,
              onClick: () => selectHour(index),
              onKeyDown: handleHourKey,
              children: [
                jsx('span', { className: 'weather-hour-ruler__date', children: dateChip }),
                jsx('span', { className: 'weather-hour-ruler__time', children: timeLabel }),
                jsx('span', { className: 'weather-hour-ruler__tick', 'aria-hidden': 'true' }),
                jsx('span', { className: 'weather-hour-ruler__temperature', children: temperature }),
              ],
            }, entry.timeMs)),
          }),
        }),
        jsxs('div', {
          className: 'weather-hour-ruler__navigation',
          children: [
            jsx('button', {
              type: 'button', className: 'weather-hour-ruler__button', 'data-hour-adjust': 'previous',
              'aria-label': copy.previous, disabled: anchorIndex === 0, onClick: () => selectHour(anchorIndex - 1),
              children: jsx('span', { className: 'weather-hour-ruler__arrow', 'aria-hidden': true }),
            }),
            jsx('output', {
              className: 'weather-hour-ruler__summary', 'aria-live': 'polite',
              children: hours[anchorIndex].timeSummary,
            }),
            jsx('button', {
              type: 'button', className: 'weather-hour-ruler__button', 'data-hour-adjust': 'next',
              'aria-label': copy.next, disabled: anchorIndex === hours.length - 1, onClick: () => selectHour(anchorIndex + 1),
              children: jsx('span', { className: 'weather-hour-ruler__arrow', 'aria-hidden': true }),
            }),
          ],
        }),
      ],
    });
  };
}

export function useHeaderWeatherPanelPresence(React, expanded, panelRef) {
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

export function buildForecastSlots(data, nowMs = Date.now()) {
  if (!data?.current) return [];
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  const time = Number.isFinite(nowMs) && Number.isFinite(new Date(nowMs).getTime()) ? nowMs : Date.now();
  let today;
  const timeZone = data.location?.tz_id || data.location?.timezone;
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(time);
      const part = type => parts.find(value => value.type === type)?.value;
      const date = `${part('year')}-${part('month')}-${part('day')}`;
      if (validDate(date)) today = date;
    } catch { /* A provider without a valid IANA zone still supplies its local calendar date. */ }
  }
  if (!today) {
    const localDate = String(data.location?.localtime || '').match(/^(\d{4}-\d{2}-\d{2})(?:[T ]|$)/)?.[1];
    today = validDate(localDate) ? localDate : new Date(time).toISOString().slice(0, 10);
  }
  const finiteTemperature = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
    Number.isFinite(Number(value));
  const actualDays = new Map();
  for (const day of Array.isArray(data.forecast?.forecastday) ? data.forecast.forecastday : []) {
    if (!validDate(day?.date) || day.available === false || !finiteTemperature(day.day?.maxtemp_c) || !finiteTemperature(day.day?.mintemp_c)) continue;
    if (!actualDays.has(day.date)) actualDays.set(day.date, day);
  }
  const firstDay = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: 4 }, (_, offset) => {
    const date = new Date(firstDay + offset * 86400000).toISOString().slice(0, 10);
    const actual = actualDays.get(date);
    return actual ? { ...actual, available: true } : { date, available: false };
  });
}

export function hasCompleteForecast(data, nowMs = Date.now()) {
  const slots = buildForecastSlots(data, nowMs);
  return slots.length === 4 && slots.every(day => day.available);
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
  return {
    date: hour.date,
    available: true,
    period: hourlyNumber(hour.is_day) === 0 ? 'night' : 'day',
    forecastHour: hour,
    day: {
      ...hour,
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

export function forecastHourAnchor(entries, date, preferredTimeMs) {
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
  if ([1063, 1072, 1150, 1153, 1168, 1171, 1180, 1183, 1186, 1189, 1192, 1195, 1198, 1201, 1240, 1243, 1246].includes(code) || /rain|drizzle|shower/.test(text)) return 'rainy';
  if ([1030, 1135, 1147].includes(code) || /fog|mist/.test(text)) return 'foggy';
  return null;
}

const forecastHazardVisual = { stormy: 'storm', snowy: 'snow', rainy: 'rain', foggy: 'fog' };
const forecastSkyVisual = { 2: 'partly-cloudy', 3: 'overcast', 1000: 'clear', 1003: 'partly-cloudy', 1006: 'cloudy', 1009: 'overcast' };
const forecastPrecipitationForms = {
  1072: 'drizzle', 1150: 'drizzle', 1153: 'drizzle', 1168: 'drizzle', 1171: 'drizzle',
  1069: 'sleet', 1204: 'sleet', 1207: 'sleet', 1249: 'sleet', 1252: 'sleet',
  1237: 'hail', 1261: 'hail', 1264: 'hail', 1279: 'snow', 1282: 'snow',
};

export function resolveForecastTileWeather(slot) {
  if (!slot?.available) return undefined;
  const { condition, weatherCode } = slot.day ?? {};
  const providerCode = hourlyNumber(weatherCode);
  const code = hourlyNumber(condition?.code) ?? ([2, 3, 95, 96, 97, 99].includes(providerCode) ? providerCode : null), text = String(condition?.text || '').trim().toLowerCase();
  if (text === 'thunderstorm with hail') return 'storm';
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

export const FORECAST_TILE_STYLES = `
.weather-forecast-card {
  --forecast-controls-height: 44px;

  position: relative;
  min-inline-size: 0;
  display: grid;
  isolation: isolate;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date] {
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
  font-weight: 750;
  letter-spacing: .01em;
  line-height: 1.15;
  text-transform: none;
  overflow-wrap: normal;
}

.weather-forecast-card .weather-forecast-card__condition {
  font-size: 11px;
  line-height: 1.18;
  font-style: normal;
  color: #d7d2c2;
}

.weather-forecast-card__periods {
  position: absolute;
  z-index: 4;
  inset-inline: 8px;
  inset-block-end: 6px;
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

.weather-forecast-card__period[aria-pressed='true'] > .weather-forecast-card__period-label {
  font-weight: 700;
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
  font-weight: 700;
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
  inset: 0 0 0 36%;
  z-index: 2;
  display: block;
  overflow: hidden;
  pointer-events: none;
}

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
  height: var(--drop-length);
  transform: translateY(-100%) rotate(var(--drop-slant));
  transform-origin: 50% 100%;
  border-radius: 45%;
  background:
    radial-gradient(ellipse at 50% 54%, rgb(206 223 231 / 53%) 4%,
      rgb(168 197 213 / 24%) 46%, transparent 76%) center bottom / 100% var(--drop-head) no-repeat,
    linear-gradient(180deg, transparent 0%, rgb(146 170 187 / 12%) 29%,
      rgb(167 196 213 / 31%) 77%, rgb(163 186 203 / 13%) 97%, transparent 100%)
      center top / 74% calc(100% - var(--drop-head) / 2) no-repeat;
}

.weather-forecast-rain[data-forecast-rain-active] .weather-forecast-rain__drop {
  animation-play-state: running;
}

@keyframes forecast-rain-fall {
  0% { transform: translate3d(0, 0, 0); opacity: 0; }
  16%, 86% { opacity: var(--drop-opacity); }
  100% { transform: translate3d(var(--drop-drift), 84%, 0); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .weather-forecast-rain { opacity: .85; }
  .weather-forecast-rain__drop { animation-duration: calc(var(--drop-duration) * 1.24); }
  .weather-forecast-rain__drop:nth-child(n + 15) { display: none; }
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
  const code = Number(day.condition?.code);
  const text = String(day.condition?.text || '').toLowerCase();
  const precipitationForm = forecastPrecipitationForms[code] ??
    (weather === 'storm' && ([96, 99].includes(Number(day.weatherCode ?? code)) || /\bhail\b|град|hagel/.test(text)) ? 'hail' : undefined);
  const number = value => value == null || value === '' || !Number.isFinite(Number(value)) ? undefined : Number(value);
  return {
    'data-forecast-weather': weather,
    'data-forecast-cloud': resolveForecastCloudCover(slot) ?? undefined,
    ...(number(day.avgvis_km) === undefined ? {} : { 'data-forecast-visibility': number(day.avgvis_km) }),
    'data-forecast-wind': number(day.avgwind_kph ?? day.maxwind_kph),
    'data-forecast-direction': number(day.wind_degree),
    'data-forecast-precipitation': number(day.totalprecip_mm),
    'data-forecast-precipitation-form': precipitationForm,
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
  const period = requestedPeriod === 'night' ? 'night' : 'day';
  const day = slot.day;
  const sample = day.periods?.[period];
  // A whole-day aggregate cannot fill an unavailable daytime/nighttime period.
  // Legacy daily-only forecasts retain their daily details in the default view.
  const details = sample || (!day.periods && period === 'day' ? day : null);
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
      maxwind_kph: details?.maxwind_kph ?? null,
      maxwind_mph: details?.maxwind_mph ?? null,
      feelslike_c: details?.feelslike_c ?? null,
      feelslike_f: details?.feelslike_f ?? null,
      avghumidity: details?.avghumidity ?? null,
      pressure_mb: details?.pressure_mb ?? null,
      pressure_in: details?.pressure_in ?? null,
      avgvis_km: details?.avgvis_km ?? null,
      avgvis_miles: details?.avgvis_miles ?? null,
      gust_kph: details?.gust_kph ?? null,
      gust_mph: details?.gust_mph ?? null,
      ...(sample ? {
        cloud: resolveForecastCloudCover({ day: sample }),
        cloud_cover: null,
        avgcloud: sample.avgcloud ?? null,
        avgwind_kph: sample.avgwind_kph ?? null,
        weatherCode: sample.weatherCode ?? sample.condition?.code ?? null,
        precipitationKind: sample.precipitationKind ?? null,
        totalprecip_mm: sample.totalprecip_mm ?? null,
        totalprecip_in: sample.totalprecip_in ?? null,
      } : {}),
    },
  };
}

export function renderWeatherForecastTile({ jsx, jsxs }, {
  slot, weekday, locale, period, location, active, artVisible, condition, onToggle, onPeriodChange,
}) {
  const title = weekday.replace(/^\p{L}/u, letter => letter.toLocaleUpperCase(locale));
  const options = ['day', 'night'];
  const { lat, lon, tz_id: timeZone, timezone } = location ?? {};
  const nightTime = artVisible && slot.available && period === 'night'
    ? resolveForecastPeriodMs(slot.date, timeZone || timezone, period) : null;
  const hasLunarContext = Number.isFinite(nightTime) && lat != null && lon != null && lat !== '' && lon !== '' &&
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
        'data-forecast-lunar-context': hasLunarContext ? [nightTime, Number(lat), Number(lon)].join(',') : undefined,
        ...forecastTileSceneProps(forecastSlotForPeriod(slot, period)),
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

function resolveForecastPeriodMs(date, timeZone, period) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  const targetMs = Date.parse(`${date}T${period === 'night' ? '00' : '12'}:00:00Z`);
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
  return {
    observedAt, validAt, time, fetchedAt, latitude, longitude, timezone,
    cloudCover: resolveForecastCloudCover(forecastDay),
    cloudLayers: null,
    appearanceTimeMs: hour?.timeMs ?? resolveForecastPeriodMs(forecastDay?.date, timeZone, forecastDay?.period),
    ...(forecastDay?.period ? { forecastPeriod: forecastDay.period } : {}),
    ...(hour ? {
      forecastHour: true,
      validAt: hour.timeMs,
      precipitation: hourlyNumber(hour.precip_mm),
      precipitationRateMmPerHour: hourlyNumber(hour.precipitationRateMmPerHour),
      precipitationKind: hour.precipitationKind,
      weatherCode: hour.weatherCode ?? hour.condition?.code,
    } : {}),
  };
}

export function buildForecastSceneContext(projected, date, presentation, geoState, timeZone) {
  const meta = projected?.weatherMeta;
  const appearanceTimeMs = meta?.forecastHour ? meta.appearanceTimeMs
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
.weather-scene-recovery,
:host([data-weather-variant='header']) .weather-header-preview .weather-scene-recovery,
:host([data-weather-variant='header']) .weather-header-dropdown .weather-scene-recovery {
  position: absolute; inset: 0; overflow: hidden !important; pointer-events: none; isolation: isolate;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 24%, #000 76%, transparent) !important;
  mask-image: linear-gradient(90deg, transparent, #000 24%, #000 76%, transparent) !important;
}
.weather-scene-recovery__clouds { position: absolute; inset: -18% -8% 0; }
.weather-scene-recovery__cloud {
  position: absolute; top: 0; left: -16%; width: 72%; height: 94%;
  background: url('/assets/images/weather/cloud-cumulus-hd.webp') center / 100% 100% no-repeat;
  opacity: .52; filter: brightness(1.17) saturate(.82);
}
.weather-scene-recovery__cloud:nth-child(2) { left: 24%; top: 8%; opacity: .45; }
.weather-scene-recovery__cloud:nth-child(3) { left: 62%; top: -8%; opacity: .4; filter: brightness(1.12) saturate(.72); }
.weather-scene-recovery:is(.weather-scene-recovery--rainy,.weather-scene-recovery--snowy,.weather-scene-recovery--foggy) .weather-scene-recovery__cloud {
  background-image: url('/assets/images/weather/cloud-deck-hd.webp');
}
.weather-scene-recovery:is(.weather-scene-recovery--rainy,.weather-scene-recovery--stormy) .weather-scene-recovery__cloud {
  filter: brightness(.81) saturate(.62);
}
.weather-scene-recovery--snowy .weather-scene-recovery__cloud { filter: brightness(1.02) saturate(.78); }
.weather-scene-recovery--night .weather-scene-recovery__cloud {
  filter: brightness(.43) sepia(.28) saturate(1.12) hue-rotate(150deg);
}
.weather-scene-recovery--unknown .weather-scene-recovery__cloud { filter: brightness(.65) saturate(.4); }
[data-weather-overcast-deck] .weather-scene-recovery__cloud {
  width: 86%; height: 110%;
  background-image: url('/assets/images/weather/cloud-deck-hd.webp');
  filter: brightness(.91) saturate(.62);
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
    linear-gradient(164deg, rgb(var(--overcast-mid) / 14%), rgb(var(--overcast-mid) / 23%));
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
[data-weather-cloud-field][data-weather-cloud-appearance='broken'] .weather-scene-recovery__cloud {
  width: 52%; height: 118%; transform-origin: 50% 33%;
}
[data-weather-cloud-field][data-weather-cloud-appearance='broken'] .weather-scene-recovery__cloud:nth-child(2) { width: 58%; height: 126%; }
[data-weather-cloud-field][data-weather-cloud-appearance='broken'] .weather-scene-recovery__cloud:nth-child(3) { width: 41%; height: 98%; }
[data-weather-cloud-field]:is(.weather-scene-recovery--rainy,.weather-scene-recovery--snowy,.weather-scene-recovery--stormy) .weather-scene-recovery__cloud {
  width: 77%; height: 136%; transform-origin: 50% 26%;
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
.weather-scene-recovery__precipitation { position: absolute; inset: 25% 0 0; opacity: .65; }
.weather-scene-recovery--rainy .weather-scene-recovery__precipitation,
.weather-scene-recovery--stormy .weather-scene-recovery__precipitation {
  background: linear-gradient(105deg, transparent 45%, #b6d7ed 46% 48%, transparent 49%) 0 0 / 24px 42px;
  animation: weatherRecoveryRain .8s linear infinite;
}
.weather-scene-recovery--snowy .weather-scene-recovery__precipitation {
  background: radial-gradient(circle, #edf5ff 0 1.5px, transparent 2px) 0 0 / 31px 43px;
  animation: weatherRecoverySnow 5s linear infinite;
}
.weather-scene-recovery--stormy::after,
:host([data-weather-variant='header']) .weather-header-preview .weather-scene-recovery--stormy::after {
  content: ''; position: absolute; top: 28%; left: 58%; width: 9%; height: 35%; opacity: 0;
  clip-path: polygon(50% 0, 10% 58%, 45% 55%, 25% 100%, 95% 35%, 56% 40%, 78% 0) !important;
  background: #eef4ff; filter: drop-shadow(0 0 8px #c4e6ff); animation: weatherRecoveryLightning 17s linear infinite;
}
@keyframes weatherRecoveryOrbGlow { from { filter: brightness(.96); } to { filter: brightness(1.08); } }
@keyframes weatherRecoveryRain { to { background-position: -12px 42px; } }
@keyframes weatherRecoverySnow { to { background-position: 12px 86px; } }
@keyframes weatherRecoveryLightning {
  0%, 62%, 62.6%, 63.2%, 100% { opacity: 0; }
  62.1% { opacity: .76; }
  62.8% { opacity: .34; }
}
@media (prefers-reduced-motion: reduce) {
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
  const sky = resolveForecastTileWeather({ available: true, day: { condition: current.condition, weatherCode: weather.weatherMeta?.weatherCode } });
  const kind = resolveWeatherHazard(code, text) || (sky === 'clear' ? 'clear' : 'cloudy');
  const overcast = kind === 'cloudy' && (code === 1009 || code === 3 || /overcast|covered sky|пасмур|похмур|bedeckt/.test(text));
  const clouds = kind !== 'clear' && (!resolveCloudAppearance || resolveCloudAppearance(weather).opacity > 0);
  return {
    kind, night, overcast, clouds,
    orb: !overcast && (kind === 'clear' || kind === 'cloudy' && sky === 'partly-cloudy'),
    precipitation: ['rainy', 'snowy', 'stormy'].includes(kind),
  };
}

let fallbackCloudModule;
function fallbackCloudRef(weather) {
  let node, controller, revision = 0;
  return element => {
    const current = ++revision;
    controller?.dispose(); controller = null; node = element;
    if (!node) return;
    if (!fallbackCloudModule) {
      const url = new URL('../../assets/js/weather-cloud-motion.js', import.meta.url);
      url.search = new URL(import.meta.url).search;
      fallbackCloudModule = import(url.href).catch(error => { fallbackCloudModule = null; throw error; });
    }
    fallbackCloudModule.then(module => {
      if (current === revision && node?.isConnected !== false) controller = module.createFallbackCloudMotion(node, weather);
    }).catch(() => {}); // Keep the existing static raster clouds if enhancement is unavailable.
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
      cleanup = module.mountWeatherLightning(node, seed);
      node.setAttribute('data-weather-lightning-ready', '');
    }).catch(() => {});
  };
}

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
    ref: cloudRef || fallbackCloudRef(weatherData),
    children: [0, 1, 2].map(key => jsx('span', { className: 'weather-scene-recovery__cloud' }, key)),
  }, 'clouds'));
  if (layer !== 'clouds' && model.precipitation) children.push(jsx('div', { className: 'weather-scene-recovery__precipitation' }, 'precipitation'));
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
  const publish = patch => {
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
      const current = weather.current, meta = weather.weatherMeta;
      const layers = meta?.cloudLayers;
      // Clock, text and scene readiness rerenders must reuse the live field.
      const input = JSON.stringify([
        current.cloud, current.condition?.code, current.condition?.text,
        current.wind_kph, current.wind_degree, meta?.windSpeedKph, meta?.windDirection, meta?.cloudCover,
        Number.isFinite(meta?.appearanceTimeMs), layers?.low, layers?.mid, layers?.high, layers?.total, layers?.source, layers?.validTime,
      ]);
      if (this.cloudInput !== input) {
        this.cloudInput = input;
        this.cloudRef = fallbackCloudRef(weather);
      }
      return this.cloudRef;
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
      const storm = resolveWeatherSceneFallback(props.weatherData, props)?.kind === 'stormy';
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
        children: [cloudField, this.state.error ? null : primary, recovery,
          primaryVisible && storm && !screenClouds ? jsx('div', {
            className: 'weather-scene-recovery weather-scene-recovery--primary-lightning weather-scene-recovery--stormy',
            'aria-hidden': true,
            children: jsx('canvas', { className: 'weather-scene-recovery__lightning-art', ref: lightningRef }),
          }, 'lightning') : null],
      });
    }
  };
}
