# Суточные показатели HUNDESALON_NIKA

Сборщик `nika-service-metrics` работает через [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/). У него нет HTTP-обработчика. Публичный домен, адрес workers.dev и URL предпросмотра отключены. Обработка писем выполняется отдельно, в облачном задании с подключённым Gmail.

## Какие данные нужны

| Привязка | Назначение |
| --- | --- |
| ARCHIVE | D1 `nika-service-metrics-v1`, юрисдикция ЕС. Схема в `schema.sql` |
| ACCOUNT_TAG, ZONE_TAG, SCRIPT_NAME | Идентификаторы аккаунта, зоны сайта и рабочего скрипта Pages |
| ANALYTICS_TOKEN | [Зашифрованный секрет](https://developers.cloudflare.com/workers/configuration/secrets/) с правами Account Analytics Read только в аккаунте салона и Analytics Read для домена сайта |

Не сохранять секрет в исходниках, отчётах или открытых переменных. Worker не использует OAuth компьютера. При смене проекта Pages обновить SCRIPT_NAME в привязках.

## Расписание и повторы

Постоянный триггер `15 * * * *` работает по UTC. Код определяет момент сбора за предыдущие сутки по часовому поясу Europe/Berlin, первый штатный запрос в 10:15. В остальные часы он проверяет пропуски и обращается к API, только если есть незаполненная дата. За запуск обрабатывается одна дата. Приоритет у вчерашних суток. Сбор пропусков учитывает 89 полных суток для Pages и 30 для Security Events.

В `daily` одна строка на дату UTC. Отсутствующие данные остаются NULL. Дубли запусков не перезаписывают сохранённые значения. Число событий относится к выборке и не показывает точное число атак. Тела запросов, IP посетителей, URL, данные о местоположении и переписка в архив не попадают.

## Проверка и резервная копия

- Открыть D1 → nika-service-metrics-v1 → Console. Запрос `SELECT * FROM daily ORDER BY day DESC LIMIT 10` показывает последние даты.
- При пропусках проверить Cron Events и права токена. Запуск тестов из корня проекта — `node --test workers/service-metrics/index.test.mjs tools/pull-service-metrics.test.mjs tools/archive-service-metrics.test.mjs`.
- Команда `node tools/pull-service-metrics.mjs` копирует суточные итоги из D1 в `output/service-history` при доступной авторизации. Конфликтующие локальные файлы не заменяются. Этот шаг не участвует в облачном сборе.
- При повторном развёртывании сохранить привязки и секрет, расписание, отсутствие маршрутов и выключенные URL предпросмотра. Не запускать второй сборщик того же проекта.

Ограничения тарифов действуют независимо от программного расписания. [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) и [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/). Проверено 20 декабря 2026 года.
