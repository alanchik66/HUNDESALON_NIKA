import { adminJson, authorizeAdmin } from '../../_lib/site-admin-auth.js';
import { enforceRateLimit } from '../../_lib/http-security.js';
import { getEnvValue, getGoogleOAuthAccessToken, hasUsableValue } from '../../_lib/platform-integrations.js';

const required = ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'GOOGLE_OAUTH_REFRESH_TOKEN'];

async function readMetadata(url, token) {
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      signal: globalThis.AbortSignal.timeout(6000),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    });
    // Do not parse, return or log upstream content, identifiers or credentials.
    await response.body?.cancel().catch(() => {});
    if (response.status === 200) return 'ok';
    if (response.status === 401 || response.status === 403) return 'access_denied';
    if (response.status === 404) return 'not_found';
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function onRequest({ request, env }) {
  const denied = await authorizeAdmin(request, env);
  if (denied) return denied;
  if (request.method !== 'POST') return adminJson({ error: 'method_not_allowed' }, 405);
  const limited = await enforceRateLimit(request, { route: 'admin-google-check', limit: 6, windowSec: 60 });
  if (limited) return limited;

  const sheet = getEnvValue(env, 'SHEET_ID');
  const calendar = getEnvValue(env, 'GOOGLE_CALENDAR_ID');
  const checks = {
    oauth: 'not_checked',
    sheets: hasUsableValue(sheet) ? 'not_checked' : 'not_configured',
    calendar: hasUsableValue(calendar) ? 'not_checked' : 'not_configured',
  };
  if (!required.every(key => hasUsableValue(getEnvValue(env, key)))) {
    checks.oauth = 'not_configured';
    return adminJson({ ok: false, checks });
  }

  let token;
  try {
    token = await getGoogleOAuthAccessToken(env, { fresh: true });
    checks.oauth = token ? 'ok' : 'refresh_failed';
  } catch {
    checks.oauth = 'unavailable';
  }
  if (!token) return adminJson({ ok: false, checks });

  const [sheets, calendarStatus] = await Promise.all([
    checks.sheets === 'not_checked'
      ? readMetadata('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheet) + '?fields=spreadsheetId', token)
      : checks.sheets,
    checks.calendar === 'not_checked'
      ? readMetadata('https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(calendar) + '?fields=id', token)
      : checks.calendar,
  ]);
  checks.sheets = sheets;
  checks.calendar = calendarStatus;
  return adminJson({ ok: sheets === 'ok' && calendarStatus === 'ok', checks });
}
