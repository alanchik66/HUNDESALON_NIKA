/*
 * ================================================================
 * BEFORE/AFTER SLIDER COMPONENT
 * ================================================================
 * Interactive before/after image comparison slider with touch support
 * Premium glassmorphism design for HUNDESALON_NIKA
 *
 * Features:
 * - Touch/mouse drag support
 * - Responsive design
 * - Filter functionality
 * - Multi-language support
 * - Smooth animations
 * ================================================================
 */

const escapeHtml = value =>
  String(value ?? '').replace(/[&<>"']/g, char => {
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[char];
  });

class BeforeAfterSlider {
  constructor(container, options = {}) {
    this.container = container;
    this.options = {
      beforeImage: options.beforeImage || '',
      afterImage: options.afterImage || '',
      beforeLabel: options.beforeLabel || 'BEFORE',
      afterLabel: options.afterLabel || 'AFTER',
      beforeAlt: options.beforeAlt || options.beforeLabel || 'Before grooming',
      afterAlt: options.afterAlt || options.afterLabel || 'After grooming',
      sliderLabel: options.sliderLabel || 'Before and after comparison',
      badge: options.badge || '',
      eagerImages: Boolean(options.eagerImages),
      ...options,
    };

    this.isDragging = false;
    this.dragDidOccur = false;
    this.sliderPosition = 50;
    this.abortController = new window.AbortController();
    this.init();
  }

  init() {
    const imageLoading = this.options.eagerImages ? 'eager' : 'lazy';

    this.container.innerHTML = `
      <div class="before-after-wrapper">
        <img
          src="${escapeHtml(this.options.beforeImage)}"
          alt="${escapeHtml(this.options.beforeAlt)}"
          class="before-after-image before-after-before"
          loading="${imageLoading}"
          decoding="async"
        >
        <img
          src="${escapeHtml(this.options.afterImage)}"
          alt="${escapeHtml(this.options.afterAlt)}"
          class="before-after-image before-after-after"
          loading="${imageLoading}"
          decoding="async"
        >
        <div class="before-after-slider" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-label="${escapeHtml(this.options.sliderLabel)}">
          <span class="site-icon-arrow site-icon-arrow-left" aria-hidden="true"></span>
          <span class="site-icon-arrow site-icon-arrow-right" aria-hidden="true"></span>
        </div>
        <div class="before-after-label before-after-label-before">${escapeHtml(this.options.beforeLabel)}</div>
        <div class="before-after-label before-after-label-after">${escapeHtml(this.options.afterLabel)}</div>
        ${this.options.badge ? `<div class="before-after-badge">${escapeHtml(this.options.badge)}</div>` : ''}
      </div>
    `;

    this.wrapper = this.container.querySelector('.before-after-wrapper');
    this.slider = this.container.querySelector('.before-after-slider');
    this.afterImage = this.container.querySelector('.before-after-after');
    this.setupEvents();
    this.updateSliderPosition(this.sliderPosition);
  }

  setupEvents() {
    const { signal } = this.abortController;
    const dragTargets = [this.wrapper, this.slider];

    dragTargets.forEach(target => {
      target.addEventListener('pointerdown', e => this.startDrag(e), { signal });
    });

    window.addEventListener('pointermove', e => this.drag(e), { signal });
    window.addEventListener('pointerup', e => this.stopDrag(e), { signal });
    window.addEventListener('pointercancel', e => this.stopDrag(e), { signal });

    this.slider.addEventListener(
      'keydown',
      event => {
        const positions = {
          ArrowLeft: this.sliderPosition - 5,
          ArrowDown: this.sliderPosition - 5,
          ArrowRight: this.sliderPosition + 5,
          ArrowUp: this.sliderPosition + 5,
          Home: 0,
          End: 100,
        };
        if (!Object.hasOwn(positions, event.key)) return;
        event.preventDefault();
        this.updateSliderPosition(positions[event.key]);
      },
      { signal }
    );

    this.wrapper.addEventListener(
      'click',
      e => {
        if (this.dragDidOccur) {
          this.dragDidOccur = false;
          return;
        }

        const rect = this.container.getBoundingClientRect();
        const x = e.clientX - rect.left;
        this.updateSliderPosition((x / rect.width) * 100);
      },
      { signal }
    );
  }

  startDrag(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.preventDefault();
    this.isDragging = true;
    this.dragDidOccur = false;
    this.wrapper.setPointerCapture?.(e.pointerId);
    this.wrapper.classList.add('is-dragging');
  }

  drag(e) {
    if (!this.isDragging) return;

    e.preventDefault();
    this.dragDidOccur = true;

    const rect = this.container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = (x / rect.width) * 100;

    this.updateSliderPosition(Math.max(0, Math.min(100, percentage)));
  }

  stopDrag(e) {
    if (!this.isDragging) return;

    this.isDragging = false;
    this.wrapper.classList.remove('is-dragging');

    if (e?.pointerId != null) {
      try {
        this.wrapper.releasePointerCapture?.(e.pointerId);
      } catch {
        // Pointer may already be released when the card re-renders.
      }
    }
  }

  updateSliderPosition(percentage) {
    const nextPosition = Math.max(0, Math.min(100, Number(percentage) || 0));
    this.sliderPosition = nextPosition;
    this.slider.style.left = `${nextPosition}%`;
    this.slider.setAttribute('aria-valuenow', String(Math.round(nextPosition)));
    this.afterImage.style.clipPath = `inset(0 0 0 ${nextPosition}%)`;
  }

  destroy() {
    this.abortController.abort();
    this.container.innerHTML = '';
  }
}

// Gallery with before/after items
class BeforeAfterGallery {
  constructor(container, items, options = {}) {
    this.container = container;
    this.items = items;
    this.options = {
      lang: options.lang || 'de',
      filterLabels: options.filterLabels || this.getDefaultFilterLabels(),
      ...options,
    };

    this.currentFilter = 'all';
    this.sliders = [];
    this.init();
  }

  getDefaultFilterLabels() {
    return {
      de: {
        all: 'Gesamte Mediathek',
        dogs: 'Hunde',
        cats: 'Katzen',
        salon: 'Salon',
      },
      en: {
        all: 'Full Media Library',
        dogs: 'Dogs',
        cats: 'Cats',
        salon: 'Salon',
      },
      ru: {
        all: 'ВСЯ МЕДИАТЕКА',
        dogs: 'СОБАКИ',
        cats: 'КОШКИ',
        salon: 'САЛОН',
      },
      uk: {
        all: 'ВСЯ МЕДІАТЕКА',
        dogs: 'СОБАКИ',
        cats: 'КОТИ',
        salon: 'САЛОН',
      },
    };
  }

  init() {
    this.renderFilters();
    this.renderGallery();
    this.initSliders();
  }

  renderFilters() {
    const labels = this.options.filterLabels[this.options.lang] || this.options.filterLabels.de;
    const filterOrder = [
      { key: 'dogs', label: labels.dogs },
      { key: 'cats', label: labels.cats },
      { key: 'smallAnimals', label: ({ de: 'Kleintiere', en: 'Small animals', ru: 'МЕЛКИЕ ЖИВОТНЫЕ', uk: 'ДРІБНІ ТВАРИНИ' })[this.options.lang] || 'Kleintiere' },
      { key: 'salon', label: labels.salon },
      { key: 'all', label: ({ de: 'Mediathek', en: 'Media library', ru: 'МЕДИАТЕКА', uk: 'МЕДІАТЕКА' })[this.options.lang] || labels.all },
    ];
    const filterHTML = `
      <div class="before-after-filters nav-main" role="tablist" aria-label="Media filters">
        ${filterOrder
          .map(({ key, label }) => {
            const isActive = key === 'all';
            return `<button type="button" class="filter-btn${isActive ? ' active' : ''}" role="tab" data-filter="${key}" aria-selected="${isActive}"${isActive ? ' aria-current="true"' : ''}>${escapeHtml(label)}</button>`;
          })
          .join('\n        ')}
      </div>
    `;

    this.container.insertAdjacentHTML('beforebegin', filterHTML);

    const filtersRoot = this.container.previousElementSibling;
    const filterButtons = filtersRoot.querySelectorAll('.filter-btn');
    window.HundesalonNavPill?.scan?.(filtersRoot);

    filterButtons.forEach(btn => {
      if (btn.classList.contains('active')) {
        window.HundesalonNavPill?.activate?.(btn);
      }

      btn.addEventListener('click', () => {
        if (btn.classList.contains('active')) return;

        filterButtons.forEach(button => {
          button.classList.remove('active');
          button.setAttribute('aria-selected', 'false');
          button.removeAttribute('aria-current');
          window.HundesalonNavPill?.deactivate?.(button);
        });

        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        btn.setAttribute('aria-current', 'true');
        window.HundesalonNavPill?.activate?.(btn);
        this.currentFilter = btn.dataset.filter;
        this.renderGallery();
        this.initSliders();
      });
    });
  }

  renderGallery() {
    const filteredItems =
      this.currentFilter === 'all' ? this.items : this.items.filter(item => item.category === this.currentFilter);

    if (!filteredItems.length) {
      const emptyText = ({ de: 'Fotos folgen in Kürze.', en: 'Photos coming soon.', ru: 'Фотографии скоро появятся.', uk: 'Фотографії незабаром з’являться.' })[this.options.lang] || 'Fotos folgen in Kürze.';
      this.container.innerHTML = `<p class="before-after-empty" role="status">${escapeHtml(emptyText)}</p>`;
      return;
    }

    this.container.innerHTML = filteredItems
      .map(
        item => `
      <div class="before-after-card" data-category="${escapeHtml(item.category)}">
        <div class="before-after-container" data-before="${escapeHtml(item.beforeImage)}" data-after="${escapeHtml(item.afterImage)}"
             data-before-label="${escapeHtml(item.beforeLabel)}" data-after-label="${escapeHtml(item.afterLabel)}"
             data-before-alt="${escapeHtml(item.beforeAlt)}" data-after-alt="${escapeHtml(item.afterAlt)}"
             data-slider-label="${escapeHtml(item.sliderLabel)}"
             data-badge="${escapeHtml(item.badge || '')}">
        </div>
        <div class="before-after-card-info">
          <h4 class="before-after-card-title">${escapeHtml(item.title)}</h4>
          ${item.description ? `<p class="before-after-card-description">${escapeHtml(item.description)}</p>` : ''}
        </div>
      </div>
    `
      )
      .join('');
  }

  destroySliders() {
    this.sliders.forEach(slider => slider.destroy());
    this.sliders = [];
  }

  initSliders() {
    this.destroySliders();

    const sliderContainers = this.container.querySelectorAll('.before-after-container');
    sliderContainers.forEach((container, index) => {
      const slider = new BeforeAfterSlider(container, {
        beforeImage: container.dataset.before,
        afterImage: container.dataset.after,
        beforeLabel: container.dataset.beforeLabel,
        afterLabel: container.dataset.afterLabel,
        beforeAlt: container.dataset.beforeAlt,
        afterAlt: container.dataset.afterAlt,
        sliderLabel: container.dataset.sliderLabel,
        badge: container.dataset.badge,
        eagerImages: index < 3,
      });
      this.sliders.push(slider);
    });
  }
}

const comparisonCopy = {
  de: { before: 'Vorher', after: 'Nachher', loading: 'Vergleiche werden geladen …', unavailable: 'Vergleiche konnten nicht geladen werden.' },
  en: { before: 'Before', after: 'After', loading: 'Loading comparisons…', unavailable: 'Could not load comparisons.' },
  ru: { before: 'До', after: 'После', loading: 'Загружаем сравнения…', unavailable: 'Не удалось загрузить сравнения.' },
  uk: { before: 'До', after: 'Після', loading: 'Завантажуємо порівняння…', unavailable: 'Не вдалося завантажити порівняння.' },
};
const comparisonCategories = new Set(['dogs', 'cats', 'smallAnimals', 'salon']);

async function loadBeforeAfterItems(lang) {
  const controller = new window.AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  let items;
  try {
    const response = await fetch(`/api/site-comparisons?locale=${lang}`, {
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status === 404) return [];
    if (!response.ok) throw new Error('Could not load comparisons');
    ({ items } = await response.json());
  } finally {
    window.clearTimeout(timeout);
  }
  if (!Array.isArray(items)) throw new Error('Invalid comparison list');
  const labels = comparisonCopy[lang];
  return items.filter(item =>
    item?.published === true && item.locale === lang && comparisonCategories.has(item.category) &&
    typeof item.id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.id)
  ).map(item => ({
    category: item.category,
    title: item.title,
    beforeAlt: item.beforeAlt,
    afterAlt: item.afterAlt,
    beforeLabel: labels.before,
    afterLabel: labels.after,
    beforeImage: `/api/site-comparisons?id=${item.id}&side=before`,
    afterImage: `/api/site-comparisons?id=${item.id}&side=after`,
    sliderLabel: `${labels.before} / ${labels.after} — ${item.title}`,
  }));
}

function isBeforeAfterPage() {
  if (document.getElementById('before-after-gallery')) {
    return true;
  }

  const normalizedPath = window.location.pathname.replace(/\/$/, '').toLowerCase();
  return /\/do-i-posle(?:\.html)?$/i.test(normalizedPath);
}

async function initBeforeAfterGallery() {
  if (!isBeforeAfterPage()) {
    return;
  }

  const galleryContainer = document.getElementById('before-after-gallery');
  if (!galleryContainer || galleryContainer.dataset.beforeAfterReady === '1') {
    return;
  }

  galleryContainer.dataset.beforeAfterReady = '1';

  const pathParts = window.location.pathname.split('/').filter(Boolean);
  const lang = pathParts.find(part => Object.hasOwn(comparisonCopy, part)) || 'de';
  const loading = document.createElement('p');
  loading.className = 'before-after-empty';
  loading.setAttribute('role', 'status');
  loading.textContent = comparisonCopy[lang].loading;
  galleryContainer.replaceChildren(loading);
  galleryContainer.closest('.reveal')?.classList.add('active');
  try {
    const items = await loadBeforeAfterItems(lang);
    new BeforeAfterGallery(galleryContainer, items, { lang });
  } catch {
    loading.textContent = comparisonCopy[lang].unavailable;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBeforeAfterGallery);
} else {
  initBeforeAfterGallery();
}
