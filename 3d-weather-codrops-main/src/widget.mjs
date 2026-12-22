/**
 * Reconstructed maintained JavaScript from the deployed authored module.
 * Original JSX/build sources were unavailable; this is not upstream source.
 * Shader, CSS, locale strings, request behavior, and public contracts are retained.
 * Existing dependency runtimes remain explicitly vendored build inputs.
 */
import { r as toInteropDefault } from '../dist-widget/rolldown-runtime-CwX0HnDi.mjs';
import { n as getJsxRuntime, r as getReact, t as getReactDOM } from '../dist-widget/react-vendor-DdSZTPSL.mjs';
import { i as weatherService } from './weather-service.mjs?v=20261201-weather-live-v1';
import {
  createWeatherController, createRetryableModuleLoader, createRecoverableScene, WEATHER_REFRESH_INTERVAL_MS,
  HEADER_WEATHER_RECOVERY_STYLES, FORECAST_TILE_STYLES, resolveWeatherLocationNotice, renderWeatherLocationProgress, resolveForecastCloudCover,
  resolveForecastNoonMs, resolveForecastSceneMeta, buildForecastSceneContext, buildForecastSlots,
  forecastSlotForPeriod, forecastPeriodLabel, renderWeatherForecastTile, renderWeatherCardRim, createForecastTileSceneRef,
  formatWeatherObservationTime, weatherTimeLabel, useHeaderWeatherPanelPresence, describeWeatherWind, renderWeatherWindReading,
  resolveWeatherSearchSelection, buildForecastHourEntries, forecastSlotForHour,
  formatWeatherForecastHour, forecastHourAnchor, forecastHourUnavailableLabel, createWeatherHourRuler, renderHeaderWeatherDropdown,
} from './weather-lifecycle.mjs?v=20261201-weather-live-v1';
var React = toInteropDefault(getReact()),
  jsxRuntime = getJsxRuntime(),
  HourRuler = createWeatherHourRuler(React, jsxRuntime),
  LocationSearch = ({
    onLocationChange: e,
    currentLocation: t,
    isLoading: n,
    isNight: r,
    copy: s = {},
    compact: c = !1,
    onLocationError: l,
    locale: u = `en`,
  }) => {
    let [d, f] = (0, React.useState)(``),
      [p, m] = (0, React.useState)(!1),
      [h, g] = (0, React.useState)(!1),
      [_, v] = (0, React.useState)([]),
      [y, b] = (0, React.useState)(!1),
      x = (0, React.useRef)(null),
      S = (0, React.useRef)(0),
      mounted = (0, React.useRef)(true),
      resultQuery = (0, React.useRef)(``),
      selectionRevision = (0, React.useRef)(0),
      C = s.searchPlaceholder || `Search...`,
      w = s.searchNoResults || `No matching cities`,
      T = s.searchResultsLabel || `Choose a city`,
      E = s.currentLocation || `Location`,
      D = s.locationUnavailable || `Unable to get your current location. Please enter a city name manually.`,
      O = s.locationPermissionDenied || D,
      k = s.locationTimeout || D,
      A = s.locationBlockedInBrowser || D,
      M = c ? `w-full min-w-0` : `w-32 md:w-48`,
      N = c
        ? `weather-location-selector weather-location-selector--compact`
        : `weather-location-selector weather-location-selector--stacked`,
      P = c
        ? `weather-location-selector__form weather-location-selector__form--compact`
        : `weather-location-selector__form weather-location-selector__form--stacked`,
      F = c
        ? `weather-location-selector__current weather-location-selector__current--compact`
        : `weather-location-selector__current weather-location-selector__current--stacked`;
    ((0, React.useEffect)(() => {
      mounted.current = true;
      return () => { mounted.current = false; S.current += 1; selectionRevision.current += 1; };
    }, []), (0, React.useEffect)(() => {
      if (typeof window > `u`) return;
      let e = d.trim();
      if (e.length < 2) {
        ((S.current += 1), (resultQuery.current = ``), v([]), b(!1), g(!1));
        return;
      }
      let t = S.current + 1;
      S.current = t;
      let n = window.setTimeout(async () => {
        try {
          g(!0);
          let n = await weatherService.searchLocations(e, { locale: u });
          if (S.current !== t) return;
          ((resultQuery.current = e.toLowerCase()), v(n), b(!0));
        } catch {
          if (S.current !== t) return;
          ((resultQuery.current = e.toLowerCase()), v([]), b(!0));
        } finally {
          S.current === t && g(!1);
        }
      }, 240);
      return () => {
        window.clearTimeout(n);
      };
    }, [d, u]),
      (0, React.useEffect)(() => {
        if (!y) return;
        let e = e => {
          (typeof e.composedPath == `function` ? e.composedPath() : []).includes(x.current) || b(!1);
        };
        return (
          window.addEventListener(`pointerdown`, e),
          () => {
            window.removeEventListener(`pointerdown`, e);
          }
        );
      }, [y]));
    let I = () => {
        (S.current += 1, (resultQuery.current = ``), f(``), v([]), b(!1), g(!1));
      },
      L = async t => {
        const revision = ++selectionRevision.current;
        m(!0);
        b(!1);
        g(!1);
        S.current += 1;
        try {
          const selected = await e(t);
          if (selected !== false && mounted.current && revision === selectionRevision.current) I();
        } finally {
          if (mounted.current && revision === selectionRevision.current) m(!1);
        }
      },
      R = async e => {
        e.preventDefault();
        const query = d.trim();
        if (!query || n || p) return;
        const selection = resolveWeatherSearchSelection(query, _, resultQuery.current);
        if (selection) await L(selection);
        else if (query.length >= 2) b(!0);
      },
      z = async e => {
        await L(e);
      };
    const searchForm = (0, jsxRuntime.jsx)(`form`, {
      onSubmit: R,
      className: P,
      children: (0, jsxRuntime.jsxs)(`div`, {
        className: `weather-location-selector__search-wrap`,
        children: [
          (0, jsxRuntime.jsxs)(`div`, {
            className: `weather-location-selector__search`,
            children: [
              (0, jsxRuntime.jsx)(`input`, {
                type: `text`,
                value: d,
                onChange: e => {
                  const query = e.target.value;
                  (S.current += 1, (resultQuery.current = ``), v([]), f(query), g(query.trim().length >= 2), b(query.trim().length >= 2));
                },
                onKeyDown: event => { if (event.key === 'Escape') b(!1); },
                onFocus: () => {
                  (_.length || d.trim().length >= 2) && b(!0);
                },
                'aria-label': C,
                placeholder: C,
                className: `weather-location-selector__input bg-transparent px-3 py-1 ${M} ${r ? `text-white placeholder-white/40` : `text-black placeholder-black/40`} text-sm md:text-base font-light focus:outline-none tracking-wide`,
                disabled: n || p,
                autoComplete: `off`,
              }),
              (0, jsxRuntime.jsx)(`button`, {
                type: `submit`,
                'aria-label': s.searchAction || C,
                className: `p-1 ${r ? `text-white/60 hover:text-white` : `text-black/60 hover:text-black`} transition-colors disabled:opacity-40`,
                disabled: !d.trim() || n || p,
                children:
                  p && !n
                    ? (0, jsxRuntime.jsx)(`div`, {
                        className: `w-3 h-3 border ${r ? `border-white/30 border-t-white` : `border-black/30 border-t-black`} rounded-full animate-spin`,
                      })
                    : (0, jsxRuntime.jsx)(`svg`, {
                        className: `w-3 h-3`,
                        fill: `none`,
                        stroke: `currentColor`,
                        viewBox: `0 0 24 24`,
                        children: (0, jsxRuntime.jsx)(`path`, {
                          strokeLinecap: `round`,
                          strokeLinejoin: `round`,
                          strokeWidth: 1.5,
                          d: `M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z`,
                        }),
                      }),
              }),
            ],
          }),
          y &&
            (0, jsxRuntime.jsxs)(`div`, {
              className: `weather-location-selector__suggestions${r ? ` is-night` : ``}`,
              children: [
                (0, jsxRuntime.jsx)(`div`, {
                  className: `weather-location-selector__suggestions-label`,
                  children: T,
                }),
                h
                  ? (0, jsxRuntime.jsx)(`div`, {
                      className: `weather-location-selector__suggestion weather-location-selector__suggestion--status`,
                      children: `...`,
                    })
                  : _.length
                    ? _.map(e =>
                        (0, jsxRuntime.jsxs)(
                          `button`,
                          {
                            type: `button`,
                            className: `weather-location-selector__suggestion`,
                            'data-latitude': e.latitude,
                            'data-longitude': e.longitude,
                            onClick: () => z(e),
                            children: [
                              (0, jsxRuntime.jsx)(`strong`, { children: e.name }),
                              (0, jsxRuntime.jsx)(`span`, {
                                children: [e.region, e.country].filter(Boolean).join(`, `),
                              }),
                            ],
                          },
                          e.id
                        )
                      )
                    : (0, jsxRuntime.jsx)(`div`, {
                        className: `weather-location-selector__suggestion weather-location-selector__suggestion--status`,
                        children: w,
                      }),
              ],
            }),
        ],
      }),
    });
    const geolocationButton = (0, jsxRuntime.jsxs)(`button`, {
      type: `button`,
      onClick: async () => {
        if (!n) {
          const revision = ++selectionRevision.current;
          m(!0);
          try {
            if (!navigator.geolocation) throw Error(D);
            if (!window.isSecureContext) throw Error(A);
            let { latitude: t, longitude: n } = (
              await new Promise((e, t) => {
                navigator.geolocation.getCurrentPosition(e, t, {
                  enableHighAccuracy: !0,
                  timeout: 1e4,
                  maximumAge: 0,
                });
              })
            ).coords;
            if (mounted.current && revision === selectionRevision.current) await e({ latitude: t, longitude: n });
          } catch (e) {
            if (!mounted.current || revision !== selectionRevision.current) return;
            console.error(`Error getting current location:`, e);
            e?.code === 1 ? l?.(O) : e?.code === 3 ? l?.(k) : window.isSecureContext ? l?.(D) : l?.(A);
          } finally {
            if (mounted.current && revision === selectionRevision.current) m(!1);
          }
        }
      },
      className: `${F} ${r ? `text-white/60 hover:text-white` : `text-black/60 hover:text-black`} text-xs md:text-sm transition-colors disabled:opacity-40 flex items-center space-x-1`,
      disabled: n || p,
      'aria-label': c ? E : undefined,
      title: c ? E : undefined,
      children: c ? (0, jsxRuntime.jsx)(`img`, {
        className: `weather-location-selector__pin`,
        src: `/assets/images/icons/locate.png`,
        alt: ``,
        width: 28,
        height: 28,
        decoding: `async`,
      }) : [
        (0, jsxRuntime.jsxs)(`svg`, {
          className: `w-3 h-3`,
          fill: `none`,
          stroke: `currentColor`,
          viewBox: `0 0 24 24`,
          children: [
            (0, jsxRuntime.jsx)(`path`, {
              strokeLinecap: `round`,
              strokeLinejoin: `round`,
              strokeWidth: 1.5,
              d: `M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z`,
            }),
            (0, jsxRuntime.jsx)(`path`, {
              strokeLinecap: `round`,
              strokeLinejoin: `round`,
              strokeWidth: 1.5,
              d: `M15 11a3 3 0 11-6 0 3 3 0 016 0z`,
            }),
          ],
        }),
        (0, jsxRuntime.jsx)(`span`, { children: E }),
      ],
    });
    return (0, jsxRuntime.jsxs)(`div`, {
      ref: x,
      className: N,
      children: [searchForm, geolocationButton],
    });
  },
  installModulePreloadPolyfill = (function () {
    let e = typeof document < `u` && document.createElement(`link`).relList;
    return e && e.supports && e.supports(`modulepreload`) ? `modulepreload` : `preload`;
  })(),
  resolveDependencyUrl = function (e, t) {
    return new URL(e, t).href;
  },
  preloadedDependencies = {},
  preloadDependencies = function (e, t, n) {
    let r = Promise.resolve();
    if (t && t.length > 0) {
      let e = document.getElementsByTagName(`link`),
        i = document.querySelector(`meta[property=csp-nonce]`),
        a = i?.nonce || i?.getAttribute(`nonce`);
      function o(e) {
        return Promise.all(
          e.map(e =>
            Promise.resolve(e).then(
              e => ({ status: `fulfilled`, value: e }),
              e => ({ status: `rejected`, reason: e })
            )
          )
        );
      }
      r = o(
        t.map(t => {
          if (((t = resolveDependencyUrl(t, n)), t in preloadedDependencies)) return;
          preloadedDependencies[t] = !0;
          let r = t.endsWith(`.css`),
            i = r ? `[rel="stylesheet"]` : ``;
          if (n)
            for (let n = e.length - 1; n >= 0; n--) {
              let i = e[n];
              if (i.href === t && (!r || i.rel === `stylesheet`)) return;
            }
          else if (document.querySelector(`link[href="${t}"]${i}`)) return;
          let o = document.createElement(`link`);
          if (
            ((o.rel = r ? `stylesheet` : installModulePreloadPolyfill),
            r || (o.as = `script`),
            (o.crossOrigin = ``),
            (o.href = t),
            a && o.setAttribute(`nonce`, a),
            document.head.appendChild(o),
            r)
          )
            return new Promise((e, n) => {
              (o.addEventListener(`load`, e),
                o.addEventListener(`error`, () => n(Error(`Unable to preload CSS for ${t}`))));
            });
        })
      );
    }
    function i(e) {
      let t = new Event(`vite:preloadError`, { cancelable: !0 });
      if (((t.payload = e), window.dispatchEvent(t), !t.defaultPrevented)) throw e;
    }
    return r.then(t => {
      for (let e of t || []) e.status === `rejected` && i(e.reason);
      return e().catch(i);
    });
  },
  DEFAULT_LOCATION = `Leipzig`,
  REFRESH_INTERVAL_MS = WEATHER_REFRESH_INTERVAL_MS,
  Scene3D = createRecoverableScene(React, jsxRuntime.jsx, createRetryableModuleLoader(new URL('./scene.mjs?v=20261201-weather-live-v1', import.meta.url).href)),
  localeCopy = {
    ru: {
      locationDeniedStatus: `Нет доступа. Нажмите «Моя геопозиция» или выберите город.`,
      locationTimeoutStatus: `Время определения геопозиции истекло`,
      locationUnavailableStatus: `Геопозиция недоступна`,
      headerLabel: `Ваша геолокация`,
      selectedLabel: `Выбранное место`,
      salonLabel: `Салон в Лейпциге`,
      wind: `Ветер`,
      humidity: `Влажность`,
      feels: `Ощущается`,
      dataUnavailable: `Нет данных`,
      loading: `Загрузка погоды`,
    locating: `Определяем местоположение…`,
      unavailable: `Погода временно недоступна`,
      searchPlaceholder: `Искать место: страна, город/индекс/село/район`,
      searchAction: `Найти место`,
      searchResultsLabel: `Выберите место`,
      searchNoResults: `Место не найдено. Уточните запрос или попробуйте на латинице.`,
      currentLocation: `Моя геопозиция`,
      locationUnavailable: `Не удалось определить геопозицию. Введите место вручную.`,
      locationPermissionDenied: `Разрешите геопозицию в браузере или введите место вручную.`,
      locationTimeout: `Не удалось получить координаты вовремя. Введите место вручную.`,
      locationBlockedInBrowser: `Геопозиция доступна только через localhost/https. Введите место вручную.`,
      openDetails: `Меню погоды`,
      closeDetails: `Свернуть`,
      forecast: `Прогноз`,
      forecastUnavailable: `Прогноз недоступен`,
      now: `Сейчас`,
      details: `Детали`,
      visibility: `Видимость`,
      pressure: `Давление`,
      pressureUnit: `мм рт. ст.`,
      gusts: `Порывы`,
      updated: `Обновлено`,
      loadError: `Не удалось загрузить погоду. Введите место вручную.`,
      searchError: `Не удалось загрузить погоду для этого места. Попробуйте другой город.`,
      loadingScene: `Загрузка 3D-сцены`,
      back: `Назад`,
      retryLocation: `Повторить геолокацию`,
      enterCityName: `Введите страну, город, село или район...`,
    },
    uk: {
      locationDeniedStatus: `Немає доступу. Натисніть «Моя геолокація» або виберіть місто.`,
      locationTimeoutStatus: `Час визначення геолокації минув`,
      locationUnavailableStatus: `Геолокація недоступна`,
      headerLabel: `Ваша геолокація`,
      selectedLabel: `Вибране місце`,
      salonLabel: `Салон у Лейпцигу`,
      wind: `Вітер`,
      humidity: `Вологість`,
      feels: `Відчувається`,
      dataUnavailable: `Немає даних`,
      loading: `Завантаження погоди`,
    locating: `Визначаємо місцезнаходження…`,
      unavailable: `Погода тимчасово недоступна`,
      searchPlaceholder: `Шукати місце: країна, місто, село, район...`,
      searchAction: `Знайти місце`,
      searchResultsLabel: `Оберіть місце`,
      searchNoResults: `Місце не знайдено. Уточніть запит або спробуйте латиницю.`,
      currentLocation: `Моя геолокація`,
      locationUnavailable: `Не вдалося визначити геолокацію. Введіть місце вручну.`,
      locationPermissionDenied: `Дозвольте доступ до геолокації в браузері або введіть місто вручну.`,
      locationTimeout: `Не вдалося вчасно отримати координати. Спробуйте ще раз або введіть місто вручну.`,
      locationBlockedInBrowser: `Геолокація працює лише в захищеному режимі браузера. Відкрийте сайт через localhost/https або введіть місто вручну.`,
      openDetails: `Відкрити меню`,
      closeDetails: `Згорнути`,
      forecast: `Прогноз`,
      forecastUnavailable: `Прогноз недоступний`,
      now: `Зараз`,
      details: `Деталі`,
      visibility: `Видимість`,
      pressure: `Тиск`,
      pressureUnit: `мм рт. ст.`,
      gusts: `Пориви`,
      updated: `Оновлено`,
      loadError: `Не вдалося завантажити погоду. Спробуйте ввести місто вручну.`,
      searchError: `Не вдалося завантажити погоду для цього місця. Спробуйте інше місто.`,
      loadingScene: `Завантаження 3D-сцени`,
      back: `Назад`,
      retryLocation: `Повторити геолокацію`,
      enterCityName: `Введіть країну, місто, село або район...`,
    },
    de: {
      locationDeniedStatus: `Kein Standortzugriff. „Mein Standort“ wählen oder Ort suchen.`,
      locationTimeoutStatus: `Standortermittlung hat zu lange gedauert`,
      locationUnavailableStatus: `Standort nicht verfügbar`,
      headerLabel: `Ihre Geolokation`,
      selectedLabel: `Gewählter Ort`,
      salonLabel: `Salon in Leipzig`,
      wind: `Wind`,
      humidity: `Luftfeuchte`,
      feels: `Gefühlt`,
      dataUnavailable: `Keine Daten`,
      loading: `Wetter wird geladen`,
    locating: `Standort wird ermittelt…`,
      unavailable: `Wetter ist vorübergehend nicht verfügbar`,
      searchPlaceholder: `Ort suchen: Land, Stadt, Dorf, Region...`,
      searchAction: `Ort suchen`,
      searchResultsLabel: `Ort wählen`,
      searchNoResults: `Keine Orte gefunden`,
      currentLocation: `Mein Standort`,
      locationUnavailable: `Standort konnte nicht ermittelt werden. Bitte Ort manuell eingeben.`,
      locationPermissionDenied: `Erlaube bitte den Standortzugriff im Browser oder gib eine Stadt manuell ein.`,
      locationTimeout: `Die Koordinaten konnten nicht rechtzeitig ermittelt werden. Bitte versuche es erneut oder gib eine Stadt ein.`,
      locationBlockedInBrowser: `Geolokation funktioniert nur in einem sicheren Browser-Kontext. Öffne die Seite über localhost/https oder gib eine Stadt ein.`,
      openDetails: `Menü öffnen`,
      closeDetails: `Schließen`,
      forecast: `Vorhersage`,
      forecastUnavailable: `Vorhersage nicht verfügbar`,
      now: `Jetzt`,
      details: `Details`,
      visibility: `Sichtweite`,
      pressure: `Druck`,
      pressureUnit: `mmHg`,
      gusts: `Böen`,
      updated: `Aktualisiert`,
      loadError: `Wetterdaten konnten nicht geladen werden. Bitte gib eine Stadt manuell ein.`,
      searchError: `Für diesen Ort konnten keine Wetterdaten geladen werden. Bitte versuche eine andere Stadt.`,
      loadingScene: `3D-Szene wird geladen`,
      back: `Zurück`,
      retryLocation: `Standort erneut versuchen`,
      enterCityName: `Stadt eingeben...`,
    },
    en: {
      locationDeniedStatus: `Location blocked. Tap “My location” or choose a place.`,
      locationTimeoutStatus: `Location request timed out`,
      locationUnavailableStatus: `Location is unavailable`,
      headerLabel: `Your geolocation`,
      selectedLabel: `Selected location`,
      salonLabel: `Salon in Leipzig`,
      wind: `Wind`,
      humidity: `Humidity`,
      feels: `Feels like`,
      dataUnavailable: `No data`,
      loading: `Loading weather`,
    locating: `Determining your location…`,
      unavailable: `Weather is temporarily unavailable`,
      searchPlaceholder: `Search place: country, city, village, region...`,
      searchAction: `Search for a place`,
      searchResultsLabel: `Choose a place`,
      searchNoResults: `No place found. Try a more specific name or Latin spelling.`,
      currentLocation: `My location`,
      locationUnavailable: `Unable to get your current location. Please enter a place manually.`,
      locationPermissionDenied: `Allow location access in your browser or enter a city manually.`,
      locationTimeout: `We could not get your coordinates in time. Please try again or enter a city manually.`,
      locationBlockedInBrowser: `Geolocation only works in a secure browser context. Open the site via localhost/https or enter a city manually.`,
      openDetails: `Open menu`,
      closeDetails: `Collapse`,
      forecast: `Forecast`,
      forecastUnavailable: `Forecast unavailable`,
      now: `Now`,
      details: `Details`,
      visibility: `Visibility`,
      pressure: `Pressure`,
      pressureUnit: `mmHg`,
      gusts: `Gusts`,
      updated: `Updated`,
      loadError: `Unable to load weather data. Please try entering a city manually.`,
      searchError: `Unable to load weather data for this location. Please try a different city.`,
      loadingScene: `Loading 3D scene`,
      back: `Back`,
      retryLocation: `Try location again`,
      enterCityName: `Enter country, city, village, or region...`,
    },
  },
  conditionCodeLabels = {
    1e3: { ru: `Ясно`, uk: `Ясно`, de: `Klar`, en: `Clear` },
    1003: {
      ru: `Переменная облачность`,
      uk: `Мінлива хмарність`,
      de: `Teilweise bewölkt`,
      en: `Partly cloudy`,
    },
    1006: { ru: `Облачно`, uk: `Хмарно`, de: `Bewölkt`, en: `Cloudy` },
    1009: { ru: `Пасмурно`, uk: `Похмуро`, de: `Bedeckt`, en: `Overcast` },
    1030: { ru: `Туман`, uk: `Туман`, de: `Nebel`, en: `Fog` },
    1114: { ru: 'Низовая метель', uk: 'Низова хуртовина', de: 'Schneetreiben', en: 'Blowing snow' },
    1117: { ru: 'Метель', uk: 'Хуртовина', de: 'Schneesturm', en: 'Blizzard' },
    1153: { ru: `Морось`, uk: `Мряка`, de: `Nieselregen`, en: `Drizzle` },
    1183: { ru: `Дождь`, uk: `Дощ`, de: `Regen`, en: `Rain` },
    1210: { ru: `Снег`, uk: `Сніг`, de: `Schnee`, en: `Snow` },
    1225: { ru: 'Сильный снег', uk: 'Сильний сніг', de: 'Starker Schneefall', en: 'Heavy snow' },
    1240: { ru: `Ливни`, uk: `Зливи`, de: `Regenschauer`, en: `Rain showers` },
    1273: { ru: `Гроза`, uk: `Гроза`, de: `Gewitter`, en: `Thunderstorm` },
  },
  conditionTextLabels = {
    'clear sky': { ru: `Ясно`, uk: `Ясно`, de: `Klar`, en: `Clear sky` },
    'mainly clear': {
      ru: `Преимущественно ясно`,
      uk: `Переважно ясно`,
      de: `Meist klar`,
      en: `Mainly clear`,
    },
    'partly cloudy': {
      ru: `Переменная облачность`,
      uk: `Мінлива хмарність`,
      de: `Teilweise bewölkt`,
      en: `Partly cloudy`,
    },
    cloudy: { ru: `Облачно`, uk: `Хмарно`, de: `Bewölkt`, en: `Cloudy` },
    overcast: { ru: `Пасмурно`, uk: `Похмуро`, de: `Bedeckt`, en: `Overcast` },
    fog: { ru: `Туман`, uk: `Туман`, de: `Nebel`, en: `Fog` },
    drizzle: { ru: `Морось`, uk: `Мряка`, de: `Nieselregen`, en: `Drizzle` },
    rain: { ru: `Дождь`, uk: `Дощ`, de: `Regen`, en: `Rain` },
    'rain showers': { ru: `Ливни`, uk: `Зливи`, de: `Regenschauer`, en: `Rain showers` },
    blizzard: { ru: 'Метель', uk: 'Хуртовина', de: 'Schneesturm', en: 'Blizzard' },
    'blowing snow': { ru: 'Низовая метель', uk: 'Низова хуртовина', de: 'Schneetreiben', en: 'Blowing snow' },
    'heavy snow': { ru: 'Сильный снег', uk: 'Сильний сніг', de: 'Starker Schneefall', en: 'Heavy snow' },
    'wet snow': { ru: 'Мокрый снег', uk: 'Мокрий сніг', de: 'Nassschnee', en: 'Wet snow' },
    hail: { ru: 'Град', uk: 'Град', de: 'Hagel', en: 'Hail' },
    snow: { ru: `Снег`, uk: `Сніг`, de: `Schnee`, en: `Snow` },
    thunderstorm: { ru: `Гроза`, uk: `Гроза`, de: `Gewitter`, en: `Thunderstorm` },
    'thunderstorm with hail': { ru: `Гроза с градом`, uk: `Гроза з градом`, de: `Gewitter mit Hagel`, en: `Thunderstorm with hail` },
  },
  localeTags = { ru: `ru-RU`, uk: `uk-UA`, de: `de-DE`, en: `en-US` },
  formatCountry = (e, t) => {
    let n = String(e?.country_code || e?.countryCode || ``)
      .trim()
      .toUpperCase();
    if (!n) return e?.country || ``;
    try {
      return new Intl.DisplayNames([localeTags[t] || localeTags.en], { type: `region` }).of(n) || e?.country || ``;
    } catch {
      return e?.country || ``;
    }
  },
  formatRegion = (e, t) => (e ? e.region || formatCountry(e, t) : ``),
  formatLocation = (e, t) => (e ? [e.name, formatRegion(e, t)].filter(Boolean).join(`, `) : ``),
  formatLocalTime = (e, t) => {
    if (!e) return ``;
    const clock = String(e).match(/^\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/);
    return !clock || Number(clock[1]) > 23 || Number(clock[2]) > 59
      ? ``
      : new Intl.DateTimeFormat(localeTags[t] || localeTags.en, {
          hour: `2-digit`,
          minute: `2-digit`,
          hourCycle: `h23`,
          timeZone: `UTC`,
        }).format(Date.UTC(2000, 0, 1, Number(clock[1]), Number(clock[2])));
  },
  formatForecastDate = (e, t, full = !1) => {
    if (!e) return ``;
    let [n, r, i] = e.split(`-`),
      a = new Date(Number(n), Number(r) - 1, Number(i));
    return new Intl.DateTimeFormat(localeTags[t] || localeTags.en, full
      ? { weekday: `long`, day: `numeric`, month: `long`, year: `numeric` }
      : { weekday: `long` }).format(a);
  },
  translateCondition = (condition, language) => {
    if (!condition) return '';
    if (condition.skyProfile === 'high' || condition.skyProfile === 'thin-high') {
      return { de: 'Hohe Wolken', en: 'High clouds', ru: 'Высокие облака', uk: 'Високі хмари' }[language] || 'High clouds';
    }
    const text = String(condition.text || '').trim().toLowerCase();
    if (Number(condition.code) === 1 || /^(mainly clear|mostly clear|fair)$/.test(text)) {
      return conditionTextLabels['mainly clear']?.[language] || condition.text || '';
    }
    const textLabel = conditionTextLabels[text]?.[language];
    return (text === 'thunderstorm with hail' && textLabel) ||
      conditionCodeLabels[condition.code]?.[language] || textLabel || condition.text || '';
  },
  weatherForForecastDay = (e, t) => {
    if (!e || !t || t.available === false) return e;
    const night = t.period === 'night';
    const n = t.day.temp_c ?? t.day.avgtemp_c ?? t.day.maxtemp_c;
    const r = t.day.temp_f ?? t.day.avgtemp_f ?? t.day.maxtemp_f;
    const forecastMeta = resolveForecastSceneMeta(e.weatherMeta, t, e.location?.tz_id || e.location?.timezone);
    return {
      ...e,
      current: {
        last_updated_epoch: e.current.last_updated_epoch,
        last_updated: e.current.last_updated,
        temp_c: n,
        temp_f: r,
        feelslike_c: t.day.feelslike_c ?? null,
        feelslike_f: t.day.feelslike_f ?? null,
        humidity: t.day.avghumidity ?? null,
        pressure_mb: t.day.pressure_mb ?? null,
        pressure_in: t.day.pressure_in ?? null,
        wind_kph: t.day.maxwind_kph ?? null,
        wind_mph: t.day.maxwind_mph ?? null,
        wind_degree: t.day.wind_degree ?? null,
        wind_dir: t.day.wind_dir ?? null,
        gust_kph: t.day.gust_kph ?? null,
        gust_mph: t.day.gust_mph ?? null,
        precip_mm: t.day.totalprecip_mm ?? null,
        precip_in: t.day.totalprecip_in ?? null,
        vis_km: t.day.avgvis_km ?? null,
        vis_miles: t.day.avgvis_miles ?? null,
        uv: t.day.uv ?? null,
        condition: t.day.condition,
        cloud: forecastMeta.cloudCover,
        is_day: night ? 0 : 1,
      },
      location: { ...e.location, localtime: t.forecastHour?.time ?? `${t.date} ${night ? '00' : '12'}:00` },
      weatherMeta: forecastMeta,
    };
  },
  weatherStatistics = (e, t, locale, imperial = false) => {
    const format = (value, unit, multiplier = 1) => {
      const numeric = (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value));
      if (numeric && unit === ' km' && value >= 0 && value < 1) {
        const metres = Math.round(Number(value) * 1000);
        return metres + (locale === 'ru' || locale === 'uk' ? ' м' : ' m');
      }
      return numeric ? `${Math.round(Number(value) * multiplier)}${unit}` : t.dataUnavailable;
    };
    return [
      { label: t.feels, value: format(imperial ? e.current.feelslike_f : e.current.feelslike_c, imperial ? '°' : '°C') },
      {
        label: t.wind,
        value: format(imperial ? e.current.wind_mph : e.current.wind_kph, imperial ? ' mph' : ' km/h'),
        wind: describeWeatherWind({
          ...e.current,
          wind_kph: e.current.wind_kph ?? e.weatherMeta?.windSpeedKph,
          wind_degree: e.current.wind_degree ?? e.weatherMeta?.windDirection,
        }, locale),
      },
      { label: t.humidity, value: format(e.current.humidity, '%') },
      { label: t.visibility, value: format(imperial ? e.current.vis_miles : e.current.vis_km, imperial ? ' mi' : ' km') },
      { label: t.pressure, value: format(e.current.pressure_mb, ` ${t.pressureUnit}`, 0.750061683) },
      { label: t.gusts, value: format(imperial ? e.current.gust_mph : e.current.gust_kph, imperial ? ' mph' : ' km/h') },
    ];
  };
function WeatherApp({
  embedded: e = !1,
  initialLocation: t = ``,
  fallbackLocation: n = DEFAULT_LOCATION,
  useGeolocation: r = !0,
  minHeight: c = `420px`,
  variant: l = `default`,
  locale: u = `en`,
  managedRefresh = false,
  runtimeController = null,
  now = Date.now,
  clockTimeMs,
  getSolarPhase,
  onLocationSelect,
}) {
  let [d, g] = (0, React.useState)(null),
    [_, v] = (0, React.useState)(!1),
    [y, D] = (0, React.useState)(null),
    [geoPending, setGeoPending] = (0, React.useState)(managedRefresh && !t),
    [salonForecast, setSalonForecast] = (0, React.useState)(false),
    [O, k] = (0, React.useState)(``),
    [A, j] = (0, React.useState)(!1),
    [M, N] = (0, React.useState)(null),
    [P, F] = (0, React.useState)(null),
    [I, L] = (0, React.useState)(``),
    [R, z] = (0, React.useState)(!1),
    [forecastDate, setForecastDate] = (0, React.useState)(null),
    [forecastPeriods, setForecastPeriods] = (0, React.useState)({}),
    [forecastHourTime, setForecastHourTime] = (0, React.useState)(null),
    [hoursExpanded, setHoursExpanded] = (0, React.useState)(true),
    V = next => {
      setHoursExpanded(true);
      setForecastHourTime(null);
      if (typeof next !== 'string') setForecastPeriods({});
      setForecastDate(next);
    },
    forecastTilesRef = (0, React.useMemo)(createForecastTileSceneRef, []),
    ee = (0, React.useRef)(null),
    te = (0, React.useRef)(null),
    H = (0, React.useRef)(null),
    initialLocationRef = (0, React.useRef)(t),
    controllerRef = (0, React.useRef)(null),
    controller = (controllerRef.current ||= runtimeController || createWeatherController({ service: weatherService, locale: u, initialLocation: t, fallbackLocation: n, useGeolocation: r, requireLocation: managedRefresh })),
    U = localeCopy[u] || localeCopy.en,
    locationHeading = controller.getState().location?.manual ? U.selectedLabel : controller.getState().location?.deviceSelection ? U.headerLabel : salonForecast ? U.salonLabel : U.headerLabel,
    W = e && l === `header`,
    G = () => controller.currentLocation().catch(error => { console.error(`Error loading weather:`, error); return false; }),
    K = async location => {
      try {
        const loaded = await (onLocationSelect ? onLocationSelect(location) : controller.setLocation(location));
        if (loaded) V(null);
        return loaded;
      } catch (error) {
        console.error(`Error loading weather for location:`, error);
        return false;
      }
    },
    q = e => {
      if (e) { D(e); setGeoPending(false); v(false); }
    };
  const { panelPresent, panelSceneReady } = useHeaderWeatherPanelPresence(React, W && R, H, now);
  ((0, React.useEffect)(() => {
    let displayedWeather = null;
    const unsubscribe = controller.subscribe(state => {
      g(state.weather);
      if (state.weather && (state.weather !== displayedWeather || (!state.loading && !state.error && !state.geoStatus))) {
        displayedWeather = state.weather;
        setSalonForecast(!state.location?.deviceSelection && ee.current?.getRootNode?.()?.host?.dataset.weatherGeoSource === 'salon');
      }
      v(state.loading);
      setGeoPending(state.geoStatus === `pending`);
      D(resolveWeatherLocationNotice(state, U));
      if (state.weather) k(formatLocation(state.weather.location, u));
    });
    if (!managedRefresh || controller.getState().location) controller.refresh().catch(() => {});
    return () => { unsubscribe(); controller.cancel(); };
  }, [controller]),
    (0, React.useEffect)(() => {
      if (initialLocationRef.current === t) return;
      initialLocationRef.current = t;
      if (t) controller.setLocation(t).catch(() => {});
    }, [controller, t]),
    (0, React.useEffect)(() => {
      if (managedRefresh || typeof window > `u`) return;
      const refresh = () => { if (!document.hidden) controller.refresh().catch(() => {}); };
      const resume = () => { if (Date.now() - controller.getState().lastUpdatedAt >= REFRESH_INTERVAL_MS) refresh(); };
      const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
      window.addEventListener(`online`, refresh);
      document.addEventListener(`visibilitychange`, resume);
      return () => {
        window.clearInterval(timer);
        window.removeEventListener(`online`, refresh);
        document.removeEventListener(`visibilitychange`, resume);
      };
    }, [controller, managedRefresh]),
    (0, React.useEffect)(() => {
      V(null);
    }, [d?.location?.name, d?.location?.lat, d?.location?.lon, R]),
    (0, React.useEffect)(() => {
      if (!W) return;
      let e = ee.current?.getRootNode?.()?.host;
      return (
        e && (e.dataset.weatherExpanded = R ? `true` : `false`),
        () => {
          e && (e.dataset.weatherExpanded = `false`);
        }
      );
    }, [R, W]),
    (0, React.useEffect)(() => {
      if (!W || !R) return;
      let e = e => {
          let t = typeof e.composedPath == `function` ? e.composedPath() : [];
          t.includes(te.current) || t.includes(H.current) || z(!1);
        },
        t = e => {
          e.key === `Escape` && z(!1);
        };
      return (
        window.addEventListener(`pointerdown`, e),
        window.addEventListener(`keydown`, t),
        () => {
          (window.removeEventListener(`pointerdown`, e), window.removeEventListener(`keydown`, t));
        }
      );
    }, [R, W]));
  const renderTimeMs = Number.isFinite(clockTimeMs) ? clockTimeMs : now();
  let ne = () => {
      const phase = getSolarPhase?.(renderTimeMs);
      if (phase?.phase && phase.phase !== 'unavailable') {
        return Number.isFinite(phase.starOpacity) ? phase.starOpacity > .02 : phase.phase === 'night';
      }
      return d?.current?.is_day === 0 || d?.current?.is_day === '0';
    },
    re = async e => {
      (e.preventDefault(), I.trim() && (await K(I.trim()), L(``)));
    },
    J = A && P ? P : d,
    Y = ne(),
    X = W ? `text-white` : A || !Y ? `text-black` : `text-white`,
    ie = e
      ? `weather-app relative overflow-hidden w-full h-full${W ? ` weather-app--header` : ``}`
      : `weather-app relative overflow-hidden w-screen h-screen min-h-dvh`,
    Z = (0, jsxRuntime.jsx)(`div`, {
      className: `weather-app__scene-fallback${W ? ` weather-app__scene-fallback--header` : ``}`,
      children: (0, jsxRuntime.jsx)(`div`, {
        className: `text-sm font-light tracking-[0.35em] uppercase`,
        children: U.loadingScene,
      }),
    }),
    forecastWindow = buildForecastSlots(d, renderTimeMs, { includeToday: true, followClock: true }),
    ae = forecastWindow.slice(1),
    hourEntries = (0, React.useMemo)(() => buildForecastHourEntries(forecastWindow), [d, forecastWindow[0]?.date]),
    hourlySlot = forecastSlotForHour(hourEntries, forecastHourTime),
    forecastTimeZone = d?.location?.tz_id || d?.location?.timezone,
    selectForecastHour = entry => {
      setForecastDate(null);
      setForecastPeriods({});
      setForecastHourTime(entry.timeMs);
    },
    selectedIndex = ae.findIndex(day => day.date === (hourlySlot?.date ?? forecastDate) && day.available),
    B = selectedIndex < 0 && !hourlySlot ? null : selectedIndex,
    Q = hourlySlot ?? (B === null ? null : forecastSlotForPeriod(ae[B], forecastPeriods[forecastDate])),
    $ = (0, React.useMemo)(() => weatherForForecastDay(d, Q), [d, Q]),
    hourAnchor = Q
      ? forecastHourAnchor(hourEntries, Q.date, $?.weatherMeta?.appearanceTimeMs ?? now())
      : forecastHourAnchor(hourEntries, forecastWindow[0]?.date, now(), { current: true }),
    oe = $ ? weatherStatistics($, U, u) : [],
    currentStatistics = d ? weatherStatistics(d, U, u) : [],
    displayStatistics = J ? weatherStatistics(J, U, u, true) : [],
    se = d ? translateCondition(d.current.condition, u) : ``,
    ce = $ ? translateCondition($.current.condition, u) || (hourlySlot ? U.dataUnavailable : ``) : ``,
    observedTime = !Q && $ ? formatWeatherObservationTime($, localeTags[u] || localeTags.en) : null,
    le = J ? translateCondition(J.current.condition, u) : ``,
    ue = d ? formatRegion(d.location, u) : ``,
    de = $ ? formatRegion($.location, u) : ``,
    fe = J ? formatRegion(J.location, u) : ``,
    canRecover = !d && (R || geoPending || (!_ && Boolean(y))),
    canRequestDeviceLocation = managedRefresh && !d && !_ && ['denied', 'timeout', 'unavailable'].includes(controller.getState().geoStatus);
  return W
    ? (0, jsxRuntime.jsxs)(`div`, {
        ref: ee,
        className: `weather-app relative w-full h-full weather-app--header`,
        style: { minHeight: `100%` },
        children: [
          (0, jsxRuntime.jsxs)(`div`, {
            className: `weather-header-preview`,
            'aria-busy': !d && !y && (_ || geoPending) ? true : undefined,
            children: [
              (0, jsxRuntime.jsx)(`div`, {
                className: `absolute inset-0 z-0 weather-app__scene weather-app__scene--header`,
                children: (0, jsxRuntime.jsx)(React.Suspense, {
                  fallback: Z,
                  children: (0, jsxRuntime.jsx)(Scene3D, {
                    fallback: Z,
                    weatherData: d,
                    now,
                    getSolarPhase,
                    isLoading: _ && !d,
                    embedded: !0,
                    variant: `header`,
                    onPortalModeChange: j,
                    onSetExitPortalFunction: N,
                    onPortalWeatherDataChange: F,
                  }),
                }),
              }),
              (d || canRecover) &&
                (0, jsxRuntime.jsx)(`button`, {
                  ref: te,
                  type: `button`,
                  className: `weather-header-trigger${R ? ` is-expanded` : ``}`,
                  onClick: () => z(e => !e),
                  'aria-expanded': R,
                  'aria-controls': `weatherHeaderDropdown`,
                  'aria-label': R ? U.closeDetails : U.openDetails,
                  children: d ? (0, jsxRuntime.jsx)(`div`, {
                    className: `weather-header-card absolute inset-0 z-20`,
                    children: (0, jsxRuntime.jsxs)(`div`, {
                      className: `weather-header-card__content`,
                      children: [
                        (0, jsxRuntime.jsxs)(`div`, {
                          className: `weather-header-card__top`,
                          children: [
                            (0, jsxRuntime.jsxs)(`div`, {
                              className: `weather-header-card__title-block`,
                              children: [
                                (0, jsxRuntime.jsx)(`div`, {
                                  className: `weather-header-card__eyebrow`,
                                  children: locationHeading,
                                }),
                                (0, jsxRuntime.jsxs)(`div`, {
                                  className: `weather-header-card__location-row`,
                                  children: [
                                    (0, jsxRuntime.jsx)(`span`, {
                                      className: `weather-header-card__location`,
                                      children: d.location.name,
                                    }),
                                    d.rateLimited &&
                                      (0, jsxRuntime.jsx)(`span`, {
                                        className: `weather-header-card__demo`,
                                        children: `DEMO`,
                                      }),
                                  ],
                                }),
                                (0, jsxRuntime.jsxs)(`div`, {
                                  className: `weather-header-card__meta`,
                                  children: [
                                    formatLocalTime(d.location.localtime, u),
                                    ue && (0, jsxRuntime.jsxs)(`span`, { children: [` `, `· `, ue] }),
                                  ],
                                }),
                              ],
                            }),
                            (0, jsxRuntime.jsxs)(`div`, {
                              className: `weather-header-card__side`,
                              children: [
                                (0, jsxRuntime.jsx)(`div`, {
                                  className: `weather-header-card__condition`,
                                  children: se,
                                }),
                                (0, jsxRuntime.jsxs)(`div`, {
                                  className: `weather-header-card__toggle`,
                                  children: [
                                    (0, jsxRuntime.jsx)(`span`, {
                                      children: R ? U.closeDetails : U.openDetails,
                                    }),
                                    (0, jsxRuntime.jsx)(`span`, {
                                      className: `weather-header-card__toggle-icon${R ? ` is-open` : ``}`,
                                      children: `⌄`,
                                    }),
                                  ],
                                }),
                              ],
                            }),
                          ],
                        }),
                        (0, jsxRuntime.jsxs)(`div`, {
                          className: `weather-header-card__bottom`,
                          children: [
                            (0, jsxRuntime.jsxs)(`div`, {
                              className: `weather-header-card__temperature`,
                              children: [
                                (0, jsxRuntime.jsx)(`span`, {
                                  className: `weather-header-card__temperature-value`,
                                  children: Math.round(d.current.temp_c),
                                }),
                                (0, jsxRuntime.jsx)(`span`, {
                                  className: `weather-header-card__temperature-unit`,
                                  children: `°C`,
                                }),
                              ],
                            }),
                            (0, jsxRuntime.jsxs)(`div`, {
                              className: `weather-header-card__chips`,
                              children: [
                                (0, jsxRuntime.jsxs)(`div`, {
                                  className: `weather-header-card__chip`,
                                  children: [
                                    (0, jsxRuntime.jsx)(`span`, { children: U.feels }),
                                    (0, jsxRuntime.jsxs)(`strong`, {
                                      children: [currentStatistics[0].value],
                                    }),
                                  ],
                                }),
                                (0, jsxRuntime.jsxs)(`div`, {
                                  className: `weather-header-card__chip`,
                                  children: [
                                    (0, jsxRuntime.jsx)(`span`, { children: U.wind }),
                                    (0, jsxRuntime.jsxs)(`strong`, {
                                      children: renderWeatherWindReading(jsxRuntime, currentStatistics[1].wind, currentStatistics[1].value),
                                    }),
                                  ],
                                }),
                              ],
                            }),
                          ],
                        }),
                      ],
                    }),
                  }) : (0, jsxRuntime.jsxs)(`div`, {
                    className: `weather-header-card__toggle`,
                    children: [
                      (0, jsxRuntime.jsx)(`span`, { children: R ? U.closeDetails : U.openDetails }),
                      (0, jsxRuntime.jsx)(`span`, {
                        className: `weather-header-card__toggle-icon${R ? ` is-open` : ``}`,
                        children: `⌄`,
                      }),
                    ],
                  }),
                }),
              !d && (y || (!managedRefresh && _ && !geoPending)) &&
                (0, jsxRuntime.jsx)(`div`, {
                  className: `weather-header-state weather-header-state--recovery absolute inset-0 z-50`,
                  children: (0, jsxRuntime.jsxs)(`div`, {
                    className: `weather-header-state__inner${y ? ` weather-header-state__inner--error` : ``}${canRequestDeviceLocation ? ` weather-header-state__inner--geolocation` : ``}`,
                    children: [
                      _ && !geoPending && !y && (0, jsxRuntime.jsx)(`div`, { className: `weather-header-state__spinner` }),
                      (0, jsxRuntime.jsx)(`p`, { className: `weather-header-state__notice`, role: `status`, children: y || U.loading }),
                      canRequestDeviceLocation && (0, jsxRuntime.jsx)(`button`, {
                        type: `button`,
                        className: `weather-header-state__geolocation weather-location-selector__current`,
                        onClick: G,
                        title: U.locationPermissionDenied,
                        children: U.currentLocation,
                      }),
                    ],
                  }),
                }),
            ],
          }),
          (d || canRecover) &&
            panelPresent &&
            renderHeaderWeatherDropdown(jsxRuntime, {
              ref: H,
              label: locationHeading,
              closeLabel: U.closeDetails,
              onClose: () => z(!1),
              expanded: R,
            }, (0, jsxRuntime.jsxs)(`div`, {
              className: `weather-header-dropdown`,
              'data-forecast-hour-time': hourlySlot?.forecastHour.timeMs,
              'data-weather-panel-scene': panelSceneReady ? '' : undefined,
              children: [
                $ && panelSceneReady && (0, jsxRuntime.jsx)(`div`, {
                  className: `weather-header-dropdown__scene`,
                  'aria-hidden': true,
                  style: { zIndex: -1, pointerEvents: 'none' },
                  children: (0, jsxRuntime.jsx)(React.Suspense, {
                    fallback: Z,
                    children: (0, jsxRuntime.jsx)(Scene3D, {
                      fallback: Z,
                      weatherData: $,
                      now,
                      getSolarPhase,
                      isLoading: _,
                      embedded: !0,
                      variant: `header-panel`,
                      onPortalModeChange: j,
                      onSetExitPortalFunction: N,
                      onPortalWeatherDataChange: F,
                    }),
                  }),
                }),
                $ && (0, jsxRuntime.jsxs)(`div`, {
                  className: `weather-header-dropdown__hero`,
                  children: [
                    (0, jsxRuntime.jsxs)(`div`, {
                      className: `weather-header-dropdown__hero-top`,
                      children: [
                        (0, jsxRuntime.jsxs)(`div`, {
                          className: `weather-header-dropdown__hero-title`,
                          key: B === null ? `hero-title-now` : `hero-title-${B}`,
                          children: [
                            (0, jsxRuntime.jsx)(`span`, {
                              className: `weather-header-dropdown__eyebrow`,
                              children: Q ? U.forecast : locationHeading,
                            }),
                            (0, jsxRuntime.jsx)(`strong`, { children: $.location.name }),
                            (0, jsxRuntime.jsxs)(`span`, {
                              className: `weather-header-dropdown__hero-meta`,
                              children: [
                                Q ? `${formatForecastDate(Q.date, u, !0)} · ${Q.forecastHour
                                  ? formatWeatherForecastHour(Q.forecastHour, u, forecastTimeZone)
                                  : forecastPeriodLabel(u, Q.period)}` : formatLocalTime($.location.localtime, u),
                                !Q && de && (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, { children: [` `, `· `, de] }),
                              ],
                            }),
                          ],
                        }),
                      ],
                    }),
                    (0, jsxRuntime.jsxs)(`div`, {
                      className: `weather-header-dropdown__hero-bottom`,
                      key: B === null ? `hero-bottom-now` : `hero-bottom-${B}`,
                      children: [
                        (0, jsxRuntime.jsxs)(`div`, {
                          className: `weather-header-dropdown__hero-temp`,
                          children: [
                            (0, jsxRuntime.jsx)(`span`, { children: Math.round($.current.temp_c) }),
                            (0, jsxRuntime.jsx)(`small`, { children: `°C` }),
                          ],
                        }),
                        (0, jsxRuntime.jsxs)(`div`, {
                          className: `weather-header-dropdown__hero-copy`,
                          children: [
                            (0, jsxRuntime.jsx)(`strong`, { children: ce }),
                            (0, jsxRuntime.jsxs)(`span`, {
                              hidden: Boolean(Q) || !observedTime,
                              children: observedTime ? [weatherTimeLabel($, u, U.updated), `:`, ` `, observedTime] : ``,
                            }),
                          ],
                        }),
                        (0, jsxRuntime.jsxs)(`div`, {
                          className: `weather-header-dropdown__hero-chips`,
                          children: [
                            (0, jsxRuntime.jsxs)(`span`, {
                              children: [U.feels, `: `, oe[0].value],
                            }),
                            (0, jsxRuntime.jsxs)(`span`, {
                              className: 'weather-header-dropdown__wind-chip',
                              children: [U.wind, `: `, oe[1].value],
                            }),
                            (0, jsxRuntime.jsxs)(`span`, {
                              children: [U.humidity, `: `, oe[2].value],
                            }),
                          ],
                        }),
                      ],
                    }),
                  ],
                }),
                (0, jsxRuntime.jsxs)(`div`, {
                  className: `weather-header-dropdown__body`,
                  children: [
                    d && (hourAnchor === null ? (0, jsxRuntime.jsx)(`p`, {
                      className: `weather-header-dropdown__notice weather-hour-unavailable`,
                      children: forecastHourUnavailableLabel(u),
                    }) : (0, jsxRuntime.jsx)(HourRuler, {
                      entries: hourEntries,
                      selectedTimeMs: Q?.forecastHour?.timeMs,
                      initialTimeMs: hourAnchor,
                      expanded: hoursExpanded,
                      onToggle: () => setHoursExpanded(open => !open),
                      locale: u,
                      timeZone: forecastTimeZone,
                      location: d?.location,
                      conditionLabel: entry => translateCondition(entry.condition, u),
                      onSelect: selectForecastHour,
                      onReset: Q ? () => {
                        H.current?.querySelector('[data-hour-toggle]')?.focus({ preventScroll: true });
                        V(null);
                      } : undefined,
                    })),
                    (0, jsxRuntime.jsxs)(`div`, {
                      className: `weather-header-dropdown__toolbar`,
                      children: [
                        (0, jsxRuntime.jsx)(`div`, {
                          className: `weather-header-dropdown__section-title`,
                          children: U.forecast,
                        }),
                        (0, jsxRuntime.jsx)(LocationSearch, {
                          onLocationChange: K,
                          onLocationError: q,
                          currentLocation: O,
                          isLoading: _ && !geoPending,
                          isNight: !0,
                          copy: U,
                          compact: !0,
                          locale: u,
                        }),
                        geoPending && !y && renderWeatherLocationProgress(jsxRuntime, U.locating),
                      ],
                    }),
                    y &&
                      (0, jsxRuntime.jsx)(`div`, {
                        className: `weather-header-dropdown__notice`,
                        role: `status`,
                        children: y,
                      }),
                    d && (0, jsxRuntime.jsxs)(`div`, {
                      className: `weather-header-dropdown__forecast-list`,
                      ref: panelSceneReady ? forecastTilesRef : null,
                      children: [
                        (0, jsxRuntime.jsxs)(`button`, {
                          type: `button`,
                          className: `weather-header-dropdown__forecast-pill${B === null ? ` is-active` : ``}`,
                          'aria-pressed': B === null,
                          onClick: () => V(null),
                          children: [
                            (0, jsxRuntime.jsx)(`span`, { children: U.now }),
                            (0, jsxRuntime.jsxs)(`strong`, {
                              children: [Math.round(d.current.temp_c), `°C`],
                            }),
                          ],
                        }),
                        ae.map((slot, index) => {
                          const selected = hourlySlot?.date === slot.date ? hourlySlot : forecastSlotForPeriod(slot, forecastPeriods[slot.date]);
                          const period = selected.period ?? 'day';
                          return renderWeatherForecastTile(jsxRuntime, {
                            slot, selected, weekday: formatForecastDate(slot.date, u), locale: u, period,
                            location: d.location,
                            active: B === index, artVisible: panelSceneReady,
                            condition: slot.available ? translateCondition(selected.day.condition, u) : U.forecastUnavailable,
                            onToggle: () => V(previous => previous === slot.date ? null : slot.date),
                            onPeriodChange: nextPeriod => {
                              setForecastPeriods({ [slot.date]: nextPeriod });
                              V(slot.date);
                            },
                          });
                        }),
                      ],
                    }),
                    $ && (0, jsxRuntime.jsxs)(`div`, {
                      className: `weather-header-dropdown__details-head`,
                      children: [
                        (0, jsxRuntime.jsx)(`span`, { children: U.details }),
                        Q && (0, jsxRuntime.jsx)(`strong`, { children: formatForecastDate(Q.date, u) }),
                      ],
                    }),
                    $ && (0, jsxRuntime.jsx)(`div`, {
                      className: `weather-header-dropdown__details-grid`,
                      children: oe.map(e =>
                        (0, jsxRuntime.jsxs)(
                          `button`,
                          {
                            type: `button`,
                            className: e.wind ? `weather-header-dropdown__detail-card weather-header-dropdown__detail-card--wind`
                              : `weather-header-dropdown__detail-card`,
                            children: [
                              (0, jsxRuntime.jsx)(`span`, { children: e.label }),
                              (0, jsxRuntime.jsx)(`strong`, {
                                children: e.wind ? renderWeatherWindReading(jsxRuntime, e.wind, e.value, true) : e.value,
                              }),
                              renderWeatherCardRim(jsxRuntime),
                            ],
                          },
                          e.wind ? e.label : `${e.label}-${B ?? 'now'}`
                        )
                      ),
                    }),
                  ],
                }),
              ],
            })),
        ],
      })
    : (0, jsxRuntime.jsxs)(`div`, {
        className: ie,
        style: e ? { minHeight: c } : void 0,
        children: [
          (0, jsxRuntime.jsx)(`div`, {
            className: `absolute inset-0 z-0 weather-app__scene${W ? ` weather-app__scene--header` : ``}`,
            children: (0, jsxRuntime.jsx)(React.Suspense, {
              fallback: Z,
              children: (0, jsxRuntime.jsx)(Scene3D, {
                    fallback: Z,
                weatherData: d,
                now,
                getSolarPhase,
                isLoading: _ && !d,
                embedded: e,
                variant: l,
                onPortalModeChange: j,
                onSetExitPortalFunction: N,
                onPortalWeatherDataChange: F,
              }),
            }),
          }),
          d &&
            !_ &&
            !W &&
            (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
              children: [
                A
                  ? (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                      children: [
                        (0, jsxRuntime.jsx)(`div`, {
                          className: `absolute top-6 left-6 z-20 ${X}`,
                          children: (0, jsxRuntime.jsxs)(`button`, {
                            onClick: () => M?.(),
                            className: `flex items-center space-x-2 px-4 py-2 ${X} opacity-80 hover:opacity-100 transition-opacity`,
                            children: [
                              (0, jsxRuntime.jsx)(`svg`, {
                                className: `w-5 h-5`,
                                fill: `none`,
                                stroke: `currentColor`,
                                viewBox: `0 0 24 24`,
                                children: (0, jsxRuntime.jsx)(`path`, {
                                  strokeLinecap: `round`,
                                  strokeLinejoin: `round`,
                                  strokeWidth: 2,
                                  d: `M15 19l-7-7 7-7`,
                                }),
                              }),
                              (0, jsxRuntime.jsx)(`span`, {
                                className: `text-sm font-light`,
                                children: U.back,
                              }),
                            ],
                          }),
                        }),
                        (0, jsxRuntime.jsxs)(`div`, {
                          className: `absolute top-6 right-6 z-20 ${X} text-right`,
                          children: [
                            (0, jsxRuntime.jsxs)(`div`, {
                              className: `text-lg font-light tracking-wide opacity-95`,
                              children: [
                                J.location.name,
                                J.rateLimited &&
                                  (0, jsxRuntime.jsx)(`span`, {
                                    className: `ml-2 text-xs bg-blue-500/20 text-blue-300 px-2 py-1 rounded-full`,
                                    children: `DEMO`,
                                  }),
                              ],
                            }),
                            (0, jsxRuntime.jsx)(`div`, {
                              className: `text-sm opacity-60 tracking-wide`,
                              children: fe,
                            }),
                          ],
                        }),
                      ],
                    })
                  : (0, jsxRuntime.jsxs)(`div`, {
                      className: `absolute top-6 left-6 right-6 z-20 flex items-start justify-between ${X}`,
                      children: [
                        (0, jsxRuntime.jsxs)(`div`, {
                          children: [
                            (0, jsxRuntime.jsxs)(`div`, {
                              className: `text-lg font-light tracking-wide opacity-95`,
                              children: [
                                J.location.name,
                                J.rateLimited &&
                                  (0, jsxRuntime.jsx)(`span`, {
                                    className: `ml-2 text-xs bg-blue-500/20 text-blue-300 px-2 py-1 rounded-full`,
                                    children: `DEMO`,
                                  }),
                              ],
                            }),
                            (0, jsxRuntime.jsx)(`div`, {
                              className: `text-sm opacity-60 tracking-wide`,
                              children: fe,
                            }),
                          ],
                        }),
                        (0, jsxRuntime.jsx)(LocationSearch, {
                          onLocationChange: K,
                          onLocationError: q,
                          currentLocation: O,
                          isLoading: _,
                          isNight: Y,
                          copy: U,
                          locale: u,
                        }),
                      ],
                    }),
                (0, jsxRuntime.jsx)(`div`, {
                  className: `absolute bottom-20 md:bottom-6 left-6 z-20 ${X}`,
                  style: { paddingBottom: `env(safe-area-inset-bottom)` },
                  children: (0, jsxRuntime.jsxs)(`div`, {
                    className: `flex items-end space-x-4`,
                    children: [
                      (0, jsxRuntime.jsxs)(`div`, {
                        className: `flex items-baseline`,
                        children: [
                          (0, jsxRuntime.jsx)(`span`, {
                            className: `text-6xl font-thin leading-none`,
                            children: Math.round(J.current.temp_f),
                          }),
                          (0, jsxRuntime.jsx)(`span`, {
                            className: `text-2xl font-thin opacity-75`,
                            children: `°`,
                          }),
                        ],
                      }),
                      (0, jsxRuntime.jsxs)(`div`, {
                        className: `pb-2`,
                        children: [
                          (0, jsxRuntime.jsx)(`div`, {
                            className: `text-sm font-light opacity-80 capitalize mb-1`,
                            children: le,
                          }),
                          (0, jsxRuntime.jsx)(`div`, {
                            className: `text-xs opacity-60 space-y-0.5`,
                            children: (0, jsxRuntime.jsxs)(`div`, {
                              children: [
                                `H: `,
                                Math.round(J.current.temp_f + 5),
                                `° L:`,
                                ` `,
                                Math.round(J.current.temp_f - 10),
                                `°`,
                              ],
                            }),
                          }),
                        ],
                      }),
                    ],
                  }),
                }),
                (0, jsxRuntime.jsx)(`div`, {
                  className: `absolute bottom-20 md:bottom-6 right-6 z-20 ${X}`,
                  style: { paddingBottom: `env(safe-area-inset-bottom)` },
                  children: (0, jsxRuntime.jsxs)(`div`, {
                    className: `flex flex-col space-y-3 text-right text-sm`,
                    children: [
                      (0, jsxRuntime.jsxs)(`div`, {
                        className: `flex items-center justify-end space-x-2`,
                        children: [
                          (0, jsxRuntime.jsx)(`span`, { className: `opacity-60`, children: U.humidity }),
                          (0, jsxRuntime.jsxs)(`span`, {
                            className: `font-light`,
                            children: [displayStatistics[2].value],
                          }),
                        ],
                      }),
                      (0, jsxRuntime.jsxs)(`div`, {
                        className: `flex items-center justify-end space-x-2`,
                        children: [
                          (0, jsxRuntime.jsx)(`span`, { className: `opacity-60`, children: U.wind }),
                          (0, jsxRuntime.jsxs)(`span`, {
                            className: `font-light`,
                            children: renderWeatherWindReading(jsxRuntime, displayStatistics[1].wind, displayStatistics[1].value, true),
                          }),
                        ],
                      }),
                      (0, jsxRuntime.jsxs)(`div`, {
                        className: `flex items-center justify-end space-x-2`,
                        children: [
                          (0, jsxRuntime.jsx)(`span`, { className: `opacity-60`, children: U.feels }),
                          (0, jsxRuntime.jsxs)(`span`, {
                            className: `font-light`,
                            children: [displayStatistics[0].value],
                          }),
                        ],
                      }),
                      (0, jsxRuntime.jsxs)(`div`, {
                        className: `flex items-center justify-end space-x-2`,
                        children: [
                          (0, jsxRuntime.jsx)(`span`, { className: `opacity-60`, children: U.visibility }),
                          (0, jsxRuntime.jsxs)(`span`, {
                            className: `font-light`,
                            children: [displayStatistics[3].value],
                          }),
                        ],
                      }),
                    ],
                  }),
                }),
              ],
            }),
          _ && !d &&
            (0, jsxRuntime.jsx)(`div`, {
              className: `absolute inset-0 z-50 ${W ? `weather-header-state` : `flex flex-col items-center justify-center text-white`}`,
              children: W
                ? (0, jsxRuntime.jsxs)(`div`, {
                    className: `weather-header-state__inner`,
                    children: [
                      (0, jsxRuntime.jsx)(`div`, { className: `weather-header-state__spinner` }),
                      (0, jsxRuntime.jsx)(`p`, { children: U.loading }),
                    ],
                  })
                : (0, jsxRuntime.jsxs)(jsxRuntime.Fragment, {
                    children: [
                      (0, jsxRuntime.jsx)(`div`, {
                        className: `w-16 h-16 border-4 border-white/30 border-t-white rounded-full animate-spin mb-4`,
                      }),
                      (0, jsxRuntime.jsx)(`p`, {
                        className: `text-lg font-light`,
                        children: `Loading weather data...`,
                      }),
                    ],
                  }),
            }),
          y && !d &&
            (W
              ? (0, jsxRuntime.jsx)(`div`, {
                  className: `weather-header-state absolute inset-0 z-50`,
                  children: (0, jsxRuntime.jsx)(`div`, {
                    className: `weather-header-state__inner weather-header-state__inner--error`,
                    children: (0, jsxRuntime.jsx)(`p`, { children: U.unavailable }),
                  }),
                })
              : (0, jsxRuntime.jsx)(`div`, {
                  className: `inset-0 flex flex-col items-center justify-center bg-black/80 backdrop-blur-lg z-50 ${e ? `absolute` : `fixed`}`,
                  children: (0, jsxRuntime.jsxs)(`div`, {
                    className: `bg-white/10 backdrop-blur-md rounded-3xl p-8 max-w-sm mx-4 text-center border border-white/20`,
                    children: [
                      (0, jsxRuntime.jsx)(`p`, {
                        className: `text-white text-lg font-light mb-6 leading-relaxed`,
                        children: y,
                      }),
                      (0, jsxRuntime.jsx)(`form`, {
                        onSubmit: re,
                        className: `mb-6`,
                        children: (0, jsxRuntime.jsxs)(`div`, {
                          className: `flex items-center space-x-2 bg-white/10 rounded-2xl p-3 border border-white/20`,
                          children: [
                            (0, jsxRuntime.jsx)(`input`, {
                              type: `text`,
                              value: I,
                              onChange: e => L(e.target.value),
                              placeholder: U.enterCityName,
                              className: `flex-1 bg-transparent text-white placeholder-white/60 focus:outline-none text-sm font-light`,
                              disabled: _,
                            }),
                            (0, jsxRuntime.jsx)(`button`, {
                              type: `submit`,
                              className: `text-white/80 hover:text-white transition-colors disabled:opacity-40`,
                              disabled: !I.trim() || _,
                              children: (0, jsxRuntime.jsx)(`svg`, {
                                className: `w-4 h-4`,
                                fill: `none`,
                                stroke: `currentColor`,
                                viewBox: `0 0 24 24`,
                                children: (0, jsxRuntime.jsx)(`path`, {
                                  strokeLinecap: `round`,
                                  strokeLinejoin: `round`,
                                  strokeWidth: 2,
                                  d: `M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z`,
                                }),
                              }),
                            }),
                          ],
                        }),
                      }),
                      (0, jsxRuntime.jsx)(`div`, {
                        className: `flex space-x-3`,
                        children: (0, jsxRuntime.jsx)(`button`, {
                          onClick: G,
                          className: `flex-1 bg-white/20 hover:bg-white/30 px-4 py-3 rounded-2xl text-white font-light transition-all duration-300 border border-white/30 hover:scale-105 text-sm`,
                          disabled: _,
                          children: U.retryLocation,
                        }),
                      }),
                    ],
                  }),
                })),
        ],
      });
}
var ReactDOM = toInteropDefault(getReactDOM()),
  widgetStyles = `*,:before,:after,::backdrop{--tw-border-spacing-x:0;--tw-border-spacing-y:0;--tw-translate-x:0;--tw-translate-y:0;--tw-rotate:0;--tw-skew-x:0;--tw-skew-y:0;--tw-scale-x:1;--tw-scale-y:1;--tw-pan-x: ;--tw-pan-y: ;--tw-pinch-zoom: ;--tw-scroll-snap-strictness:proximity;--tw-gradient-from-position: ;--tw-gradient-via-position: ;--tw-gradient-to-position: ;--tw-ordinal: ;--tw-slashed-zero: ;--tw-numeric-figure: ;--tw-numeric-spacing: ;--tw-numeric-fraction: ;--tw-ring-inset: ;--tw-ring-offset-width:0px;--tw-ring-offset-color:#fff;--tw-ring-color:#3b82f680;--tw-ring-offset-shadow:0 0 #0000;--tw-ring-shadow:0 0 #0000;--tw-shadow:0 0 #0000;--tw-shadow-colored:0 0 #0000;--tw-blur: ;--tw-brightness: ;--tw-contrast: ;--tw-grayscale: ;--tw-hue-rotate: ;--tw-invert: ;--tw-saturate: ;--tw-sepia: ;--tw-drop-shadow: ;--tw-backdrop-blur: ;--tw-backdrop-brightness: ;--tw-backdrop-contrast: ;--tw-backdrop-grayscale: ;--tw-backdrop-hue-rotate: ;--tw-backdrop-invert: ;--tw-backdrop-opacity: ;--tw-backdrop-saturate: ;--tw-backdrop-sepia: ;--tw-contain-size: ;--tw-contain-layout: ;--tw-contain-paint: ;--tw-contain-style: }*,:before,:after{box-sizing:border-box;border:0 solid #e5e7eb}:before,:after{--tw-content:""}html,:host{-webkit-text-size-adjust:100%;tab-size:4;font-feature-settings:normal;font-variation-settings:normal;-webkit-tap-highlight-color:transparent;font-family:Inter,system-ui,sans-serif;line-height:1.5}body{line-height:inherit;margin:0}hr{height:0;color:inherit;border-top-width:1px}abbr:where([title]){-webkit-text-decoration:underline dotted;text-decoration:underline dotted}h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}a{color:inherit;-webkit-text-decoration:inherit;text-decoration:inherit}b,strong{font-weight:bolder}code,kbd,samp,pre{font-feature-settings:normal;font-variation-settings:normal;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace;font-size:1em}small{font-size:80%}sub,sup{vertical-align:baseline;font-size:75%;line-height:0;position:relative}sub{bottom:-.25em}sup{top:-.5em}table{text-indent:0;border-color:inherit;border-collapse:collapse}button,input,optgroup,select,textarea{font-feature-settings:inherit;font-variation-settings:inherit;font-family:inherit;font-size:100%;font-weight:inherit;line-height:inherit;letter-spacing:inherit;color:inherit;margin:0;padding:0}button,select{text-transform:none}button,input:where([type=button]),input:where([type=reset]),input:where([type=submit]){-webkit-appearance:button;background-color:#0000;background-image:none}:-moz-focusring{outline:auto}:-moz-ui-invalid{box-shadow:none}progress{vertical-align:baseline}::-webkit-inner-spin-button{height:auto}::-webkit-outer-spin-button{height:auto}[type=search]{-webkit-appearance:textfield;outline-offset:-2px}::-webkit-search-decoration{-webkit-appearance:none}::-webkit-file-upload-button{-webkit-appearance:button;font:inherit}summary{display:list-item}blockquote,dl,dd,h1,h2,h3,h4,h5,h6,hr,figure,p,pre{margin:0}fieldset{margin:0;padding:0}legend{padding:0}ol,ul,menu{margin:0;padding:0;list-style:none}dialog{padding:0}textarea{resize:vertical}input::placeholder,textarea::placeholder{opacity:1;color:#9ca3af}button,[role=button]{cursor:pointer}:disabled{cursor:default}img,svg,video,canvas,audio,iframe,embed,object{vertical-align:middle;display:block}img,video{max-width:100%;height:auto}[hidden]:where(:not([hidden=until-found])){display:none}.visible{visibility:visible}.invisible{visibility:hidden}.fixed{position:fixed}.absolute{position:absolute}.relative{position:relative}.inset-0{inset:0}.bottom-20{bottom:5rem}.left-6{left:1.5rem}.right-6{right:1.5rem}.top-6{top:1.5rem}.z-0{z-index:0}.z-20{z-index:20}.z-50{z-index:50}.mx-4{margin-left:1rem;margin-right:1rem}.mb-1{margin-bottom:.25rem}.mb-4{margin-bottom:1rem}.mb-6{margin-bottom:1.5rem}.ml-2{margin-left:.5rem}.block{display:block}.inline{display:inline}.flex{display:flex}.h-16{height:4rem}.h-3{height:.75rem}.h-4{height:1rem}.h-5{height:1.25rem}.h-full{height:100%}.h-screen{height:100vh}.min-h-dvh{min-height:100dvh}.w-16{width:4rem}.w-3{width:.75rem}.w-32{width:8rem}.w-4{width:1rem}.w-5{width:1.25rem}.w-full{width:100%}.w-screen{width:100vw}.min-w-0{min-width:0}.max-w-sm{max-width:24rem}.flex-1{flex:1}.grow{flex-grow:1}@keyframes spin{to{transform:rotate(360deg)}}.animate-spin{animation:1s linear infinite spin}.flex-col{flex-direction:column}.items-start{align-items:flex-start}.items-end{align-items:flex-end}.items-center{align-items:center}.items-baseline{align-items:baseline}.justify-end{justify-content:flex-end}.justify-center{justify-content:center}.justify-between{justify-content:space-between}.space-x-1>:not([hidden])~:not([hidden]){--tw-space-x-reverse:0;margin-right:calc(.25rem * var(--tw-space-x-reverse));margin-left:calc(.25rem * calc(1 - var(--tw-space-x-reverse)))}.space-x-2>:not([hidden])~:not([hidden]){--tw-space-x-reverse:0;margin-right:calc(.5rem * var(--tw-space-x-reverse));margin-left:calc(.5rem * calc(1 - var(--tw-space-x-reverse)))}.space-x-3>:not([hidden])~:not([hidden]){--tw-space-x-reverse:0;margin-right:calc(.75rem * var(--tw-space-x-reverse));margin-left:calc(.75rem * calc(1 - var(--tw-space-x-reverse)))}.space-x-4>:not([hidden])~:not([hidden]){--tw-space-x-reverse:0;margin-right:calc(1rem * var(--tw-space-x-reverse));margin-left:calc(1rem * calc(1 - var(--tw-space-x-reverse)))}.space-y-0\\.5>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.125rem * calc(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.125rem * var(--tw-space-y-reverse))}.space-y-3>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.75rem * calc(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.75rem * var(--tw-space-y-reverse))}.overflow-hidden{overflow:hidden}.rounded-2xl{border-radius:1rem}.rounded-3xl{border-radius:1.5rem}.rounded-full{border-radius:9999px}.border{border-width:1px}.border-4{border-width:4px}.border-black\\/30{border-color:#0000004d}.border-white\\/20{border-color:#fff3}.border-white\\/30{border-color:#ffffff4d}.border-t-black{--tw-border-opacity:1;border-top-color:rgb(0 0 0/var(--tw-border-opacity,1))}.border-t-white{--tw-border-opacity:1;border-top-color:rgb(255 255 255/var(--tw-border-opacity,1))}.bg-black\\/80{background-color:#000c}.bg-blue-500\\/20{background-color:#3b82f633}.bg-transparent{background-color:#0000}.bg-white\\/10{background-color:#ffffff1a}.bg-white\\/20{background-color:#fff3}.p-1{padding:.25rem}.p-3{padding:.75rem}.p-8{padding:2rem}.px-2{padding-left:.5rem;padding-right:.5rem}.px-3{padding-left:.75rem;padding-right:.75rem}.px-4{padding-left:1rem;padding-right:1rem}.py-1{padding-top:.25rem;padding-bottom:.25rem}.py-2{padding-top:.5rem;padding-bottom:.5rem}.py-3{padding-top:.75rem;padding-bottom:.75rem}.pb-2{padding-bottom:.5rem}.text-center{text-align:center}.text-right{text-align:right}.text-2xl{font-size:1.5rem;line-height:2rem}.text-6xl{font-size:3.75rem;line-height:1}.text-lg{font-size:1.125rem;line-height:1.75rem}.text-sm{font-size:.875rem;line-height:1.25rem}.text-xs{font-size:.75rem;line-height:1rem}.font-light{font-weight:300}.font-thin{font-weight:100}.uppercase{text-transform:uppercase}.capitalize{text-transform:capitalize}.leading-none{line-height:1}.leading-relaxed{line-height:1.625}.tracking-\\[0\\.35em\\]{letter-spacing:.35em}.tracking-wide{letter-spacing:.025em}.text-black{--tw-text-opacity:1;color:rgb(0 0 0/var(--tw-text-opacity,1))}.text-black\\/60{color:#0009}.text-blue-300{--tw-text-opacity:1;color:rgb(147 197 253/var(--tw-text-opacity,1))}.text-white{--tw-text-opacity:1;color:rgb(255 255 255/var(--tw-text-opacity,1))}.text-white\\/60{color:#fff9}.text-white\\/80{color:#fffc}.placeholder-black\\/40::placeholder{color:#0006}.placeholder-white\\/40::placeholder{color:#fff6}.placeholder-white\\/60::placeholder{color:#fff9}.opacity-60{opacity:.6}.opacity-75{opacity:.75}.opacity-80{opacity:.8}.opacity-95{opacity:.95}.ring{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(3px + var(--tw-ring-offset-width)) var(--tw-ring-color);box-shadow:var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow,0 0 #0000)}.blur{--tw-blur:blur(8px);filter:var(--tw-blur) var(--tw-brightness) var(--tw-contrast) var(--tw-grayscale) var(--tw-hue-rotate) var(--tw-invert) var(--tw-saturate) var(--tw-sepia) var(--tw-drop-shadow)}.filter{filter:var(--tw-blur) var(--tw-brightness) var(--tw-contrast) var(--tw-grayscale) var(--tw-hue-rotate) var(--tw-invert) var(--tw-saturate) var(--tw-sepia) var(--tw-drop-shadow)}.backdrop-blur-lg{--tw-backdrop-blur:blur(16px);-webkit-backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia);backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia)}.backdrop-blur-md{--tw-backdrop-blur:blur(12px);-webkit-backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia);backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia)}.transition-all{transition-property:all;transition-duration:.15s;transition-timing-function:cubic-bezier(.4,0,.2,1)}.transition-colors{transition-property:color,background-color,border-color,text-decoration-color,fill,stroke;transition-duration:.15s;transition-timing-function:cubic-bezier(.4,0,.2,1)}.transition-opacity{transition-property:opacity;transition-duration:.15s;transition-timing-function:cubic-bezier(.4,0,.2,1)}.duration-300{transition-duration:.3s}:host{color:#fff;width:100%;height:100%;min-height:420px;font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Oxygen,Ubuntu,Cantarell,Fira Sans,Droid Sans,Helvetica Neue,sans-serif;display:block}:host([data-weather-variant=header]){height:100%;min-height:100%}*,:before,:after{box-sizing:border-box}[data-weather-widget-root]{width:100%;height:100%;min-height:inherit}.weather-app{isolation:isolate;width:100%;height:100%}.weather-app__scene-fallback{color:#ffffffb3;background:0 0;justify-content:center;align-items:center;display:flex;position:absolute;inset:0}.weather-app--header{box-shadow:none;background:0 0;border:none;border-radius:0;overflow:visible}.weather-app--header:before{content:none}.weather-app--header .weather-app__scene,.weather-app--header .weather-app__scene--header{pointer-events:none;background:0 0;width:112%;height:calc(100% + 70px);min-height:calc(100% + 70px);display:block;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);transform-origin:center center;overflow:visible;-webkit-mask-image:radial-gradient(202% 196% at 50% 59%,#000 0% 69%,#000000f2 83%,#000000d1 95%,#0000 100%);mask-image:radial-gradient(202% 196% at 50% 59%,#000 0% 69%,#000000f2 83%,#000000d1 95%,#0000 100%);-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}.weather-app__scene-fallback--header{color:#fff4ddd1;z-index:2;background:0 0}.weather-header-card:before{content:none}.weather-header-card__content{z-index:6;color:#fff6e4;text-shadow:0 1px 2px #0000008f;flex-direction:column;justify-content:space-between;height:100%;padding:4px 10px 7px;display:flex;position:relative}.weather-header-card__top{z-index:6;justify-content:space-between;align-items:flex-start;gap:8px;display:flex;position:relative}.weather-header-card__title-block{min-width:0;max-width:46%;transform:translate(10px,-1px)}.weather-header-card__eyebrow{text-transform:none;letter-spacing:.18em;color:#ffe7b89e;margin-bottom:1px;font-size:7px}.weather-header-card__location-row{align-items:center;gap:6px;min-width:0;display:flex}.weather-header-card__location{white-space:nowrap;text-overflow:ellipsis;max-width:100%;font-size:14px;font-weight:600;line-height:1.02;display:block;overflow:hidden}.weather-header-card__demo{color:#b6dbff;letter-spacing:.12em;text-transform:uppercase;background:0 0;border:none;border-radius:999px;flex-shrink:0;padding:1px 5px;font-size:8px}.weather-header-card__meta{color:#ffefd1ad;white-space:nowrap;text-overflow:ellipsis;margin-top:1px;font-size:7px;overflow:hidden}.weather-header-card__condition{z-index:7;text-align:right;color:#fff6e0db;-webkit-line-clamp:2;-webkit-box-orient:vertical;flex-shrink:0;max-width:min(43%,126px);padding-top:0;font-size:8px;line-height:1.08;display:-webkit-box;position:relative;overflow:hidden}.weather-header-card__bottom{z-index:6;justify-content:space-between;align-items:flex-end;gap:6px;display:flex;position:relative;transform:translateY(1px)}.weather-header-card__temperature{flex-shrink:0;align-items:flex-start;gap:2px;line-height:.88;display:flex;transform:translate(9px,4px)}.weather-header-card__temperature-value{letter-spacing:-.05em;font-size:28px;font-weight:200}.weather-header-card__temperature-unit{color:#ffeecfc2;margin-top:2px;font-size:10px}.weather-header-card__chips{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;width:min(100%,132px);min-width:108px;max-width:52%;display:grid;transform:translate(var(--weather-chips-offset-x,-12px),8px)}.weather-header-card__chip{-webkit-backdrop-filter:none;backdrop-filter:none;background:0 0;border:none;border-radius:12px;min-width:0;padding:3px 5px}.weather-header-card__chip>span{letter-spacing:.14em;text-transform:uppercase;color:#ffe7b894;margin-bottom:1px;font-size:5px;display:block}.weather-header-card__chip strong{color:#fff4dc;white-space:nowrap;font-size:8px;font-weight:600;display:block}.weather-header-state{z-index:4;-webkit-backdrop-filter:none;backdrop-filter:none;color:#fff2d2;background:0 0;justify-content:center;align-items:center;display:flex;position:absolute;inset:0}.weather-header-state__inner{letter-spacing:.08em;text-transform:uppercase;background:0 0;border:none;border-radius:999px;align-items:center;gap:10px;padding:10px 14px;font-size:12px;display:inline-flex}.weather-header-state__inner--error{letter-spacing:.03em;text-transform:none}.weather-header-state__spinner{border:2px solid #ffffff2e;border-top-color:#ffeecff5;border-radius:999px;width:14px;height:14px;animation:.9s linear infinite weatherHeaderSpin}@keyframes weatherHeaderSpin{to{transform:rotate(360deg)}}:host([data-weather-variant=header]),:host([data-weather-variant=header]) [data-weather-widget-root]{overflow:visible}.weather-app--header{box-shadow:none;background:0 0;border-radius:0;overflow:visible}.weather-app--header:before{display:none}.weather-header-preview{height:100%;min-height:100%;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;isolation:isolate;background:0 0;border-radius:0;position:relative;overflow:visible}.weather-header-preview:before{display:none}.weather-header-trigger{z-index:4;cursor:pointer;text-align:left;background:0 0;border:0;width:100%;height:100%;margin:0;padding:0;position:absolute;inset:0}.weather-header-trigger:focus-visible{border-radius:0;outline:none}.weather-header-card{z-index:5;pointer-events:none;position:absolute;inset:0}.weather-header-card:before{display:none}.weather-header-card__side{flex-direction:column;align-items:flex-end;gap:4px;max-width:40%;display:flex;transform:translate(-12px,8px)}.weather-header-card__condition{max-width:100%}.weather-header-card__toggle{color:#ffeecfcc;letter-spacing:.12em;text-transform:uppercase;-webkit-backdrop-filter:none;backdrop-filter:none;white-space:nowrap;background:0 0;border:none;border-radius:999px;align-items:center;gap:6px;min-height:22px;padding:2px 6px;font-size:6px;display:inline-flex}.weather-header-card__toggle-icon{line-height:1;transition:transform .28s;display:inline-flex}.weather-header-card__toggle-icon.is-open{transform:rotate(180deg)}.weather-header-dropdown{z-index:44;-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);background:radial-gradient(circle at 0 0,#eac56f1f,#0000 35%),linear-gradient(#0b1311fa 0%,#040807fa 100%);border:1px solid #e5ca8929;border-radius:28px;flex-direction:column;width:min(520px,100vw - 32px);max-height:min(600px,100vh - 124px);display:flex;position:absolute;top:calc(100% + 14px);left:0;overflow:hidden;box-shadow:0 28px 64px #0000007a,inset 0 1px #ffffff14}.weather-header-dropdown__hero{isolation:isolate;border-bottom:1px solid #ffe8b01a;min-height:176px;position:relative;overflow:hidden}.weather-header-dropdown__hero:after{content:"";pointer-events:none;background:linear-gradient(#050a0947 0%,#050a0900 26%,#050a09c7 100%),linear-gradient(90deg,#050a09a3 0%,#050a0914 40%,#050a097a 100%);position:absolute;inset:0}.weather-header-dropdown__scene{z-index:0;position:absolute;inset:0}.weather-header-dropdown__hero-top,.weather-header-dropdown__hero-bottom{z-index:3;justify-content:space-between;gap:9px;width:100%;padding:11px 11px 0;display:flex;position:relative}.weather-header-dropdown__hero-title,.weather-header-dropdown__hero-temp,.weather-header-dropdown__hero-copy,.weather-header-dropdown__hero-chips{z-index:4;position:relative}.weather-header-dropdown__hero-top{align-items:flex-start}.weather-header-dropdown__hero-bottom{flex-wrap:wrap;align-items:flex-end;padding:0 11px 11px;position:absolute;bottom:0;left:0;right:0}.weather-header-dropdown__eyebrow{letter-spacing:.18em;text-transform:uppercase;color:#ffe7b8a8;margin-bottom:6px;font-size:10px;display:block}.weather-header-dropdown__hero-title strong{color:#fff6e4;font-size:17px;line-height:1.1;display:block}.weather-header-dropdown__hero-meta{color:#ffefd1b8;margin-top:4px;font-size:10px;display:block}.weather-header-dropdown__close{color:#fff6e4;cursor:pointer;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);background:#050c0a94;border:1px solid #ffe8b029;border-radius:999px;justify-content:center;align-items:center;width:32px;height:32px;font-size:20px;line-height:1;display:inline-flex}.weather-header-dropdown__close:hover{background:#0f1b18c7}.weather-header-dropdown__hero-temp{color:#fff6e4;align-items:flex-start;line-height:.88;display:inline-flex}.weather-header-dropdown__hero-temp span{letter-spacing:-.06em;font-size:50px;font-weight:200}.weather-header-dropdown__hero-temp small{color:#ffeecfcc;margin-top:6px;font-size:13px}.weather-header-dropdown__hero-copy{color:#fff2d6;flex-direction:column;flex:1;gap:4px;min-width:0;display:flex}.weather-header-dropdown__hero-copy strong{font-size:14px;line-height:1.2}.weather-header-dropdown__hero-copy span{color:#ffefd1bd;font-size:10px}.weather-header-dropdown__hero-chips{flex-wrap:wrap;justify-content:flex-end;gap:6px;min-width:100%;display:flex}.weather-header-dropdown__hero-chips>span{color:#fff4dde6;letter-spacing:.06em;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);background:#050c0a94;border:1px solid #ffe0a524;border-radius:999px;align-items:center;min-height:26px;padding:5px 8px;font-size:9px;display:inline-flex}.weather-header-dropdown__body{flex-direction:column;flex:auto;gap:9px;padding:11px;display:flex;overflow:auto}.weather-header-dropdown__toolbar{flex-direction:column;align-items:stretch;gap:8px;display:flex}.weather-header-dropdown__section-title,.weather-header-dropdown__details-head{color:#fff2d6;letter-spacing:.16em;text-transform:uppercase;justify-content:space-between;align-items:center;gap:12px;font-size:12px;display:flex}.weather-header-dropdown__details-head strong{color:#ffe8b0e0;font-size:11px}.weather-header-dropdown__notice{color:#ffd4d4;background:#46121261;border:1px solid #ffb1b12e;border-radius:18px;padding:12px 14px;font-size:13px;line-height:1.5}.weather-header-dropdown__forecast-list{grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;display:grid}.weather-header-dropdown__forecast-pill,.weather-header-dropdown__detail-card{color:#fff4dc;text-align:left;cursor:pointer;background:#0a1210b8;border:1px solid #ffe8b01f;border-radius:15px;flex-direction:column;gap:4px;padding:8px 9px;transition:transform .24s,border-color .24s,background .24s;display:flex}.weather-header-dropdown__forecast-pill:hover,.weather-header-dropdown__detail-card:hover{background:#101c18e0;border-color:#ffe0a547;transform:translateY(-1px)}.weather-header-dropdown__forecast-pill.is-active{background:radial-gradient(circle at 0 0,#ffd98524,#0000 48%),#101c18f0;border-color:#ffe0a56b}.weather-header-dropdown__forecast-pill span,.weather-header-dropdown__detail-card>span{letter-spacing:.14em;text-transform:uppercase;color:#ffe7b894;font-size:9px}.weather-header-dropdown__forecast-pill strong,.weather-header-dropdown__detail-card strong{color:#fff4dc;font-size:13px;line-height:1.25}.weather-header-dropdown__forecast-pill em{color:#ffefd1b8;font-size:10px;font-style:normal;line-height:1.35}.weather-header-dropdown__details-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;display:grid}.weather-location-selector{min-width:0}.weather-location-selector--compact{flex:1;justify-content:flex-end;align-items:center;gap:8px;min-width:0;display:flex}.weather-location-selector--stacked{flex-direction:column;align-items:flex-end;gap:8px;display:flex}.weather-location-selector__form{min-width:0}.weather-location-selector__form--compact{flex:1;max-width:244px}.weather-location-selector__search-wrap{min-width:0;position:relative}.weather-location-selector__search{-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);background:#08100e94;border:1px solid #ffe0a524;border-radius:999px;align-items:center;gap:4px;min-width:0;min-height:38px;padding:0 6px 0 8px;display:flex}.weather-location-selector__input{width:100%;min-width:0;flex:1 1 auto;font-size:10px;line-height:1.3}.weather-location-selector--compact,.weather-location-selector__form--compact,.weather-location-selector--compact .weather-location-selector__search-wrap,.weather-location-selector--compact .weather-location-selector__search{width:100%;max-width:100%;min-width:0}.weather-header-dropdown__toolbar .weather-location-selector--compact{flex:1 1 auto;min-width:0}.weather-location-selector__current{white-space:nowrap}.weather-location-selector__current--compact{flex-shrink:0;padding:0 2px}.weather-location-selector__suggestions{z-index:8;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);background:#070d0cf5;border:1px solid #ffe0a524;border-radius:18px;flex-direction:column;gap:2px;max-height:220px;padding:8px;display:flex;position:absolute;top:calc(100% + 8px);left:0;right:0;overflow:auto;box-shadow:0 18px 30px #0000004d}.weather-location-selector__suggestions.is-night{background:#050a09f5}.weather-location-selector__suggestions-label{letter-spacing:.16em;text-transform:uppercase;color:#ffe7b894;padding:2px 6px 6px;font-size:9px}.weather-location-selector__suggestion{color:#fff4dc;text-align:left;cursor:pointer;background:#ffffff05;border:0;border-radius:12px;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:8px 9px;transition:background .22s,transform .22s;display:flex}.weather-location-selector__suggestion:hover{background:#ffe0a51a;transform:translateY(-1px)}.weather-location-selector__suggestion strong{color:#fff4dc;font-size:12px;font-weight:600}.weather-location-selector__suggestion span{color:#ffefd1b3;font-size:10px}.weather-location-selector__suggestion--status{cursor:default}.weather-location-selector__suggestion--status:hover{background:#ffffff05;transform:none}@media (width<=640px){.weather-header-preview{border-radius:0;height:100%;min-height:100%}.weather-header-card__content{padding:5px 7px 6px}.weather-header-card__title-block{max-width:48%;transform:translate(5px)}.weather-header-card__side{max-width:42%;transform:translate(-6px,6px)}.weather-header-card__location{font-size:13px}.weather-header-card__condition{max-width:min(47%,120px);font-size:7px}.weather-header-card__temperature-value{font-size:24px}.weather-header-card__temperature{transform:translate(4px,3px)}.weather-header-card__chips{width:min(100%,118px);min-width:96px;transform:translate(var(--weather-chips-offset-x,-6px),6px)}.weather-header-dropdown{width:min(100vw - 20px,420px);max-height:min(72vh,100vh - 104px);left:50%;transform:translate(-50%)}.weather-header-dropdown__hero{min-height:166px}.weather-header-dropdown__toolbar{flex-direction:column;align-items:stretch}.weather-header-dropdown__forecast-list,.weather-header-dropdown__details-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.weather-location-selector--compact{width:100%}.weather-location-selector__form--compact{max-width:none}.weather-location-selector__current--compact{align-self:flex-end}}@media (width<=460px){.weather-header-preview{height:100%;min-height:100%}.weather-header-card__top{gap:8px}.weather-header-card__title-block{max-width:52%;transform:translate(0)}.weather-header-card__side{max-width:44%;transform:translateY(4px)}.weather-header-card__toggle span:first-child{display:none}.weather-header-card__toggle{min-height:20px;padding-inline:6px}.weather-header-card__temperature-value{font-size:22px}.weather-header-card__temperature{transform:translateY(2px)}.weather-header-card__chips{gap:4px;width:min(100%,108px);min-width:92px;transform:translateY(4px)}.weather-header-card__chip{padding:3px 5px}.weather-header-dropdown__forecast-list,.weather-header-dropdown__details-grid{grid-template-columns:1fr}}::-webkit-scrollbar{width:6px}::-webkit-scrollbar-track{background:#ffffff1a;border-radius:3px}::-webkit-scrollbar-thumb{background:#ffffff4d;border-radius:3px}::-webkit-scrollbar-thumb:hover{background:#ffffff80}.hover\\:scale-105:hover{--tw-scale-x:1.05;--tw-scale-y:1.05;transform:translate(var(--tw-translate-x), var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.hover\\:bg-white\\/30:hover{background-color:#ffffff4d}.hover\\:text-black:hover{--tw-text-opacity:1;color:rgb(0 0 0/var(--tw-text-opacity,1))}.hover\\:text-white:hover{--tw-text-opacity:1;color:rgb(255 255 255/var(--tw-text-opacity,1))}.hover\\:opacity-100:hover{opacity:1}.focus\\:outline-none:focus{outline-offset:2px;outline:2px solid #0000}.disabled\\:opacity-40:disabled{opacity:.4}@media (width>=768px){.md\\:bottom-6{bottom:1.5rem}.md\\:w-48{width:12rem}.md\\:text-base{font-size:1rem;line-height:1.5rem}.md\\:text-sm{font-size:.875rem;line-height:1.25rem}}:host([data-weather-mounted]){--weather-chips-offset-x:0px}`,
  mountedWidgets = new WeakMap(),
  resolveHost = e => {
    if (typeof e == `string`) {
      let t = document.querySelector(e);
      if (!t) throw Error(`Weather widget target "${e}" was not found.`);
      return t;
    }
    if (e instanceof Element) return e;
    throw Error(`Weather widget target must be a selector or DOM element.`);
  },
  prepareShadowRoot = (e, t, n) => {
    let r = e.shadowRoot || e.attachShadow({ mode: `open` });
    if (!r.querySelector(`style[data-weather-widget-styles]`)) {
      let e = document.createElement(`style`);
      ((e.dataset.weatherWidgetStyles = `true`), (e.textContent = widgetStyles + HEADER_WEATHER_RECOVERY_STYLES + FORECAST_TILE_STYLES), r.appendChild(e));
    }
    let i = r.querySelector(`[data-weather-widget-root]`);
    return (
      i || ((i = document.createElement(`div`)), (i.dataset.weatherWidgetRoot = `true`), r.appendChild(i)),
      (e.style.display ||= `block`),
      (e.style.width ||= `100%`),
      n === `header`
        ? ((e.style.height ||= `100%`), (e.style.minHeight ||= `100%`))
        : ((e.style.height ||= t), (e.style.minHeight ||= t)),
      (i.style.width = `100%`),
      (i.style.height = `100%`),
      (i.style.minHeight = n === `header` ? `100%` : t),
      i
    );
  },
  mountWeatherWidget = (e, t = {}) => {
    let n = resolveHost(e),
      r = t.variant || `default`,
      i = t.minHeight || (r === `header` ? `132px` : `420px`),
      s = prepareShadowRoot(n, i, r);
    ((n.dataset.weatherVariant = r), mountedWidgets.get(n)?.unmount());
    let c = (0, ReactDOM.createRoot)(s);
    const runtimeController = createWeatherController({ service: weatherService, locale: t.locale || `en`, initialLocation: t.initialLocation || ``, fallbackLocation: t.fallbackLocation || `Leipzig`, useGeolocation: t.useGeolocation ?? false, requireLocation: t.managedRefresh ?? false });
    const now = typeof t.now === 'function' ? t.now : Date.now;
    let clockMinute, solarPhase, disposed = false;
    const syncClock = (timeMs = now()) => {
      if (disposed || !Number.isFinite(timeMs)) return;
      const minute = Math.floor(timeMs / 60000);
      const phase = t.getSolarPhase?.(timeMs)?.phase;
      if (clockMinute === minute && solarPhase === phase) return;
      clockMinute = minute;
      solarPhase = phase;
      c.render(
        (0, jsxRuntime.jsx)(React.StrictMode, {
          children: (0, jsxRuntime.jsx)(WeatherApp, {
            embedded: !0,
            minHeight: i,
            variant: r,
            locale: t.locale || `en`,
            initialLocation: t.initialLocation || ``,
            fallbackLocation: t.fallbackLocation || `Leipzig`,
            useGeolocation: t.useGeolocation ?? !1,
            managedRefresh: t.managedRefresh ?? false,
            runtimeController,
            now,
            clockTimeMs: timeMs,
            getSolarPhase: t.getSolarPhase,
          onLocationSelect: t.onLocationSelect,
          }),
        })
      );
    };
    syncClock();
    let l = {
      host: n,
      shadowRoot: n.shadowRoot,
      root: c,
      forgetLocation: weatherService.forgetLocation,
      refresh: runtimeController.refresh,
      setLocation: runtimeController.setLocation,
      getState: runtimeController.getState,
      formatPlaceName: weatherService.formatPlaceName,
      observationTime: formatWeatherObservationTime,
      observationLabel: weatherTimeLabel,
      getForecastCloudCover: resolveForecastCloudCover,
      getForecastNoonMs: resolveForecastNoonMs,
      getForecastSceneContext: buildForecastSceneContext,
      getForecastSlots: (data, timeMs = now(), options) => buildForecastSlots(data, timeMs, options),
      getForecastSlotForPeriod: forecastSlotForPeriod,
      getForecastSlotForHour: (slots, timeMs) => forecastSlotForHour(buildForecastHourEntries(slots), timeMs),
      getForecastWeather: weatherForForecastDay,
      setLocationStatus: runtimeController.setLocationStatus,
      syncClock,
      unmount: () => {
        disposed = true;
        (runtimeController.dispose(), c.unmount(), delete n.dataset.weatherVariant, mountedWidgets.delete(n));
      },
    };
    return (mountedWidgets.set(n, l), l);
  },
  unmountWeatherWidget = e => {
    let t = resolveHost(e);
    mountedWidgets.get(t)?.unmount();
  };
export {
  WeatherApp as WeatherApp,
  mountWeatherWidget as mountWeatherWidget,
  unmountWeatherWidget as unmountWeatherWidget,
};
