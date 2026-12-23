import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const guestSite = 'https://preview.hundesalon-nika.com';
// Keep Maps on a hostname allowed by the browser key's referrer restrictions.
export const guestContactPage = /^\/(?:de|en|ru|uk)\/kontakty(?:\.html|\/)?$/;
const hostScripts = new Set(['/assets/js/pwa.js', '/assets/js/contact-map.js', '/assets/js/motion-visibility.js', '/assets/js/site-shell.js']);
const quickOrigin = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/;
const nonce = () => randomBytes(18).toString('base64url');

export function adaptFrameScript(text, origin) {
  if (!quickOrigin.test(origin)) throw new Error('Unverified preview origin');
  return text.replaceAll(new URL(guestSite).hostname, new URL(origin).hostname);
}

export function isHostScript(pathname) {
  return hostScripts.has(pathname);
}

// Runs in the permanent address. Never accept navigation or data from other windows.
function openPreview(origin) {
  const frame = document.querySelector('iframe');
  const target = new URL(location.href);
  target.searchParams.delete('__nika_frame_test');
  target.searchParams.delete('__preview_key');
  const current = new URL(origin);
  current.pathname = target.pathname;
  current.search = target.search;
  current.hash = target.hash;
  window.addEventListener('message', event => {
    if (event.origin !== origin || event.source !== frame.contentWindow || event.data?.type !== 'nika:location') return;
    const { route, title } = event.data;
    if (typeof route !== 'string' || !/^\/(?:(?:de|en|ru|uk)\/|404\b|reviews\b|telegram-menu\b)/.test(route)) return;
    const next = new URL(route, location.origin);
    if (next.origin !== location.origin) return;
    if (location.href !== next.href) window.history.replaceState(null, '', next);
    if (typeof title === 'string') document.title = title.slice(0, 200);
    document.documentElement.lang = /^\/(de|en|ru|uk)\//.exec(next.pathname)?.[1] || 'de';
    frame.title = document.title;
    try { window.sessionStorage.removeItem('nika:frame-retry'); } catch { /* Private browsing. */ }
  });
  frame.src = current.href;
  // A stale tab can outlive a Quick Tunnel. Reload the permanent URL at most once.
  frame.addEventListener('load', () => {
    frame.contentWindow?.postMessage('nika:ping', origin);
  });
  let ready = false;
  window.addEventListener('message', e => {
    if (e.origin === origin && e.source === frame.contentWindow && e.data?.type === 'nika:location') ready = true;
  });
  window.setTimeout(() => {
    if (ready) return;
    try {
      if (window.sessionStorage.getItem('nika:frame-retry')) return;
      window.sessionStorage.setItem('nika:frame-retry', '1');
    } catch { return; }
    location.reload();
  }, 30000);
}

function reportLocation(parentOrigin, contactPage) {
  if (window.parent === window) return;
  const report = () => window.parent.postMessage({
    type: 'nika:location', route: location.pathname + location.search + location.hash, title: document.title,
  }, parentOrigin);
  window.addEventListener('message', event => {
    if (event.source === window.parent && event.origin === parentOrigin && event.data === 'nika:ping') report();
  });
  for (const event of ['pageshow', 'hashchange', 'popstate']) window.addEventListener(event, report);
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download')) return;
    const url = new URL(link.href, location.href);
    if (url.origin === location.origin && contactPage.test(url.pathname)) {
      link.href = parentOrigin + url.pathname + url.search + url.hash;
      if (!link.target || link.target === '_self') link.target = '_top';
      return;
    }
    if (url.origin !== location.origin && !link.target && /^https?:$/.test(url.protocol)) link.target = '_top';
    if (url.origin === location.origin && (link.target === '_blank' || event.metaKey || event.ctrlKey)) {
      link.href = parentOrigin + url.pathname + url.search + url.hash;
    }
  }, true);
  report();
}

export const frameBridge = '(' + reportLocation.toString() + ')(' + JSON.stringify(guestSite) + ', ' + guestContactPage + ');';

export function shellResponse(origin) {
  if (!quickOrigin.test(origin)) throw new Error('Unverified preview origin');
  const id = nonce();
  const body = Buffer.from(
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<title>HUNDESALON NIKA</title><style nonce="' + id + '">html,body{margin:0;background:#071713;color-scheme:light dark}' +
    'iframe{position:fixed;inset:0;display:block;width:100%;height:100%;border:0}</style></head>' +
    '<body><iframe title="HUNDESALON NIKA" allow="geolocation; microphone; fullscreen"></iframe>' +
    '<script nonce="' + id + '">(' + openPreview.toString() + ')(' + JSON.stringify(origin) + ');</script></body></html>'
  );
  return { body, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length,
    'X-Nika-Preview-Shell': 'v1', 'Cache-Control': 'private, no-store, no-transform',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; frame-src " +
      origin + "; script-src 'nonce-" + id + "'; style-src 'nonce-" + id + "'",
  } };
}

// The local opt-in exists only on the workstation with the matching hostname rule.
// This process owns the secondary connector. Loss of readiness restores ordinary HTML.
export async function startGuestFrame(output, createChild) {
  const file = path.join(output, 'guest-shell-mode.txt');
  const mode = async () => (await readFile(file, 'utf8').catch(() => '')).trim();
  if (!['trial', 'live'].includes(await mode())) return null;
  let tunnel, timer, stopped = false, candidate = '', active = '', failures = 0;
  let lastState = '';
  function note(state) {
    if (lastState === state) return;
    lastState = state;
    const data = { state, at: new Date().toISOString(), failures, connected: !!active };
    void writeFile(path.join(output, 'guest-frame-status.json'), JSON.stringify(data)).catch(() => {});
  }
  const gateway = await createChild(() => candidate).catch(() => null);
  if (!gateway) { note('gateway-unavailable'); return null; }
  const later = delay => { if (!stopped) timer = setTimeout(() => void tick(), delay); };
  function launch() {
    const proc = spawn(path.join(output, 'cloudflared.exe'),
      ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', gateway.baseUrl],
      { cwd: output, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    tunnel = proc;
    note('starting');
    let tail = '';
    const capture = data => {
      if (candidate || proc !== tunnel) return;
      tail = (tail + data.toString()).slice(-2048);
      const found = tail.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0];
      if (found && quickOrigin.test(found)) { candidate = found; note('allocated'); }
    };
    proc.stdout.on('data', capture);
    proc.stderr.on('data', capture);
    const clear = () => {
      if (proc !== tunnel) return;
      tunnel = null;
      active = candidate = '';
    };
    proc.once('error', clear);
    proc.once('close', clear);
  }
  async function tick() {
    if (stopped) return;
    const proc = tunnel;
    if (!proc) { failures = 0; launch(); later(10000); return; }
    try {
      if (!candidate) throw new Error('Pending');
      const response = await fetch(candidate + '/__preview_health', {
        redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('HTTP ' + response.status);
      }
      const state = await response.json();
      if (stopped || proc !== tunnel || !state.backendReady || !state.publicReadOnly ||
          state.project !== 'HUNDESALON_NIKA' || state.role !== 'remote-preview' || state.pid !== process.pid) throw new Error('Not ready');
      failures = 0;
      active = candidate;
      note('ready');
    } catch (error) {
      if (stopped) return;
      failures++;
      if (failures >= 2) active = '';
      const code = error.cause?.code || error.name;
      const status = /^(Pending|Not ready|HTTP \d{3})$/.test(error.message) ? error.message : code;
      note(status || 'unknown');
      // Allow the assigned hostname to become resolvable before requesting another one.
      if (failures >= (candidate ? 30 : 10) && proc === tunnel) proc.kill();
    }
    later(active ? 15000 : 4000);
  }
  launch();
  later(3500);
  return {
    async forPage(url) {
      if (stopped || !active) return '';
      const state = await mode();
      return state === 'live' || (state === 'trial' && url.searchParams.get('__nika_frame_test') === '1') ? active : '';
    },
    async close() {
      stopped = true;
      active = '';
      note('stopped');
      clearTimeout(timer);
      tunnel?.kill();
      await gateway.close();
    },
  };
}
