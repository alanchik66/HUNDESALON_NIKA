export const PREVIEW_BUILD_REFRESH_PATH = '/__preview_build_refresh.js';
export const PREVIEW_BUILD_VERSION_PATH = '/config/deploy-asset-version.txt';

const buildVersionSource = String.raw`^\d{8}-prod-[a-f0-9]{7,40}-[a-f0-9]{8}$`;
export const PREVIEW_BUILD_VERSION = new RegExp(buildVersionSource);

export const PREVIEW_BUILD_REFRESH_SCRIPT = String.raw`
(() => {
  const { hostname } = window.location;
  const guest = hostname === 'preview.hundesalon-nika.com';
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
  if ((!guest && !local) || window.__nikaPreviewBuildRefresh) return;

  const buildVersion = /${buildVersionSource}/;
  const metaVersion = document.querySelector('meta[name="deploy-asset-version"]')?.content?.trim();
  const shellSrc = document.querySelector('script[src*="/site-shell.js"]')?.src;
  const version = buildVersion.test(metaVersion || '')
    ? metaVersion
    : shellSrc && new URL(shellSrc, window.location.href).searchParams.get('v');
  if (!buildVersion.test(version || '')) return;
  window.__nikaPreviewBuildRefresh = true;

  const endpoint = guest ? '/__preview_health' : '${PREVIEW_BUILD_VERSION_PATH}';
  const editable = 'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]),select,textarea,[contenteditable="true"],[contenteditable="plaintext-only"]';
  const dirtyFields = new Set();
  const attemptKey = 'nika-preview-build-refresh-attempt';
  let busy = false;
  let refreshing = false;

  const markDirty = event => {
    const field = event.target.closest?.(editable);
    if (field && !field.closest('#booking-modal')) dirtyFields.add(field);
  };
  const mustWait = () => {
    for (const field of dirtyFields) if (!field.isConnected) dirtyFields.delete(field);
    return document.hidden || dirtyFields.size > 0 ||
      document.activeElement?.matches(editable) ||
      document.querySelector('#booking-modal.active,[data-booking-draft-resume]:not([hidden])') ||
      Boolean(window.HundesalonBookingDraft?.read?.());
  };
  const requestReload = next => {
    const attempt = version + ':' + next;
    try {
      if (window.sessionStorage.getItem(attemptKey) === attempt) return;
      window.sessionStorage.setItem(attemptKey, attempt);
    } catch {
      // Without a per-tab guard, stale HTML could trigger a reload loop.
      return;
    }
    refreshing = true;
    window.location.reload();
  };

  const check = async () => {
    if (busy || refreshing || mustWait()) return;
    busy = true;
    const controller = new AbortController();
    const deadline = window.setTimeout(() => controller.abort(), 5000);
    try {
      const options = { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal };
      const response = await fetch(endpoint, options);
      if (!response.ok) return;
      let next;
      if (guest) {
        const status = await response.json();
        if (status?.project !== 'HUNDESALON_NIKA' || status.publicReadOnly !== true) return;
        if (status.role === 'hosted-preview' && status.backendReady === true) {
          next = status.version;
        } else if (status.role === 'remote-preview' && status.backendReady !== false) {
          // Read the stamp from the same gateway that served the page.
          const stamp = await fetch('${PREVIEW_BUILD_VERSION_PATH}', options);
          if (!stamp.ok) return;
          next = (await stamp.text()).trim();
        } else return;
      } else {
        next = (await response.text()).trim();
      }
      if (typeof next === 'string' && buildVersion.test(next) && next !== version && !mustWait()) requestReload(next);
    } catch {
      // A preview deploy or local rebuild can temporarily interrupt the endpoint.
    } finally {
      window.clearTimeout(deadline);
      busy = false;
    }
  };

  document.addEventListener('input', markDirty, true);
  document.addEventListener('change', markDirty, true);
  document.addEventListener('reset', event => {
    for (const field of dirtyFields) if (field.form === event.target) dirtyFields.delete(field);
    window.setTimeout(() => void check());
  }, true);
  document.addEventListener('visibilitychange', () => void check());
  window.addEventListener('pageshow', event => { if (event.persisted) void check(); });
  window.setInterval(() => void check(), 15000);
  void check();
})();
`;
