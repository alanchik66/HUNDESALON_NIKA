/* Shared by the site navigation and its standalone opening notice. */
export function createNavPlasma() {
  /* ========== SVG TURBULENCE FILTER FOR PLASMA ========== */
  if (!document.getElementById('plasma-filters')) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('id', 'plasma-filters');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    svg.innerHTML =
      '<defs>' +
      '<filter id="plasma-warp" x="-20%" y="-20%" width="140%" height="140%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.015 0.02" numOctaves="3" seed="2" result="noise">' +
      '<animate attributeName="seed" values="1;2;3;4;5;6;7;8;9;10;11;12;1" dur="18s" calcMode="linear" repeatCount="indefinite"/>' +
      '<animate attributeName="baseFrequency" values="0.015 0.02;0.018 0.024;0.013 0.018;0.016 0.022;0.015 0.02" dur="14s" calcMode="spline" keySplines="0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1" repeatCount="indefinite"/>' +
      '</feTurbulence>' +
      '<feDisplacementMap in="SourceGraphic" in2="noise" scale="28" xChannelSelector="R" yChannelSelector="G">' +
      '<animate attributeName="scale" values="28;34;24;32;28" dur="12s" calcMode="spline" keySplines="0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1" repeatCount="indefinite"/>' +
      '</feDisplacementMap>' +
      '</filter>' +
      '</defs>';
    document.body.appendChild(svg);
  }

  /* ========== ANIMATED TOUCH POINTS FOR PLASMA ========== */
  /* Проекция точки курсора на ближайший край пилюли (непрерывно, без дискретных точек) */
  function projectToEdge(mx, my) {
    /* Центр пилюли */
    const cx = 50,
      cy = 50;
    const dx = mx - cx,
      dy = my - cy;
    if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) return [50, 0];
    /* Горизонтальный эллипс: полуось X ~48, полуось Y ~46 (скруглённая пилюля) */
    const ax = 48,
      ay = 46;
    const angle = Math.atan2(dy / ay, dx / ax);
    return [cx + ax * Math.cos(angle), cy + ay * Math.sin(angle)];
  }

  /* Позиции для автономных блуждающих точек */
  const edgePositions = [
    [20, 2],
    [35, 0],
    [50, 1],
    [65, 0],
    [80, 2],
    [95, 12],
    [98, 30],
    [99, 50],
    [98, 70],
    [95, 88],
    [80, 98],
    [65, 100],
    [50, 99],
    [35, 100],
    [20, 98],
    [5, 88],
    [2, 70],
    [1, 50],
    [2, 30],
    [5, 12],
  ];

  function animateTouchPoint(el) {
    /* Состояние одной точки */
    el._cx = 50;
    el._cy = 50; /* текущая позиция */
    el._tx = 50;
    el._ty = 50; /* целевая */
    el._sz = 16;
    el._tsz = 16; /* размер */
    el._op = 0;
    el._top = 0.25; /* непрозрачность */
    el._spd = 0.02 + Math.random() * 0.03; /* скорость lerp */
    el._timer = 0;
    el._nextMove = 0;
  }

  function positionTouchPoint(el, x = el._cx, y = el._cy, size = el._sz) {
    const plasma = el._plasma;
    const width = plasma?._touchWidth || 0;
    const height = plasma?._touchHeight || 0;
    if (width <= 0 || height <= 0) return;

    const transform = `translate3d(${((x / 100) * width).toFixed(1)}px, ${((y / 100) * height).toFixed(1)}px, 0) translate(-50%, -50%) scale(${(size / 16).toFixed(3)})`;
    if (el._touchTransform === transform) return;
    el._touchTransform = transform;
    el.style.transform = transform;
  }

  /* ЕДИНЫЙ rAF цикл для ВСЕХ точек — максимально плавно */
  const allTouchPoints = [];
  let touchRaf = 0;
  const now = () => performance.now();


  // The full mobile weather curtain covers the navigation. Pausing CSS alone
  // leaves both SMIL turbulence and the JS touch highlights running underneath.
  const compact = window.matchMedia('(max-width: 900px)');
  const filters = document.getElementById('plasma-filters');
  let suspended = false;
  function syncPlasmaVisibility() {
    const covered = compact.matches && document.body.classList.contains('header-weather-expanded');
    const pause = document.hidden || covered;
    if (pause === suspended) return;
    suspended = pause;
    if (pause) {
      if (touchRaf) cancelAnimationFrame(touchRaf);
      touchRaf = 0;
      filters?.pauseAnimations?.();
    } else {
      filters?.unpauseAnimations?.();
      if (allTouchPoints.length) startTouchLoop();
    }
  }
  document.addEventListener('visibilitychange', syncPlasmaVisibility);
  window.addEventListener('site-shell:weather-toggle', syncPlasmaVisibility);
  window.addEventListener('site-shell:weather-ready', syncPlasmaVisibility);
  compact.addEventListener?.('change', syncPlasmaVisibility);
  syncPlasmaVisibility();

  function tickTouches(ts) {
    if (suspended || document.hidden) {
      touchRaf = 0;
      return;
    }
    let hasActivePoints = false;
    for (let i = 0; i < allTouchPoints.length; i++) {
      const el = allTouchPoints[i];
      if (!el._active) continue;
      hasActivePoints = true;
      // Pointer contacts stay attached to the pointer instead of wandering away.
      if (el._isCursor) continue;

      /* Хаотическая смена цели — непрерывно, без задержек */
      if (ts >= el._nextMove) {
        const pos = edgePositions[Math.floor(Math.random() * edgePositions.length)];
        el._tx = pos[0];
        el._ty = pos[1];
        el._tsz = 10 + Math.random() * 22;
        el._top = 0.12 + Math.random() * 0.38;
        el._spd = 0.015 + Math.random() * 0.04;
        el._nextMove = ts + 1200 + Math.random() * 3500;
      }

      /* Lerp — непрерывная интерполяция */
      const s = el._spd;
      el._cx += (el._tx - el._cx) * s;
      el._cy += (el._ty - el._cy) * s;
      el._sz += (el._tsz - el._sz) * 0.03;

      positionTouchPoint(el);

      /* Opacity: курсорные лапки управляются CSS-классом, остальные — lerp */
      if (!el._isCursor) {
        el._op += (el._top - el._op) * 0.04;
        el.style.opacity = el._op.toFixed(3);
      }
    }

    touchRaf = hasActivePoints ? requestAnimationFrame(tickTouches) : 0;
  }

  function startTouchLoop() {
    if (!touchRaf && !suspended) touchRaf = requestAnimationFrame(tickTouches);
  }

  const removeTouchPoints = root => {
    root?._touchResizeObserver?.disconnect();
    if (root) root._touchResizeObserver = null;
    root?.querySelectorAll('.nav-plasma-touch').forEach(tp => {
      const index = allTouchPoints.indexOf(tp);
      if (index >= 0) allTouchPoints.splice(index, 1);
      tp._active = false;
    });
  };

  const reduceOpeningMotion = link =>
    link.closest('.opening-portrait, .opening-page') && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const mountActivePlasma = (link, options = {}) => {
    const { cta = false } = options;
    if (reduceOpeningMotion(link) || link.querySelector('.nav-plasma--active')) return;

    const activePlasma = document.createElement('span');
    const pointerEvents = new window.AbortController();
    activePlasma._pointerEvents = pointerEvents;
    activePlasma.className = cta ? 'nav-plasma--active nav-plasma--cta' : 'nav-plasma--active';
    activePlasma.setAttribute('aria-hidden', 'true');
    link.appendChild(activePlasma);

    const syncTouchBounds = (width, height) => {
      activePlasma._touchWidth = width;
      activePlasma._touchHeight = height;
      activePlasma.querySelectorAll('.nav-plasma-touch').forEach(touchPoint => positionTouchPoint(touchPoint));
    };
    if ('ResizeObserver' in window) {
      activePlasma._touchResizeObserver = new ResizeObserver(entries => {
        const rect = entries[0]?.contentRect;
        if (rect) syncTouchBounds(rect.width, rect.height);
      });
      activePlasma._touchResizeObserver.observe(activePlasma);
    }
    window.requestAnimationFrame(() => {
      if (!activePlasma.isConnected) return;
      const rect = activePlasma.getBoundingClientRect();
      syncTouchBounds(rect.width, rect.height);
    });

    const wandererCount = cta ? 5 : 3;
    const cursorTipCount = cta ? 4 : 3;
    const cursorTips = [];
    for (let i = 0; i < wandererCount; i += 1) {
      const wanderer = document.createElement('span');
      wanderer.className = 'nav-plasma-touch';
      wanderer._plasma = activePlasma;
      activePlasma.appendChild(wanderer);
      animateTouchPoint(wanderer);
      wanderer._active = true;
      const position = edgePositions[Math.floor(Math.random() * edgePositions.length)];
      wanderer._cx = position[0];
      wanderer._cy = position[1];
      wanderer._tx = position[0];
      wanderer._ty = position[1];
      wanderer._nextMove = now() + i * 600 + Math.random() * 1500;
      allTouchPoints.push(wanderer);
    }

    for (let i = 0; i < cursorTipCount; i += 1) {
      const cursorTip = document.createElement('span');
      cursorTip.className = 'nav-plasma-touch nav-plasma-touch--pointer';
      cursorTip._plasma = activePlasma;
      activePlasma.appendChild(cursorTip);
      animateTouchPoint(cursorTip);
      cursorTip._active = false;
      cursorTip._isCursor = true;
      cursorTip._cx = 50;
      cursorTip._cy = 50;
      allTouchPoints.push(cursorTip);
      cursorTips.push(cursorTip);
    }

    startTouchLoop();

    let activeCursorTips = [];

    const positionCursorTips = (mx, my) => {
      const edgePoint = projectToEdge(mx, my);
      const baseAngle = Math.atan2(edgePoint[1] - 50, edgePoint[0] - 50);
      activeCursorTips.forEach((cursorTip, idx) => {
        const angle = baseAngle + cursorTip._angleOffset;
        const edgeX = 50 + 48 * Math.cos(angle);
        const edgeY = 50 + 46 * Math.sin(angle);
        const t = idx === 0 ? 0 : 0.4 + idx * 0.3;
        const px = mx + (edgeX - mx) * t;
        const py = my + (edgeY - my) * t;
        cursorTip._cx = px;
        cursorTip._cy = py;
        cursorTip._tx = px;
        cursorTip._ty = py;
        const size = (1 - t * 0.4) * cursorTip._tsz;
        cursorTip._sz = size;
        positionTouchPoint(cursorTip, px, py, size);
      });
    };

    const moveRaysToward = (mx, my) => {
      const dx = (mx - 50) * 0.5;
      const dy = (my - 50) * 0.5;
      activePlasma.style.setProperty('--plasma-x', dx.toFixed(1));
      activePlasma.style.setProperty('--plasma-y', dy.toFixed(1));
    };

    const enterPlasma = event => {
      cursorTips.forEach(cursorTip => {
        cursorTip._active = false;
        cursorTip.classList.remove('active');
      });
      const count = cta ? 2 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 3);
      const shuffled = cursorTips.slice().sort(() => Math.random() - 0.5);
      activeCursorTips = shuffled.slice(0, count);
      activeCursorTips.forEach((cursorTip, index) => {
        cursorTip._angleOffset = (index - Math.floor(count / 2)) * (0.18 + Math.random() * 0.12);
        cursorTip._active = true;
        cursorTip.classList.add('active');
        cursorTip._tsz = 18 + Math.random() * 12;
      });
      const rect = link.getBoundingClientRect();
      const mx = ((event.clientX - rect.left) / rect.width) * 100;
      const my = ((event.clientY - rect.top) / rect.height) * 100;
      positionCursorTips(mx, my);
      moveRaysToward(mx, my);
    };
    link.addEventListener('mouseenter', enterPlasma, { signal: pointerEvents.signal });

    const movePlasma = event => {
      const rect = link.getBoundingClientRect();
      const mx = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
      const my = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
      positionCursorTips(mx, my);
      moveRaysToward(mx, my);
    };
    link.addEventListener('mousemove', movePlasma, { signal: pointerEvents.signal });
    if (options.pointerEvent?.pointerType === 'touch') {
      link.addEventListener('pointermove', event => {
        if (event.pointerId === options.pointerEvent.pointerId) movePlasma(event);
      }, { signal: pointerEvents.signal });
    }

    link.addEventListener('mouseleave', () => {
      activeCursorTips.forEach(cursorTip => {
        cursorTip.classList.remove('active');
        setTimeout(() => {
          cursorTip._active = false;
        }, 600);
      });
      activeCursorTips = [];
      activePlasma.style.setProperty('--plasma-x', '0');
      activePlasma.style.setProperty('--plasma-y', '0');
    }, { signal: pointerEvents.signal });
    if (options.pointerEvent) enterPlasma(options.pointerEvent);
  };

  const unmountActivePlasma = link => {
    const activePlasma = link.querySelector('.nav-plasma--active');
    if (!activePlasma) return;
    activePlasma._pointerEvents?.abort();
    removeTouchPoints(activePlasma);
    activePlasma.remove();
  };

  const playNavPillClickFlash = (link, options = {}) => {
    if (reduceOpeningMotion(link)) return;
    const plasma = document.createElement('span');
    plasma.className = options.cta ? 'nav-plasma nav-plasma--cta-flash' : 'nav-plasma';
    link.appendChild(plasma);
    plasma.addEventListener('animationend', function handler(event) {
      if (event.animationName === 'navPlasmaLifecycle') {
        plasma.remove();
        plasma.removeEventListener('animationend', handler);
      }
    });
    setTimeout(() => plasma.remove(), 1400);
  };

  return { mountActivePlasma, unmountActivePlasma, playNavPillClickFlash };
}

export function bindOpeningTouch(link, mount, unmount) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let finishPress;
  link.addEventListener('pointerdown', event => {
    const dialog = link.closest('dialog');
    if (event.pointerType !== 'touch' || !event.isPrimary || motion.matches || !dialog?.open) return;

    finishPress?.();
    const press = new window.AbortController();
    const observer = new MutationObserver(() => {
      if (!link.isConnected || !dialog.open) finish();
    });
    const finish = () => {
      if (press.signal.aborted) return;
      press.abort();
      observer.disconnect();
      unmount(link);
      finishPress = null;
    };
    finishPress = finish;
    unmount(link);
    mount(link, { pointerEvent: event });
    observer.observe(document.body, { childList: true, subtree: true });

    const options = { signal: press.signal };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      link.addEventListener(type, end => {
        if (end.pointerId === event.pointerId) finish();
      }, options);
    }
    dialog.addEventListener('close', finish, options);
    motion.addEventListener('change', finish, options);
    window.addEventListener('pagehide', finish, options);
  }, { passive: true });
}
