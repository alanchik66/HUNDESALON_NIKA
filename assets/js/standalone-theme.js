// The error page has no site shell. Read the same preference before first paint.
(() => {
  let light = false;
  try {
    light = localStorage.getItem('theme') === 'light';
  } catch {
    light = window.matchMedia('(prefers-color-scheme: light)').matches;
  }
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#c6d6c5' : '#051710');
})();
