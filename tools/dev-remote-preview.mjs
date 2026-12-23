import { spawn, execFileSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { isPublicPath, startStaticTestServer } from './lib/static-test-server.mjs';
import { PREVIEW_BUILD_REFRESH_PATH, PREVIEW_BUILD_REFRESH_SCRIPT, PREVIEW_BUILD_VERSION, PREVIEW_BUILD_VERSION_PATH } from './lib/preview-build-refresh.js';
import { adaptFrameScript, frameBridge, guestContactPage, guestSite, isHostScript, shellResponse, startGuestFrame } from './lib/guest-frame-preview.mjs';
import { PREVIEW_VISITOR_ACTIONS_PATH, PREVIEW_VISITOR_ACTIONS_SCRIPT, FRAMED_VISITOR_ACTIONS_SCRIPT } from './lib/preview-visitor-actions.mjs';
import { PREVIEW_MOTION_SCRIPT, sanitizeMotionDiagnostic, createMotionDiagnosticRecorder } from './lib/preview-motion-diagnostics.mjs';
import { validSiteMediaId } from '../functions/_lib/admin-media.js';
import { validLocale } from '../functions/_lib/page-copy.js';
import { readTextBody } from '../functions/_lib/http-security.js';

const project = 'HUNDESALON_NIKA';
const publicSiteOrigin = 'https://hundesalon-nika.com';
const localPagesOrigin = 'http://127.0.0.1:8796';
const buildRefreshTag = `<script defer src="${PREVIEW_BUILD_REFRESH_PATH}"></script>`;
const visitorReadParams = new Map([
  ['/api/maps-config', []], ['/payment', []], ['/booking-availability', ['date']], ['/blog', ['lang', 'slug']],
]);
const contactMapFramePaths = new Set(['/assets/frames/contact-map.html', '/assets/frames/contact-map']);
const weatherBridgePaths = new Set(['/api/weather', '/reverse-geocode']);
const satelliteCloudsPath = '/api/satellite-clouds';
const siteMediaPath = '/api/site-media';
const siteComparisonsPath = '/api/site-comparisons';
export const isPreviewPublicUrl = (value, namedOrigin = null) => namedOrigin
  ? namedOrigin === 'https://preview.hundesalon-nika.com' && value === namedOrigin
  : /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(value);
const sameKey = (candidate, key) => {
  const left = Buffer.from(candidate || '');
  const right = Buffer.from(key);
  return left.length === right.length && timingSafeEqual(left, right);
};

const resolveWebsiteOrigin = value => {
  const url = new URL(value);
  if (
    url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.username || url.password || url.pathname !== '/' || url.search || url.hash
  ) throw new Error('Preview upstream must be a loopback HTTP origin.');
  return url.origin;
};

export async function createRemoteGateway({
  root,
  key,
  port = 0,
  emailProtected = false,
  publicReadOnly = false,
  liveVisitorActions = false,
  guestShell,
  frameOrigin,
  weatherModuleDirectory,
  websiteOrigin,
  mediaRoot,
  onMotionDiagnostic,
  backendProbeTimeoutMs = 2000,
  getState = () => ({}),
  onStop = () => {},
}) {
  const liveGuest = publicReadOnly && liveVisitorActions;
  const livePagesBuild = liveGuest && Boolean(websiteOrigin);
  const diagnosticsEnabled = typeof onMotionDiagnostic === 'function';
  const website = websiteOrigin
    ? { baseUrl: resolveWebsiteOrigin(websiteOrigin), close: async () => {} }
    : await startStaticTestServer(root, { weatherModuleDirectory });
  let media;
  try {
    if (mediaRoot) media = await startStaticTestServer(mediaRoot);
  } catch (error) {
    await website.close();
    throw error;
  }
  const probePage = async () => {
    try {
      const response = await fetch(`${website.baseUrl}/ru/`, {
        method: 'HEAD', redirect: 'error', credentials: 'omit', cache: 'no-store',
        signal: AbortSignal.timeout(backendProbeTimeoutMs),
      });
      await response.body?.cancel();
      return response.ok && /^text\/html(?:;|$)/i.test(response.headers.get('content-type') || '');
    } catch {
      return false;
    }
  };
  const probeBuildVersion = async () => {
    let response;
    try {
      response = await fetch(`${website.baseUrl}${PREVIEW_BUILD_VERSION_PATH}`, {
        redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(backendProbeTimeoutMs),
      });
      if (!response.ok || !/^text\/plain(?:;|$)/i.test(response.headers.get('content-type') || '')) return undefined;
      const version = (await readTextBody(response, 128)).trim();
      return PREVIEW_BUILD_VERSION.test(version) ? version : undefined;
    } catch {
      return undefined;
    } finally {
      if (!response?.bodyUsed) await response?.body?.cancel().catch(() => {});
    }
  };
  let backendProbe;
  const probeBackend = () => {
    // Share concurrent health checks without retaining stale readiness or version.
    backendProbe ??= Promise.all([probePage(), livePagesBuild ? probeBuildVersion() : undefined])
      .finally(() => { backendProbe = undefined; });
    return backendProbe;
  };
  const handleRequest = async (request, response) => {
    response.setHeader('Content-Type', 'text/plain; charset=utf-8');
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    response.setHeader('X-Frame-Options', 'DENY');
    let url;
    try {
      url = new URL(request.url, 'http://127.0.0.1');
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (url.pathname === '/__preview_health' && (request.method === 'GET' || livePagesBuild && request.method === 'HEAD')) {
      const [backendReady, version] = await probeBackend();
      const activeBuild = livePagesBuild ? { publicReadOnly: true, version: backendReady ? version : undefined } : {};
      const body = JSON.stringify({ project, role: 'remote-preview', pid: process.pid, ...getState(), backendReady, ...activeBuild });
      response.writeHead(backendReady ? 200 : 503, { 'Content-Type': 'application/json' });
      response.end(request.method === 'HEAD' ? undefined : body);
      return;
    }
    if (
      request.method === 'POST' &&
      url.pathname === '/__preview_stop' &&
      request.headers.host === '127.0.0.1:5514' &&
      sameKey(request.headers['x-preview-admin'], key)
    ) {
      response.writeHead(200).end('Stopped');
      setTimeout(onStop, 100);
      return;
    }
    if (request.method === 'GET' && url.pathname === '/robots.txt') {
      response.writeHead(200, { 'Content-Type': 'text/plain' }).end('User-agent: *\nDisallow: /\n');
      return;
    }
    if (
      ['GET', 'HEAD'].includes(request.method) &&
      ['/__preview_login', '/__preview_login.html'].includes(url.pathname) &&
      sameKey(url.searchParams.get('key'), key)
    ) {
      const destination = url.searchParams.get('next') === '/ru/' ? '/ru/' : '/ru/prays-list.html';
      const html = `<!doctype html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="0;url=${destination}"><title>Предпросмотр сайта</title></head><body><p>Открываем сайт…</p><a href="${destination}">Открыть сайт</a></body></html>`;
      response
        .writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': 'inline',
          'Content-Length': Buffer.byteLength(html),
          'Set-Cookie': `__Host-nika-preview=${key}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400`,
        })
        .end(request.method === 'HEAD' ? undefined : html);
      return;
    }
    const cookie = (request.headers.cookie || '')
      .split(';')
      .map(value => value.trim())
      .find(value => value.startsWith('__Host-nika-preview='))
      ?.slice('__Host-nika-preview='.length);
    const directHomeAccess = ['GET', 'HEAD'].includes(request.method) && url.pathname === '/ru/' &&
      sameKey(url.searchParams.get('__preview_key'), key);
    if (directHomeAccess) {
      response.setHeader('Set-Cookie', `__Host-nika-preview=${key}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400`);
    }
    if (!emailProtected && !publicReadOnly && !directHomeAccess && !sameKey(cookie, key)) {
      response
        .writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
        .end('Откройте личную ссылку предварительного просмотра.');
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      response
        .writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify({ success: false, message: 'Предварительный просмотр: отправка заявок отключена.' }));
      return;
    }
    const framed = livePagesBuild && frameOrigin?.();
    if (liveGuest && url.pathname === PREVIEW_VISITOR_ACTIONS_PATH) {
      const actions = framed ? frameBridge + FRAMED_VISITOR_ACTIONS_SCRIPT : PREVIEW_VISITOR_ACTIONS_SCRIPT;
      response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Content-Length': Buffer.byteLength(actions) });
      response.end(request.method === 'HEAD' ? undefined : actions);
      return;
    }
    // A temporary tunnel lacks the permanent preview's Maps referrer permission.
    if (livePagesBuild && frameOrigin && url.pathname === '/api/maps-config') {
      const body = JSON.stringify({ enabled: false });
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
      response.end(request.method === 'HEAD' ? undefined : body);
      return;
    }
    if (livePagesBuild && url.pathname === PREVIEW_BUILD_REFRESH_PATH) {
      const refresh = framed ? adaptFrameScript(PREVIEW_BUILD_REFRESH_SCRIPT, framed) : PREVIEW_BUILD_REFRESH_SCRIPT;
      response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Content-Length': Buffer.byteLength(refresh) });
      response.end(request.method === 'HEAD' ? undefined : refresh);
      return;
    }
    if (diagnosticsEnabled && url.pathname === '/__preview_motion') {
      if (request.method !== 'GET') {
        response.writeHead(405, { Allow: 'GET' }).end();
        return;
      }
      const report = sanitizeMotionDiagnostic(url.searchParams.get('data'));
      if (!report) {
        response.writeHead(400).end('Invalid motion diagnostic');
        return;
      }
      try {
        await onMotionDiagnostic(report);
        response.writeHead(204).end();
      } catch {
        response.writeHead(500).end('Diagnostic unavailable');
      }
      return;
    }
    if (['/sw.js', '/sp-push-worker-fb.js'].includes(url.pathname)) {
      response.writeHead(403).end();
      return;
    }
    let relative;
    try {
      const pathname = decodeURIComponent(url.pathname);
      const requested = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
      const resolvedRoot = path.resolve(root);
      relative = path.relative(resolvedRoot, path.resolve(resolvedRoot, `.${requested}`));
    } catch {
      response.writeHead(400).end('Bad request');
      return;
    }
    // The local Pages build owns the new forecast contract. Static and legacy
    // preview reads keep their existing public bridge.
    const localHourlyForecast = liveGuest && Boolean(websiteOrigin) && url.pathname === '/api/weather' &&
      url.searchParams.get('forecast_contract') === 'four-day-v3';
    const bridgeWeather = !localHourlyForecast && weatherBridgePaths.has(url.pathname) && (!websiteOrigin || publicReadOnly);
    const visitorParams = liveGuest && visitorReadParams.get(url.pathname);
    const bridgeVisitorRead = visitorParams && (url.pathname !== '/blog' || !websiteOrigin);
    const isPagesApi = visitorParams || bridgeWeather || (websiteOrigin && (publicReadOnly
      ? weatherBridgePaths.has(url.pathname) || ['/api/maps-config', satelliteCloudsPath, siteMediaPath, siteComparisonsPath].includes(url.pathname)
      : relative.startsWith(`api${path.sep}`) || relative === 'reverse-geocode'));
    const isStandalonePage = websiteOrigin &&
      (url.pathname === '/404' || /^\/(?:reviews|telegram-menu)\/?$/.test(url.pathname));
    const isRefreshAssetAlias = relative === PREVIEW_BUILD_REFRESH_PATH.slice(1);
    if (isRefreshAssetAlias || relative.startsWith('..') || path.isAbsolute(relative) ||
        (!isPublicPath(relative) && !isPagesApi && !isStandalonePage)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    if (response.destroyed) return;
    const transfer = new AbortController();
    const disconnect = () => {
      if (!response.writableFinished) transfer.abort();
    };
    response.once('close', disconnect);
    let deadline;
    try {
      const requestHeaders = { 'Accept-Encoding': 'identity' };
      for (const name of ['range', 'if-range']) {
        if (typeof request.headers[name] === 'string') requestHeaders[name] = request.headers[name];
      }
      const upstreamUrl = new URL(url);
      upstreamUrl.searchParams.delete('__preview_key');
      if (url.pathname === satelliteCloudsPath) upstreamUrl.search = '';
      if (publicReadOnly && url.pathname === siteMediaPath) {
        const id = url.searchParams.get('id');
        if (!validSiteMediaId(id)) {
          response.writeHead(404).end();
          return;
        }
        upstreamUrl.search = new URLSearchParams({ id }).toString();
      }
      if (publicReadOnly && url.pathname === siteComparisonsPath) {
        const id = url.searchParams.get('id');
        const side = url.searchParams.get('side');
        const locale = url.searchParams.get('locale');
        if (id === null && validLocale(locale)) upstreamUrl.search = new URLSearchParams({ locale }).toString();
        else if (validSiteMediaId(id) && ['before', 'after'].includes(side)) {
          upstreamUrl.search = new URLSearchParams({ id, side }).toString();
        } else {
          response.writeHead(404).end();
          return;
        }
      }
      const useMediaOrigin = media && ['.mp4', '.webm'].includes(path.extname(relative).toLowerCase());
      if (visitorParams) {
        upstreamUrl.search = '';
        for (const name of visitorParams) {
          const value = url.searchParams.get(name);
          if (value) upstreamUrl.searchParams.set(name, value);
        }
      }
      const upstreamOrigin = bridgeWeather || bridgeVisitorRead ? publicSiteOrigin : useMediaOrigin ? media.baseUrl : website.baseUrl;
      const mediaResponse = [siteMediaPath, siteComparisonsPath].includes(url.pathname) && upstreamUrl.searchParams.has('id');
      // One controller for the entire transfer. A phone may close its connection
      // before fetch returns headers, or while the body is under backpressure.
      deadline = setTimeout(() => transfer.abort(), isPagesApi ? 30000 : 120000);
      const adaptHost = framed && isHostScript(url.pathname);
      const upstream = await fetch(`${upstreamOrigin}${upstreamUrl.pathname}${upstreamUrl.search}`, {
        method: adaptHost ? 'GET' : request.method,
        headers: requestHeaders,
        redirect: 'manual',
        signal: transfer.signal,
      });
      // Media only has a header deadline. Keep API and static deadlines until EOF.
      if (mediaResponse) clearTimeout(deadline);
      if (response.destroyed) {
        await upstream.body?.cancel();
        return;
      }
      const responseHeaders = {
        'Content-Type': upstream.headers.get('content-type') ||
          (upstream.status >= 400 ? 'text/plain; charset=utf-8' : 'application/octet-stream'),
      };
      const htmlPage = upstream.status === 200 && /^text\/html(?:;|$)/i.test(responseHeaders['Content-Type']);
      // Preserve the rendered HTML of the read-only named preview across intermediaries.
      if (livePagesBuild && htmlPage && !isPagesApi) {
        responseHeaders['Cache-Control'] = 'private, no-store, no-transform';
      }
      const mapFrame = contactMapFramePaths.has(url.pathname);
      if (mapFrame && htmlPage) {
        // Keep the upstream per-response nonce and Maps policy on the isolated frame.
        const directives = (upstream.headers.get('content-security-policy') || '').split(';')
          .map(value => value.trim()).filter(value => value && !/^frame-ancestors\b/i.test(value));
        directives.push("frame-ancestors 'self'" + (framed ? ' ' + guestSite : ''));
        responseHeaders['Content-Security-Policy'] = directives.join('; ');
        responseHeaders['X-Frame-Options'] = 'SAMEORIGIN';
        responseHeaders['Referrer-Policy'] = 'strict-origin-when-cross-origin';
      }
      for (const name of ['content-range', 'accept-ranges', 'content-length', 'last-modified']) {
        const value = upstream.headers.get(name);
        if (value !== null) responseHeaders[name] = value;
      }
      const disposition = mediaResponse && upstream.headers.get('content-disposition');
      if (disposition) responseHeaders['Content-Disposition'] = disposition;
      const location = upstream.headers.get('location');
      if (location && upstream.status >= 300 && upstream.status < 400) {
        const destination = new URL(location, upstreamOrigin);
        if (destination.origin !== upstreamOrigin) throw new Error('Preview upstream redirects must stay on the same origin.');
        responseHeaders.Location = `${destination.pathname}${destination.search}${destination.hash}`;
      }
      if (adaptHost && upstream.status === 200 && /javascript/i.test(responseHeaders['Content-Type'])) {
        const body = Buffer.from(adaptFrameScript(await upstream.text(), framed));
        responseHeaders['content-length'] = String(body.length);
        delete responseHeaders['last-modified'];
        response.writeHead(200, responseHeaders).end(request.method === 'HEAD' ? undefined : body);
        return;
      }
      if (htmlPage && livePagesBuild && !isPagesApi && !mapFrame && guestShell && !guestContactPage.test(url.pathname)) {
        const origin = await guestShell(url);
        if (origin) {
          await upstream.body?.cancel();
          const shell = shellResponse(origin);
          response.writeHead(200, shell.headers).end(request.method === 'HEAD' ? undefined : shell.body);
          return;
        }
      }
      if (framed && htmlPage) {
        response.removeHeader('X-Frame-Options');
        delete responseHeaders['X-Frame-Options'];
        if (!mapFrame) responseHeaders['Content-Security-Policy'] = 'frame-ancestors ' + guestSite;
        responseHeaders['Cross-Origin-Resource-Policy'] = 'cross-origin';
      }
      const visitorPage = liveGuest && /^\/(?:de|en|ru|uk)(?:\/|$)/.test(url.pathname);
      const addActions = visitorPage || (framed && !mapFrame && !isPagesApi);
      if ((addActions || directHomeAccess || diagnosticsEnabled) && htmlPage) {
        if (request.method === 'HEAD') {
          delete responseHeaders['content-length'];
        } else {
          const original = Buffer.from(await upstream.arrayBuffer());
          const html = original.toString('utf8');
          const cleanup = directHomeAccess ? `<script>try{const u=new URL(location.href);u.searchParams.delete('__preview_key');history.replaceState(history.state,'',u.pathname+u.search+u.hash)}catch{}</script>` : '';
          const diagnostics = diagnosticsEnabled ? `<script>${PREVIEW_MOTION_SCRIPT}</script>` : '';
          const actions = addActions ? `<script defer src="${PREVIEW_VISITOR_ACTIONS_PATH}"></script>` : '';
          const refresh = visitorPage && livePagesBuild && !html.includes(buildRefreshTag) ? buildRefreshTag : '';
          const cleaned = html.replace(/<head\b[^>]*>/i, head => `${head}${cleanup}${diagnostics}${actions}${refresh}`);
          const body = cleaned === html ? original : Buffer.from(cleaned);
          responseHeaders['content-length'] = String(body.length);
          response.writeHead(upstream.status, responseHeaders).end(body);
          return;
        }
      }
      response.writeHead(upstream.status, responseHeaders);
      if (request.method === 'HEAD' || !upstream.body) response.end();
      else await pipeline(upstream.body, response, { signal: transfer.signal });
    } catch {
      if (response.destroyed || response.writableEnded) return;
      if (response.headersSent) response.destroy();
      else response.writeHead(502).end();
    } finally {
      clearTimeout(deadline);
      response.off('close', disconnect);
    }
  };
  const server = createServer((request, response) => {
    request.once('error', () => response.destroy());
    response.once('error', () => response.destroy());
    void handleRequest(request, response).catch(error => {
      console.error('Preview request failed:', error?.code || error?.name || 'REQUEST_ERROR');
      if (!response.destroyed && !response.writableEnded) {
        if (!response.headersSent) response.writeHead(502);
        response.end();
      }
    });
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    await media?.close();
    await website.close();
    throw error;
  }
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: async () => {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await media?.close();
      await website.close();
    },
  };
}

async function run() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const output = path.join(root, 'output/local-preview');
  const config = JSON.parse(await readFile(path.join(output, 'remote-config.json'), 'utf8'));
  if (config.namedPublicUrl && !isPreviewPublicUrl(config.namedPublicUrl, config.namedPublicUrl)) throw new Error('Invalid named preview origin.');
  const supervised = process.env.PREVIEW_REMOTE_SUPERVISED === '1';
  const websiteOrigin = process.env.PREVIEW_SITE_ORIGIN && resolveWebsiteOrigin(process.env.PREVIEW_SITE_ORIGIN);
  const onMotionDiagnostic = process.env.PREVIEW_MOTION_DIAGNOSTICS === '1'
    ? createMotionDiagnosticRecorder(path.join(output, 'mobile-motion-diagnostics.json')) : undefined;
  const weatherModuleDirectory = path.join(root, 'output', 'weather-local');
  if (!websiteOrigin) {
    execFileSync(process.execPath, [
      path.join(root, '3d-weather-codrops-main', 'scripts', 'build.mjs'), '--out-dir', weatherModuleDirectory,
    ], { cwd: root, stdio: 'inherit' });
  }
  let child;
  let gateway;
  let frame;
  let stopped = false;
  let publicUrl = null;
  const save = () =>
    writeFile(
      path.join(output, 'remote-state.json'),
      JSON.stringify(
        { pid: process.pid, childPid: child?.pid, publicUrl, updatedAt: new Date().toISOString() },
        null,
        2
      )
    );
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    child?.kill();
    await frame?.close();
    await gateway.close();
    process.exit(23);
  };
  try {
    gateway = await createRemoteGateway({
      root,
      weatherModuleDirectory,
      websiteOrigin,
      mediaRoot: websiteOrigin === localPagesOrigin ? path.join(output, 'site') : websiteOrigin ? path.join(root, 'dist') : undefined,
      onMotionDiagnostic,
      key: config.key,
      port: 5514,
      guestShell: url => frame?.forPage(url),
      emailProtected: Boolean(config.allowedEmail),
      publicReadOnly: Boolean(config.publicReadOnly),
      liveVisitorActions: config.namedPublicUrl === 'https://preview.hundesalon-nika.com',
      getState: () => ({
        publicUrl,
        supervised,
        emailProtected: Boolean(config.allowedEmail),
        publicReadOnly: Boolean(config.publicReadOnly),
      }),
      onStop: stop,
    });
  } catch (error) {
    if (error.code === 'EADDRINUSE') {
      // Fixed loopback-only health check; this HTTP request never leaves the machine.
      // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
      const response = await fetch('http://127.0.0.1:5514/__preview_health', {
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
      }).catch(() => null);
      const existing = response?.ok ? await response.json().catch(() => null) : null;
      if (existing?.project === project && existing.role === 'remote-preview') process.exit(23);
    }
    throw error;
  }
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
      void stop();
    });
  if (supervised) {
    if (typeof process.send !== 'function') throw new Error('Supervised preview requires an IPC parent.');
    process.on('message', message => {
      if (message?.type === 'public-url' && (message.publicUrl === null || isPreviewPublicUrl(message.publicUrl, config.namedPublicUrl))) {
        publicUrl = message.publicUrl;
      }
    });
    process.once('disconnect', () => { void stop(); });
    if (websiteOrigin === localPagesOrigin && config.publicReadOnly && config.namedPublicUrl === guestSite) {
      frame = await startGuestFrame(output, frameOrigin => createRemoteGateway({
        root, websiteOrigin, mediaRoot: path.join(output, 'site'), frameOrigin,
        publicReadOnly: true, liveVisitorActions: true, key: randomBytes(32).toString('base64url'),
      }));
    }
    process.send({ type: 'ready' }, error => { if (error) void stop(); });
    return;
  }
  while (!stopped) {
    publicUrl = null;
    child = spawn(
      path.join(output, 'cloudflared.exe'),
      [
        'tunnel',
        '--no-autoupdate',
        '--protocol',
        'http2',
        '--url',
        gateway.baseUrl,
        ...(config.allowedEmail ? ['--allowed-mail', config.allowedEmail] : []),
      ],
      { cwd: output, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    await save();
    const capture = data => {
      const text = data.toString();
      const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (match) {
        publicUrl = match[0];
        void save().catch(() => {});
      }
      void appendFile(path.join(output, 'tunnel.log'), text).catch(() => {});
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    await new Promise(resolve => {
      child.once('exit', resolve);
      child.once('error', resolve);
    });
    if (!stopped) await new Promise(resolve => setTimeout(resolve, 3000));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run();
