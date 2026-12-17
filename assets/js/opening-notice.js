// The standalone page also exposes its home link when scripting is disabled.
const openingDialog = document.querySelector('.opening-page dialog');
if (openingDialog && typeof openingDialog.showModal === 'function') {
  openingDialog.close();
  openingDialog.showModal();
  openingDialog.addEventListener('cancel', event => {
    event.preventDefault();
    location.assign(openingDialog.querySelector('[data-nav-pill]').href);
  });
}

const home = openingDialog?.querySelector('[data-nav-pill]');
const assetQuery = new URL(import.meta.url).search;
if (openingDialog) {
  void import(`./menu-contour.js${assetQuery}`).then(({ initMenuContours }) => initMenuContours()).catch(() => {
    // Keep the standalone notice and navigation usable without the decoration.
  });
}
if (home) {
  import(`./nav-plasma.js${assetQuery}`).then(({ createNavPlasma, bindOpeningTouch }) => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let plasma;
    const unmount = () => plasma?.unmountActivePlasma(home);
    const activate = pointerEvent => {
      if (motion.matches) return;
      plasma ||= createNavPlasma();
      plasma.mountActivePlasma(home, { pointerEvent });
    };

    bindOpeningTouch(home, (_link, options) => activate(options.pointerEvent), unmount);
    motion.addEventListener('change', event => {
      if (!event.matches) return;
      unmount();
      home.querySelectorAll('.nav-plasma').forEach(effect => effect.remove());
    });
    home.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' || event.pointerType === 'pen') activate(event);
    });
    home.addEventListener('pointerleave', unmount);
    home.addEventListener('focus', () => {
      if (home.matches(':focus-visible')) activate();
    });
    home.addEventListener('blur', unmount);
    home.addEventListener('click', () => {
      if (!motion.matches) plasma?.playNavPillClickFlash(home);
    });
  }).catch(() => {
    // The link stays available if its optional effect cannot load.
  });
}
