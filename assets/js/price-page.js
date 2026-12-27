(function initPricePage(global) {
  const catalog = global.PricePageCatalog;
  if (!catalog) return;
  const getBreedTokenScore = global.PriceBookingCatalog.tokenScore;
  const root = document.querySelector('[data-price-page]') || document.querySelector('body.price-page .container.page-offset-top');
  const modal = document.querySelector('[data-price-modal]');

  if (!root || !modal) return;
  const isPriceBookingFlow = modal.hasAttribute('data-price-booking-flow');
  // The section switch can remove the booking link while the catalog stays public.
  const bookingHidden = document.documentElement.dataset.bookingStage === 'hidden' ||
    document.documentElement.dataset.disabledSections?.split(/\s+/).includes('booking');
  const modalBooking = bookingHidden ? null : modal.querySelector('[data-price-modal-booking]');

  const lang = (() => {
    const value = document.documentElement.lang || 'en';
    return ['de', 'en', 'ru', 'uk'].includes(value) ? value : 'en';
  })();

  const defaultLocale = catalog.locales[lang] || catalog.locales.en;
  const locale = { ...defaultLocale };
  for (const field of document.querySelector('#price-editorial-copy')?.content.querySelectorAll('[data-price-copy]') || []) {
    locale[field.dataset.priceCopy] = field.textContent;
  }
  if (!modalBooking && locale.heroLead === defaultLocale.heroLead) {
    locale.heroLead = {
      de: 'Wählen Sie eine Kategorie, eine Rasse und eine Leistung aus, um den voraussichtlichen Preis zu sehen.',
      en: 'Choose a category, breed and service to see the estimated price.',
      ru: 'Выберите категорию, породу и услугу, чтобы увидеть ориентировочную стоимость.',
      uk: 'Виберіть категорію, породу й послугу, щоб побачити орієнтовну вартість.',
    }[lang];
  }
  const flowCopy = {
    de: { next: 'Weiter', species: 'Tierart auswählen' },
    en: { next: 'Continue', species: 'Choose pet type' },
    ru: { next: 'Продолжить', species: 'Выберите вид питомца' },
    uk: { next: 'Продовжити', species: 'Виберіть вид тварини' },
  }[lang];
  const sourceCategories = catalog.categoriesByLocale?.[lang] || catalog.categories;
  const bookingCatalog = global.PriceBookingCatalog?.build?.(lang) || null;
  const breedPhotoCopy = {
    de: {
      loading: 'Foto wird geladen',
      unavailable: 'Kein eindeutiges Rassefoto gefunden',
      source: 'Quelle: Wikimedia-Projekte',
      generated: 'Illustration nach Rassestandard',
      viewSource: 'Bildquelle und Lizenz',
      sourceShort: 'Quelle',
      creditLabel: 'Foto',
    },
    en: {
      loading: 'Loading photo',
      unavailable: 'No verified breed photo found',
      source: 'Source: Wikimedia projects',
      generated: 'Illustration based on the breed standard',
      viewSource: 'Photo source and licence',
      sourceShort: 'Source',
      creditLabel: 'Photo',
    },
    ru: {
      loading: 'Загружаем фотографию',
      unavailable: 'Точная фотография породы не найдена',
      source: 'Источник: проекты Wikimedia',
      generated: 'Иллюстрация по стандарту породы',
      viewSource: 'Источник и лицензия фото',
      sourceShort: 'Источник',
      creditLabel: 'Фото',
    },
    uk: {
      loading: 'Завантажуємо фотографію',
      unavailable: 'Точне фото породи не знайдено',
      source: 'Джерело: проєкти Wikimedia',
      generated: 'Ілюстрація за стандартом породи',
      viewSource: 'Джерело та ліцензія фото',
      sourceShort: 'Джерело',
      creditLabel: 'Фото',
    },
  }[lang];
  const escapeHtml = value =>
    String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  const renderCurrencyText = value => {
    const rendered = global.NikaCurrency?.render?.(value) || escapeHtml(value ?? '');
    return rendered.replace(/(^|[^0-9A-Za-z_&#])(\d+(?:[.,]\d+)?)(?![0-9A-Za-z_])/g, '$1<span class="price-number">$2</span>');
  };

  const getText = value => {
    if (typeof value === 'string') return value;
    if (!value || typeof value !== 'object') return '';
    return value[lang] || value.en || value.de || value.ru || value.uk || '';
  };

  const sectionGroups = [
    { key: 'small', sourceKeys: ['small'], grid: 'five' },
    { key: 'medium', sourceKeys: ['medium'], grid: 'five' },
    { key: 'large', sourceKeys: ['large'], grid: 'five' },
    { key: 'giant', sourceKeys: ['giant'], grid: 'five' },
    { key: 'cats-animals', sourceKeys: ['cats', 'smallAnimals'], layout: 'category-row', grid: 'four' },
    {
      key: 'additional',
      sourceKeys: ['additional', 'important'],
      grid: 'two',
      showHeading: false,
    },
    { key: 'other', sourceKeys: ['other'] },
  ];
  const categoryNavigationKeys = ['small', 'medium', 'large', 'giant', 'cats', 'smallAnimals'];
  const DOG_SIZE_SECTION_SELECTOR = ':is([data-price-section="small"], [data-price-section="medium"], [data-price-section="large"], [data-price-section="giant"])';
  const CAT_ANIMALS_SECTION_SELECTOR = '[data-price-section="cats-animals"]';
  const searchFilterCopy = ({
    de: {
      label: 'Suchfilter',
      animal: 'Tierart',
      allAnimals: 'Alle Tiere',
      dog: 'Hunde',
      cat: 'Katzen',
      smallAnimals: 'Kleintiere',
      weight: 'Gewicht',
      anyWeight: 'Jedes Gewicht',
      small: 'Bis 6 kg',
      medium: '6–15 kg',
      large: '15‑30 kg',
      giant: 'Ab 30 kg',
      coat: 'Felltyp',
      anyCoat: 'Alle Felltypen',
      long: 'Langhaar',
      curly: 'Pudel- und Lockenfell',
      short: 'Kurzhaar',
      wire: 'Rauhaar',
      double: 'Doppelfell',
      special: 'Rex, draht- oder haarlos',
      results: 'Rassen gefunden',
      reset: 'Alles zurücksetzen',
    },
    en: {
      label: 'Search filters',
      animal: 'Animal',
      allAnimals: 'All animals',
      dog: 'Dogs',
      cat: 'Cats',
      smallAnimals: 'Small animals',
      weight: 'Weight',
      anyWeight: 'Any weight',
      small: 'Up to 6 kg',
      medium: '6–15 kg',
      large: '15‑30 kg',
      giant: '30 kg and over',
      coat: 'Coat type',
      anyCoat: 'Any coat',
      long: 'Long-haired',
      curly: 'Poodle and curly coats',
      short: 'Short-haired',
      wire: 'Wire-haired',
      double: 'Double coat',
      special: 'Rex, wire-haired or hairless',
      results: 'Breeds found',
      reset: 'Reset all',
    },
    ru: {
      label: 'Фильтры поиска',
      animal: 'Вид животного',
      allAnimals: 'Все животные',
      dog: 'Собаки',
      cat: 'Кошки',
      smallAnimals: 'Мелкие животные',
      weight: 'Вес',
      anyWeight: 'Любой вес',
      small: 'До 6 кг',
      medium: '6–15 кг',
      large: '15‑30 кг',
      giant: 'От 30 кг',
      coat: 'Тип шерсти',
      anyCoat: 'Любой тип',
      long: 'Длинношёрстные',
      curly: 'Пудельная и кудрявая шерсть',
      short: 'Короткошёрстные',
      wire: 'Жёсткошёрстные',
      double: 'Двойная шерсть',
      special: 'Рексовые, жёсткие или бесшёрстные',
      results: 'Найдено пород',
      reset: 'Сбросить всё',
    },
    uk: {
      label: 'Фільтри пошуку',
      animal: 'Вид тварини',
      allAnimals: 'Усі тварини',
      dog: 'Собаки',
      cat: 'Коти',
      smallAnimals: 'Дрібні тварини',
      weight: 'Вага',
      anyWeight: 'Будь-яка вага',
      small: 'До 6 кг',
      medium: '6–15 кг',
      large: '15‑30 кг',
      giant: 'Від 30 кг',
      coat: 'Тип шерсті',
      anyCoat: 'Будь-який тип',
      long: 'Довгошерсті',
      curly: 'Пудельна та кучерява шерсть',
      short: 'Короткошерсті',
      wire: 'Жорсткошерсті',
      double: 'Подвійна шерсть',
      special: 'Рексові, жорсткі або безшерсті',
      results: 'Знайдено порід',
      reset: 'Скинути все',
    },
  })[lang];
  const renderSearchFilterOptions = options => options
    .map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`)
    .join('');
  const getCoatFilterOptions = animalType => {
    const coatKeys = ({
      dog: ['short', 'wire', 'long', 'curly', 'double'],
      cat: ['short', 'long'],
      smallAnimals: [],
      all: ['short', 'wire', 'special', 'long', 'curly', 'double'],
    })[animalType] || [];
    return [
      ['all', searchFilterCopy.anyCoat],
      ...coatKeys.map(key => [key, searchFilterCopy[key]]),
    ];
  };

  const createCategoryViews = () => {
    const views = [];
    sourceCategories.forEach(category => {
      const groups = category.sizeGroups
        ? Object.entries(category.sizeGroups)
        : [[category.pageSection || 'other', {}]];

      groups.forEach(([groupKey, definition]) => {
        const breedIndexes = definition.breedIndexes || (category.breeds?.[lang] || []).map((_, index) => index);
        const priceIndexes = definition.priceIndexes || (category.priceRows || []).map((_, index) => index);
        const localizedBreeds = Object.fromEntries(
          Object.entries(category.breeds || {}).map(([localeKey, breeds]) => [
            localeKey,
            breeds.filter((_, index) => breedIndexes.includes(index)),
          ])
        );
        const sourceTitle = getText(category.title);
        const title = sourceTitle.replace(/^\d+\.\s*/, '');

        views.push({
          ...category,
          id: category.sizeGroups ? `${category.id}--${groupKey}` : category.id,
          sourceId: category.id,
          groupKey,
          breedIndexes,
          priceIndexes,
          title,
          modalTitle: title,
          breeds: localizedBreeds,
          priceRows: (category.priceRows || []).filter((_, index) => priceIndexes.includes(index)),
        });
      });
    });

    return views;
  };

  const categoryViews = createCategoryViews();

  const normalizePhotoName = value => String(value || '')
    .normalize('NFKD')
    .toLocaleLowerCase()
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const animalPhotoData = global.AnimalBreedPhotoData || {};
  const animalPhotoEntries = animalPhotoData.entriesByKey || {};
  const getAnimalPhotoEntry = key => {
    const entry = key ? animalPhotoEntries[key] : null;
    const src = entry?.localAsset || entry?.src;
    return entry && src ? { key, ...entry, src } : null;
  };
  const getAnimalPhotoRecord = (category, displayedName, filteredIndex, sourceIndex) => {
    const resolvedIndex = Number.isInteger(sourceIndex) ? sourceIndex : filteredIndex;
    const sourceCategoryId = category.sourceId || category.id;
    const breedKey = category.breedKeys?.[resolvedIndex] || '';
    const metadata = category.breedMetadata?.[lang]?.[resolvedIndex]
      || category.breedMetadata?.[lang]?.[filteredIndex]
      || null;
    const lookupKeys = [
      animalPhotoData.keyByBreedKey?.[breedKey],
      animalPhotoData.keyByMetadataId?.[metadata?.id],
      animalPhotoData.keyByMetadataId?.[`cat:${metadata?.id || ''}`],
      animalPhotoData.keyByCategoryIndex?.[`${sourceCategoryId}:${resolvedIndex}`],
    ];
    for (const key of lookupKeys) {
      const entry = getAnimalPhotoEntry(key);
      if (entry) return entry;
    }

    return Object.entries(animalPhotoEntries)
      .map(([key, entry]) => ({ key, ...entry, src: entry.localAsset || entry.src }))
      .find(entry => entry.src && (
        (breedKey && entry.breedKey === breedKey)
        || (metadata?.id && entry.metadataId === metadata.id)
        || (entry.categoryId === sourceCategoryId && entry.sourceIndex === resolvedIndex)
        || (entry.kind === category.animalType && normalizePhotoName(entry.name) === normalizePhotoName(displayedName))
      )) || null;
  };
  const getPhotoAttribution = photo => {
    if (!photo) return '';
    if (photo.sourceType === 'generated' || String(photo.exactness || '').startsWith('illustrative')) {
      return breedPhotoCopy.generated;
    }
    return [photo.author, photo.license].filter(Boolean).join(' · ') || breedPhotoCopy.source;
  };
  const renderAnimalPhotoThumbnail = (photo, className) => photo
    ? `<span class="${className}"><img src="${escapeHtml(photo.src)}" alt="" width="72" height="54" loading="lazy" decoding="async" /></span>`
    : '';
  const getBreedPhotoSubject = (category, displayedName, filteredIndex, sourceIndex) => {
    const localPhoto = getAnimalPhotoRecord(category, displayedName, filteredIndex, sourceIndex);
    if (!localPhoto) return null;
    return {
      title: displayedName,
      language: lang,
      kind: localPhoto.kind,
      fciNumber: localPhoto.fciNumber || null,
      photoKey: localPhoto.key,
    };
  };
  const requestBreedPhoto = async subject => getAnimalPhotoEntry(subject?.photoKey || '');

  const breedPhotoPreview = document.createElement('aside');
  breedPhotoPreview.className = 'price-breed-photo';
  breedPhotoPreview.hidden = true;
  breedPhotoPreview.setAttribute('aria-live', 'polite');
  breedPhotoPreview.innerHTML = `
    <div class="price-breed-photo__media">
      <img class="price-breed-photo__image" alt="" decoding="async" />
      <span class="price-breed-photo__status"></span>
    </div>
    <strong class="price-breed-photo__title"></strong>
    <span class="price-breed-photo__source">${escapeHtml(breedPhotoCopy.source)}</span>`;
  document.body.append(breedPhotoPreview);
  const breedPhotoImage = breedPhotoPreview.querySelector('.price-breed-photo__image');
  const breedPhotoStatus = breedPhotoPreview.querySelector('.price-breed-photo__status');
  const breedPhotoTitle = breedPhotoPreview.querySelector('.price-breed-photo__title');
  const breedPhotoSource = breedPhotoPreview.querySelector('.price-breed-photo__source');
  let breedPhotoTimer = null;
  let breedPhotoRequestId = 0;
  const hideBreedPhoto = () => {
    window.clearTimeout(breedPhotoTimer);
    breedPhotoRequestId += 1;
    breedPhotoPreview.hidden = true;
    breedPhotoPreview.classList.remove('price-breed-photo--loading');
    breedPhotoImage?.removeAttribute('src');
  };
  const positionBreedPhoto = option => {
    const menu = option.closest('.price-card__breed-menu');
    if (!menu) return false;
    const menuRect = menu.getBoundingClientRect();
    const previewRect = breedPhotoPreview.getBoundingClientRect();
    const edge = 12;
    const gap = 14;
    const leftSpace = menuRect.left - edge - gap;
    const rightSpace = window.innerWidth - menuRect.right - edge - gap;
    if (Math.max(leftSpace, rightSpace) < previewRect.width) return false;
    const menuOnRight = menuRect.left > window.innerWidth / 2;
    const left = menuOnRight
      ? (leftSpace >= previewRect.width ? menuRect.left - previewRect.width - gap : menuRect.right + gap)
      : (rightSpace >= previewRect.width ? menuRect.right + gap : menuRect.left - previewRect.width - gap);
    const top = Math.max(edge, Math.min(menuRect.top, window.innerHeight - previewRect.height - edge));
    breedPhotoPreview.style.left = `${Math.round(left)}px`;
    breedPhotoPreview.style.top = `${Math.round(top)}px`;
    return true;
  };
  const showBreedPhoto = option => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    window.clearTimeout(breedPhotoTimer);
    breedPhotoTimer = window.setTimeout(async () => {
      const title = option.dataset.priceBreedPhotoTitle || '';
      if (!title) return;
      const subject = {
        title,
        language: option.dataset.priceBreedPhotoLanguage || 'en',
        kind: option.dataset.priceBreedPhotoKind || 'dog',
        fciNumber: Number(option.dataset.priceBreedPhotoFci) || null,
        photoKey: option.dataset.priceBreedPhotoKey || '',
      };
      const requestId = ++breedPhotoRequestId;
      const label = option.dataset.priceBreedLabel || option.textContent.trim();
      breedPhotoTitle.textContent = label;
      breedPhotoImage.alt = label;
      breedPhotoSource.textContent = breedPhotoCopy.source;
      breedPhotoImage.removeAttribute('src');
      breedPhotoStatus.textContent = breedPhotoCopy.loading;
      breedPhotoPreview.classList.add('price-breed-photo--loading');
      breedPhotoPreview.hidden = false;
      if (!positionBreedPhoto(option)) {
        hideBreedPhoto();
        return;
      }
      const photo = await requestBreedPhoto(subject);
      if (requestId !== breedPhotoRequestId || breedPhotoPreview.hidden) return;
      breedPhotoPreview.classList.remove('price-breed-photo--loading');
      if (!photo?.src) {
        breedPhotoStatus.textContent = breedPhotoCopy.unavailable;
        return;
      }
      breedPhotoStatus.textContent = '';
      breedPhotoSource.textContent = getPhotoAttribution(photo);
      breedPhotoImage.src = photo.src;
    }, 180);
  };
  breedPhotoImage?.addEventListener('error', () => {
    if (breedPhotoPreview.hidden) return;
    breedPhotoPreview.classList.remove('price-breed-photo--loading');
    breedPhotoStatus.textContent = breedPhotoCopy.unavailable;
    breedPhotoImage.removeAttribute('src');
  });

  const syncSelectedBreedServices = (card, category, breedIndex) => {
    const sourceCategoryId = category?.sourceId || category?.id;
    if (!card || !Number.isInteger(breedIndex)) return;
    const bookingCategory = bookingCatalog?.getCategory(sourceCategoryId);
    if (bookingCategory?.source.breedServiceRows || bookingCategory?.source.breedServicePrices) {
      const breedId = `${sourceCategoryId}:breed:${breedIndex}`;
      const services = bookingCatalog.getServices(sourceCategoryId, breedId);
      card.querySelectorAll('[data-price-service-select]').forEach(button => {
        const hidden = !services.some(service => service.index === Number(button.dataset.priceServiceIndex));
        button.hidden = hidden;
        button.classList.toggle('price-card__service-option--breed-hidden', hidden);
      });
      for (const service of services) {
        const button = card.querySelector(`[data-price-service-index="${service.index}"]`);
        if (!button) continue;
        button.querySelector('.price-card__service-option-label').innerHTML = renderCurrencyText(service.label);
        button.querySelector('.price-card__service-option-price').innerHTML = renderCurrencyText(service.price);
        button.setAttribute('aria-label', `${service.label} — ${service.price}`);
      }
      return;
    }
    if (sourceCategoryId !== 'ru-short-coat') return;
    const serviceIndex = bookingCategory?.breeds.find(breed => breed.index === breedIndex)?.serviceIndex;
    if (!Number.isInteger(serviceIndex)) return;

    card.querySelectorAll('[data-price-service-select]').forEach(button => {
      const buttonServiceIndex = Number(button.dataset.priceServiceIndex);
      if (buttonServiceIndex >= 0 && buttonServiceIndex <= 3) {
        const hidden = buttonServiceIndex !== serviceIndex;
        button.hidden = hidden;
        button.classList.toggle('price-card__service-option--breed-hidden', hidden);
      }
    });
  };

  const ensurePageShell = () => {
    if (root.querySelector('[data-price-categories]') && root.querySelector('[data-price-hero]')) {
      return root;
    }

    root.innerHTML = `
      <section class="price-page-hero" data-price-hero></section>
      <section class="price-categories-grid" data-price-categories></section>
    `;

    return root;
  };

  const pageShell = ensurePageShell();
  const cardsRoot = pageShell.querySelector('[data-price-categories]');
  const heroRoot = pageShell.querySelector('[data-price-hero]');
  let breedMenuWheelBlocker = null;
  let breedMenuTouchBlocker = null;
  let breedMenuScrollTarget = null;
  let breedMenuScrollWheelHandler = null;
  let breedMenuScrollTouchHandler = null;
  let breedMenuScrollIndicatorScrollHandler = null;
  let breedMenuScrollIndicatorTimer = null;
  let breedMenuScrollRestoreHandler = null;
  let breedMenuScrollLockFrame = null;
  let savedBreedMenuScrollTop = 0;
  let priceModalWheelBlocker = null;
  let priceModalTouchBlocker = null;
  let priceModalScrollRestoreHandler = null;
  let savedPriceModalScrollTop = 0;

  const syncBreedMenuScrollIndicator = menu => {
    const track = menu?.parentElement?.querySelector(':scope > [data-price-breed-scrollbar]');
    const thumb = track?.querySelector('[data-price-breed-scrollbar-thumb]');
    if (!track || !thumb) return;

    const hasOverflow = menu.scrollHeight > menu.clientHeight + 1;
    menu.classList.toggle('price-breed-menu--has-overflow', hasOverflow);
    if (!hasOverflow) {
      thumb.style.height = '0px';
      thumb.style.transform = 'translateY(0)';
      return;
    }

    track.style.top = `${menu.offsetTop + 14}px`;
    track.style.left = `${menu.offsetLeft + menu.offsetWidth - 14}px`;
    track.style.height = `${Math.max(0, menu.clientHeight - 28)}px`;

    const trackHeight = track.clientHeight;
    if (!trackHeight) return;

    const thumbHeight = Math.min(
      trackHeight,
      Math.max(32, Math.round(trackHeight * (menu.clientHeight / menu.scrollHeight)))
    );
    const maxThumbOffset = Math.max(0, trackHeight - thumbHeight);
    const maxScrollTop = Math.max(0, menu.scrollHeight - menu.clientHeight);
    const scrollTop = Math.min(maxScrollTop, Math.max(0, menu.scrollTop));
    const scrollProgress = maxScrollTop > 0 ? scrollTop / maxScrollTop : 0;

    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translate3d(0, ${Math.round(maxThumbOffset * scrollProgress)}px, 0)`;
  };

  const showBreedMenuScrollIndicator = menu => {
    if (!menu) return;
    syncBreedMenuScrollIndicator(menu);
    const track = menu.nextElementSibling?.matches('[data-price-breed-scrollbar]')
      ? menu.nextElementSibling
      : null;
    menu.classList.add('price-breed-menu--scrolling');
    track?.classList.add('price-card__breed-scrollbar--visible');
    if (breedMenuScrollIndicatorTimer) window.clearTimeout(breedMenuScrollIndicatorTimer);
    breedMenuScrollIndicatorTimer = window.setTimeout(() => {
      menu.classList.remove('price-breed-menu--scrolling');
      track?.classList.remove('price-card__breed-scrollbar--visible');
      breedMenuScrollIndicatorTimer = null;
    }, 3000);
  };

  const setBreedMenuScrollLock = locked => {
    const scrollRoot = document.querySelector('.site-scroll-root');
    document.documentElement.classList.toggle('price-breed-menu-open', locked);
    document.body.classList.toggle('price-breed-menu-open', locked);
    scrollRoot?.classList.toggle('price-breed-menu-scroll-locked', locked);

    if (locked && !breedMenuScrollRestoreHandler) {
      savedBreedMenuScrollTop = scrollRoot?.scrollTop || 0;
      breedMenuScrollRestoreHandler = () => {
        if (scrollRoot && scrollRoot.scrollTop !== savedBreedMenuScrollTop) {
          scrollRoot.scrollTop = savedBreedMenuScrollTop;
        }
      };
      scrollRoot?.addEventListener('scroll', breedMenuScrollRestoreHandler, { passive: true });
      const keepScrollRootLocked = () => {
        breedMenuScrollRestoreHandler?.();
        if (breedMenuScrollRestoreHandler) {
          breedMenuScrollLockFrame = window.requestAnimationFrame(keepScrollRootLocked);
        }
      };
      breedMenuScrollLockFrame = window.requestAnimationFrame(keepScrollRootLocked);
    }

    if (locked && !breedMenuWheelBlocker) {
      breedMenuWheelBlocker = event => {
        const menu = event.target instanceof Element ? event.target.closest('.price-card__breed-menu') : null;
        if (menu) return;
        event.preventDefault();
        event.stopPropagation();
      };
      document.addEventListener('wheel', breedMenuWheelBlocker, { capture: true, passive: false });
    }

    if (locked && !breedMenuTouchBlocker) {
      breedMenuTouchBlocker = event => {
        const menu = event.target instanceof Element ? event.target.closest('.price-card__breed-menu') : null;
        if (menu) return;
        event.preventDefault();
        event.stopPropagation();
      };
      document.addEventListener('touchmove', breedMenuTouchBlocker, { capture: true, passive: false });
    }

    if (locked && !breedMenuScrollTarget) {
      breedMenuScrollTarget = document.querySelector('.price-card__breed-menu:not([hidden])');
      if (breedMenuScrollTarget) {
        breedMenuScrollWheelHandler = event => {
          const maxScroll = Math.max(0, breedMenuScrollTarget.scrollHeight - breedMenuScrollTarget.clientHeight);
          const nextScrollTop = Math.max(0, Math.min(maxScroll, breedMenuScrollTarget.scrollTop + event.deltaY));
          breedMenuScrollTarget.scrollTop = nextScrollTop;
          showBreedMenuScrollIndicator(breedMenuScrollTarget);
          event.preventDefault();
          event.stopPropagation();
        };
        breedMenuScrollTouchHandler = event => {
          showBreedMenuScrollIndicator(breedMenuScrollTarget);
          event.stopPropagation();
        };
        breedMenuScrollIndicatorScrollHandler = () => {
          const menu = breedMenuScrollTarget;
          if (!menu) return;
          window.requestAnimationFrame(() => {
            if (breedMenuScrollTarget === menu) showBreedMenuScrollIndicator(menu);
          });
        };
        breedMenuScrollTarget.addEventListener('wheel', breedMenuScrollWheelHandler, { passive: false });
        breedMenuScrollTarget.addEventListener('touchmove', breedMenuScrollTouchHandler, { passive: true });
        breedMenuScrollTarget.addEventListener('scroll', breedMenuScrollIndicatorScrollHandler, { passive: true });
        syncBreedMenuScrollIndicator(breedMenuScrollTarget);
      }
    }

    if (!locked) {
      if (breedMenuScrollLockFrame) {
        window.cancelAnimationFrame(breedMenuScrollLockFrame);
        breedMenuScrollLockFrame = null;
      }
      if (breedMenuScrollRestoreHandler) {
        scrollRoot?.removeEventListener('scroll', breedMenuScrollRestoreHandler);
        if (scrollRoot) scrollRoot.scrollTop = savedBreedMenuScrollTop;
        breedMenuScrollRestoreHandler = null;
      }
      if (breedMenuWheelBlocker) {
        document.removeEventListener('wheel', breedMenuWheelBlocker, { capture: true });
        breedMenuWheelBlocker = null;
      }
      if (breedMenuTouchBlocker) {
        document.removeEventListener('touchmove', breedMenuTouchBlocker, { capture: true });
        breedMenuTouchBlocker = null;
      }
      if (breedMenuScrollTarget) {
        if (breedMenuScrollWheelHandler) breedMenuScrollTarget.removeEventListener('wheel', breedMenuScrollWheelHandler);
        if (breedMenuScrollTouchHandler) breedMenuScrollTarget.removeEventListener('touchmove', breedMenuScrollTouchHandler);
        if (breedMenuScrollIndicatorScrollHandler) breedMenuScrollTarget.removeEventListener('scroll', breedMenuScrollIndicatorScrollHandler);
        breedMenuScrollTarget.classList.remove('price-breed-menu--scrolling');
        breedMenuScrollTarget.nextElementSibling?.classList.remove('price-card__breed-scrollbar--visible');
        breedMenuScrollTarget = null;
        breedMenuScrollWheelHandler = null;
        breedMenuScrollTouchHandler = null;
        breedMenuScrollIndicatorScrollHandler = null;
      }
      if (breedMenuScrollIndicatorTimer) {
        window.clearTimeout(breedMenuScrollIndicatorTimer);
        breedMenuScrollIndicatorTimer = null;
      }
    }
  };

  const setPriceModalScrollLock = locked => {
    const scrollRoot = document.querySelector('.site-scroll-root');
    document.documentElement.classList.toggle('price-modal-open', locked);
    document.body.classList.toggle('price-modal-open', locked);
    scrollRoot?.classList.toggle('price-modal-scroll-locked', locked);

    if (locked) {
      savedPriceModalScrollTop = scrollRoot?.scrollTop || 0;
      if (priceModalScrollRestoreHandler && scrollRoot) {
        scrollRoot.removeEventListener('scroll', priceModalScrollRestoreHandler);
      }
      priceModalScrollRestoreHandler = () => {
        if (scrollRoot && scrollRoot.scrollTop !== savedPriceModalScrollTop) {
          scrollRoot.scrollTop = savedPriceModalScrollTop;
        }
      };
      scrollRoot?.addEventListener('scroll', priceModalScrollRestoreHandler, { passive: true });

      priceModalWheelBlocker = event => {
        const selectMenu = event.target instanceof Element
          ? event.target.closest('.site-select__menu')
          : null;
        if (selectMenu) return;

        const content = event.target instanceof Element
          ? event.target.closest('#price-category-modal.active .modal-content, #client-registration-modal.active .client-registration-modal__content')
          : null;
        if (content && !event.ctrlKey && !event.metaKey) {
          const maxScroll = Math.max(0, content.scrollHeight - content.clientHeight);
          const delta = event.deltaY * (
            event.deltaMode === WheelEvent.DOM_DELTA_LINE
              ? 16
              : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
                ? content.clientHeight
                : 1
          );
          if (maxScroll > 0 && Math.abs(delta) > 0.01) {
            content.scrollTop = Math.max(0, Math.min(maxScroll, content.scrollTop + delta));
          }
        }
        event.preventDefault();
        event.stopPropagation();
      };
      priceModalTouchBlocker = event => {
        const selectMenu = event.target instanceof Element
          ? event.target.closest('.site-select__menu')
          : null;
        if (selectMenu) return;

        const content = event.target instanceof Element
          ? event.target.closest('#price-category-modal.active .modal-content, #client-registration-modal.active .client-registration-modal__content')
          : null;
        if (!content) event.preventDefault();
        event.stopPropagation();
      };
      document.addEventListener('wheel', priceModalWheelBlocker, { capture: true, passive: false });
      document.addEventListener('touchmove', priceModalTouchBlocker, { capture: true, passive: false });

      return;
    }

    if (priceModalScrollRestoreHandler) {
      scrollRoot?.removeEventListener('scroll', priceModalScrollRestoreHandler);
      priceModalScrollRestoreHandler = null;
    }
    if (scrollRoot) scrollRoot.scrollTop = savedPriceModalScrollTop;
    if (priceModalWheelBlocker) {
      document.removeEventListener('wheel', priceModalWheelBlocker, { capture: true });
      priceModalWheelBlocker = null;
    }
    if (priceModalTouchBlocker) {
      document.removeEventListener('touchmove', priceModalTouchBlocker, { capture: true });
      priceModalTouchBlocker = null;
    }
  };

  const bindModalWheelScroll = content => {
    if (!content || content.dataset.priceModalWheelBound === 'true') return;
    content.dataset.priceModalWheelBound = 'true';
    content.addEventListener(
      'wheel',
      event => {
        if (event.ctrlKey || event.metaKey) return;
        if (
          event.target instanceof Element
          && event.target.closest('select, textarea, [contenteditable="true"], .site-select__menu')
        ) {
          return;
        }

        const modal = content.closest('.modal');
        if (!modal?.classList.contains('active')) return;

        const maxScroll = Math.max(0, content.scrollHeight - content.clientHeight);
        const delta = event.deltaY * (
          event.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? 16
            : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
              ? content.clientHeight
              : 1
        );
        if (maxScroll > 0 && Math.abs(delta) > 0.01) {
          content.scrollTop = Math.max(0, Math.min(maxScroll, content.scrollTop + delta));
        }
        event.preventDefault();
      },
      { passive: false }
    );
  };

  if (!cardsRoot || !heroRoot) return;

  if (!cardsRoot.id) cardsRoot.id = 'price-categories';
  let activePriceSection = '';

  const renderCategoryNavigation = () => `
    <nav class="price-section-navigation nav-main" aria-label="${escapeHtml(locale.heroCategoriesAction || 'View categories')}">
      ${categoryNavigationKeys.map(sectionKey => `
        <button
          type="button"
          class="price-section-navigation__action filter-btn${sectionKey === activePriceSection ? ' active' : ''}"
          data-nav-pill="price-categories-action"
          data-price-section-action="${escapeHtml(sectionKey)}"
          aria-controls="price-section-${escapeHtml(sectionKey)}"
          ${sectionKey === activePriceSection ? 'aria-current="true"' : ''}
        >
          <span>${escapeHtml(locale.sizeGroupTitles?.[sectionKey] || sectionKey)}</span>
          <span class="price-section-navigation__action-icon" aria-hidden="true">
            <span class="site-icon-arrow site-icon-arrow-right"></span>
          </span>
        </button>`).join('')}
    </nav>
  `;

  const renderHero = () => {
    heroRoot.innerHTML = `
      <div class="price-page-hero__copy">
        <p class="section-kicker">${escapeHtml(locale.heroKicker)}</p>
        <h1 class="section-title">${escapeHtml(locale.heroTitle)}</h1>
        <div class="price-page-hero__intro">
          <div class="price-page-hero__intro-copy">
            <p class="price-page-hero__lead">${escapeHtml(locale.heroLead)}</p>
            <p class="price-page-hero__note">${escapeHtml(locale.heroNote)}</p>
            <p class="price-page-hero__note" data-price-tax-notice>${escapeHtml(locale.taxNotice)}</p>
          </div>
        </div>
      </div>
      <div class="price-page-hero__search">
        <div class="price-page-hero__search-frame">
          <span class="price-page-hero__search-edge" aria-hidden="true"></span>
          <span class="price-page-hero__search-edge price-page-hero__search-edge--glow" aria-hidden="true"></span>
          <div class="price-breed-search" data-price-breed-search>
            <label class="price-breed-search__label" for="price-breed-search-input">${escapeHtml(locale.searchLabel || 'Поиск породы')}</label>
            <div class="price-breed-search__control">
              <img class="price-breed-search__icon" src="../assets/images/icons/search.webp" alt="" width="64" height="64" decoding="async" aria-hidden="true" />
              <input id="price-breed-search-input" class="price-breed-search__input" type="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-controls="price-breed-search-suggestions" aria-expanded="false" data-price-breed-search-input placeholder="${escapeHtml(locale.searchPlaceholder || 'Например, шпиц или пудель')}" />
              <button type="button" class="price-breed-search__clear" data-price-breed-search-clear aria-label="${escapeHtml(locale.searchClear || 'Очистить поиск')}" hidden>&times;</button>
            </div>
            <div class="price-breed-search__filters" role="group" aria-label="${escapeHtml(searchFilterCopy.label)}" data-price-search-filters>
              <label class="price-breed-search__filter">
                <span class="price-breed-search__filter-label">${escapeHtml(searchFilterCopy.animal)}</span>
                <select class="price-breed-search__filter-select" data-price-search-filter="animal" aria-controls="price-categories price-breed-search-suggestions">
                  ${renderSearchFilterOptions([
                    ['all', searchFilterCopy.allAnimals],
                    ['dog', searchFilterCopy.dog],
                    ['cat', searchFilterCopy.cat],
                    ['smallAnimals', searchFilterCopy.smallAnimals],
                  ])}
                </select>
              </label>
              <label class="price-breed-search__filter">
                <span class="price-breed-search__filter-label">${escapeHtml(searchFilterCopy.weight)}</span>
                <select class="price-breed-search__filter-select" data-price-search-filter="weight" aria-controls="price-categories price-breed-search-suggestions">
                  ${renderSearchFilterOptions([
                    ['all', searchFilterCopy.anyWeight],
                    ['small', searchFilterCopy.small],
                    ['medium', searchFilterCopy.medium],
                    ['large', searchFilterCopy.large],
                    ['giant', searchFilterCopy.giant],
                  ])}
                </select>
              </label>
              <label class="price-breed-search__filter">
                <span class="price-breed-search__filter-label">${escapeHtml(searchFilterCopy.coat)}</span>
                <select class="price-breed-search__filter-select" data-price-search-filter="coat" aria-controls="price-categories price-breed-search-suggestions">
                  ${renderSearchFilterOptions(getCoatFilterOptions('all'))}
                </select>
              </label>
            </div>
            <div class="price-breed-search__summary">
              <p class="price-breed-search__result-count" data-price-search-result-count aria-live="polite" aria-atomic="true"></p>
              <button type="button" class="price-breed-search__reset" data-price-search-reset hidden>${escapeHtml(searchFilterCopy.reset)}</button>
            </div>
            <div class="price-breed-search__suggestions" data-price-breed-search-suggestions hidden>
              <p class="price-breed-search__suggestions-title" data-price-breed-search-suggestions-title>${escapeHtml(locale.searchSuggestionsLabel || 'Possible breeds')}</p>
              <ul class="price-breed-search__suggestions-list" id="price-breed-search-suggestions" role="listbox" data-price-breed-search-suggestions-list></ul>
            </div>
            <p class="price-breed-search__status" data-price-breed-search-status aria-live="polite"></p>
          </div>
        </div>
      </div>
      <nav class="price-page-hero__actions nav-main" aria-label="${escapeHtml(locale.heroCategoriesAction || 'View categories')}">
        ${categoryNavigationKeys.map(sectionKey => `
          <button
            type="button"
            class="price-page-hero__categories-action filter-btn${sectionKey === activePriceSection ? ' active' : ''}"
            data-nav-pill="price-categories-action"
            data-price-categories-action
            data-price-section-action="${escapeHtml(sectionKey)}"
            aria-controls="price-section-${escapeHtml(sectionKey)}"
            ${sectionKey === activePriceSection ? 'aria-current="true"' : ''}
          >
            <span>${escapeHtml(locale.sizeGroupTitles?.[sectionKey] || sectionKey)}</span>
            <span class="price-page-hero__categories-action-icon" aria-hidden="true">
              <span class="site-icon-arrow site-icon-arrow-right"></span>
            </span>
          </button>`).join('')}
      </nav>
    `;
  };

  // Render the page heading before constructing the comparatively large modal and card DOM.
  // This gives the browser a stable, meaningful first paint instead of an empty hero.
  renderHero();

  const parsePriceAmount = price => {
    const normalized = String(price || '').replace(',', '.');
    if (!/(?:€|\beur\b|\b(?:ab|from|от|від)\b)/i.test(normalized)) return null;
    const match = normalized.match(/(\d+(?:\.\d+)?)/);
    return match ? Number(match[1]) : null;
  };

  const amountNumberLocale = {
    de: 'de-DE',
    en: 'en-GB',
    ru: 'ru-RU',
    uk: 'uk-UA',
  }[lang] || 'en-GB';
  const formatAmountValue = amount => new Intl.NumberFormat(amountNumberLocale, {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);

  const formatFromAmount = amount => {
    const value = formatAmountValue(amount);
    if (lang === 'de') return `ab ${value} €`;
    if (lang === 'en') return `from €${value}`;
    if (lang === 'uk') return `від ${value} €`;
    return `от ${value} €`;
  };

  const formatExactAmount = amount => {
    const value = formatAmountValue(amount);
    return lang === 'en' ? `€${value}` : `${value} €`;
  };

  const primaryPrice = category => {
    const amounts = (category.priceRows || [])
      .map(row => parsePriceAmount(getText(row.price)))
      .filter(Number.isFinite);
    return amounts.length ? formatFromAmount(Math.min(...amounts)) : locale.noPriceLabel;
  };

  const formatBreedCount = count => {
    const value = Number(count) || 0;
    if (lang === 'ru') {
      const mod10 = value % 10;
      const mod100 = value % 100;
      const word = mod10 === 1 && mod100 !== 11 ? 'порода' : mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20) ? 'породы' : 'пород';
      return { word, value };
    }
    if (lang === 'uk') {
      const mod10 = value % 10;
      const mod100 = value % 100;
      const word = mod10 === 1 && mod100 !== 11 ? 'порода' : mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20) ? 'породи' : 'порід';
      return { word, value };
    }
    if (lang === 'de') return { word: value === 1 ? 'Rasse' : 'Rassen', value };
    return { word: value === 1 ? 'Breed' : 'Breeds', value };
  };

  const ADDITIONAL_CATEGORY_ID = 'ru-additional-services';
  const ADDITIONAL_CATEGORY_PHOTO_KEYS = Object.freeze([
    'dog:labrador retriever:',
    'cat:british shorthair:',
    'small-animal:guinea-pig:short:0',
    'small-animal:rabbit:short:4',
  ]);
  const IMPORTANT_CATEGORY_ID = 'ru-important-information';
  const DENTAL_SERVICE_INDEX = 1;
  const DENTAL_MAX_WEIGHT_KG = 6;
  const DENTAL_GROOMING_DISCOUNT_RATE = 0.3;
  const CURRENCY_MINOR_UNITS = 100;
  const isDentalService = service => service?.index === DENTAL_SERVICE_INDEX;
  const roundCurrencyAmount = amount => Math.round((amount + Number.EPSILON) * CURRENCY_MINOR_UNITS) / CURRENCY_MINOR_UNITS;
  const calculateQuoteAmounts = ({ selectedPrimaryServices, selectedAdditionalServices, dentalWeightValid, breedSurcharge = 0 }) => {
    const selectedServices = [...selectedPrimaryServices, ...selectedAdditionalServices];
    const amounts = selectedServices.map(service => parsePriceAmount(service.price));
    const hasRequestPrice = amounts.some(amount => amount === null);
    const subtotalAmount = roundCurrencyAmount(amounts.reduce((sum, amount) => sum + (amount || 0), 0));
    const dentalService = selectedAdditionalServices.find(isDentalService);
    const dentalBaseAmount = dentalService ? parsePriceAmount(dentalService.price) : null;
    const dentalDiscountEligible = Boolean(
      selectedPrimaryServices.length
      && dentalWeightValid
      && dentalService
      && Number.isFinite(dentalBaseAmount)
    );
    const dentalDiscountAmount = dentalDiscountEligible
      ? roundCurrencyAmount(dentalBaseAmount * DENTAL_GROOMING_DISCOUNT_RATE)
      : 0;
    const surchargeAmount = selectedServices.length && !hasRequestPrice && Number.isFinite(Number(breedSurcharge))
      ? roundCurrencyAmount(Number(breedSurcharge))
      : 0;
    const totalAmount = roundCurrencyAmount(subtotalAmount - dentalDiscountAmount + surchargeAmount);

    return {
      selectedServices,
      hasRequestPrice,
      subtotalAmount,
      dentalBaseAmount,
      dentalDiscountAmount,
      surchargeAmount,
      totalAmount,
    };
  };
  const DOG_CATEGORY_IDS = new Set([
    'ru-small-growing-coat',
    'ru-poodles-bichons',
    'ru-spitz',
    'ru-spaniels',
    'ru-wire-coat',
    'ru-short-coat',
    'ru-short-coat-small',
    'ru-short-coat-medium',
    'ru-short-coat-large',
    'ru-double-coat-medium',
    'ru-double-coat-large',
    'ru-large-dogs',
    ...sourceCategories.filter(category => category.animalType === 'dog').map(category => category.id),
  ]);
  const additionalServiceIndexesByGroup = {
    small: [0, 1, 2, 3, 4, 5],
    medium: [0, 2, 4, 5],
    large: [0, 2, 4, 5],
    giant: [0, 2, 4, 5],
  };
  const DESHEDDING_ADDITIONAL_SERVICE_INDEX = 5;

  const getAdditionalServices = category => {
    if (!bookingCatalog || !category) return [];
    const sourceCategoryId = category.sourceId || category.id;
    const services = bookingCatalog.getServices(ADDITIONAL_CATEGORY_ID);
    if (sourceCategoryId === ADDITIONAL_CATEGORY_ID) {
      // The standalone additional-services card has no size selection, so it only offers universal services.
      return services.filter(service => [0, 2, 4].includes(service.index));
    }
    if (category.animalType === 'cat'
      || category.animalType === 'smallAnimal'
      || sourceCategoryId === 'ru-cats-grooming'
      || sourceCategoryId === 'ru-small-animals') {
      return services.filter(service => service.index === 0);
    }
    if (!DOG_CATEGORY_IDS.has(sourceCategoryId)) return [];
    const serviceGroup = category.additionalServiceGroup || category.groupKey;
    const allowedIndexes = new Set(additionalServiceIndexesByGroup[serviceGroup] || []);
    if (category.coatType === 'wire') allowedIndexes.delete(DESHEDDING_ADDITIONAL_SERVICE_INDEX);
    return services.filter(service => allowedIndexes.has(service.index));
  };

  const getAdditionalServiceNotes = category => {
    if (category?.animalType === 'smallAnimal' || (category?.sourceId || category?.id) === 'ru-small-animals') return [];
    const notes = [locale.additionalServicesGeneralNote];
    const groupNote = locale[`additionalServices${category?.groupKey ? `${category.groupKey[0].toUpperCase()}${category.groupKey.slice(1)}` : ''}Note`];
    if (groupNote) notes.unshift(groupNote);
    return notes.filter(Boolean);
  };

  const renderCard = category => {
    const sourceCategoryId = category.sourceId || category.id;
    const isInformationCategory = sourceCategoryId === IMPORTANT_CATEGORY_ID;
    const isAdditionalCategory = sourceCategoryId === ADDITIONAL_CATEGORY_ID;
    const allBreeds = category.breeds?.[lang] || category.breeds?.en || [];
    const serviceRows = isInformationCategory ? [] : category.priceRows || [];
    const additionalServices = isAdditionalCategory
      ? []
      : getAdditionalServices(category);
    const additionalServicesLabel = locale.additionalServicesLabel || locale.sizeGroupTitles?.additional || 'Additional services';
    const additionalServicesPrice = locale.noPriceLabel || locale.priceOnRequestLabel || '';
    const cardTitle = getText(category.title);
    const breedMenuId = `price-breed-menu-${category.id}`;
    const breedListId = `price-breeds-${category.id}`;
    const cardDetailsId = `price-card-details-${category.id}`;
    const breedCount = allBreeds.length;
    const breedCountText = isAdditionalCategory
      ? { word: locale.additionalCategoryCountLabel || locale.cardCountSuffix, value: breedCount }
      : formatBreedCount(breedCount);
    const cardMetaLabel = isInformationCategory
      ? locale.informationCardMetaLabel || locale.notesTitle
      : locale.pricesLabel || locale.pricesTitle;
    const cardPrice = isInformationCategory
      ? locale.informationCardMetaValue || locale.noPriceLabel
      : primaryPrice(category);
    const cardActionLabel = isInformationCategory
      ? locale.informationCardActionLabel || locale.cardLabel
      : isAdditionalCategory
        ? locale.additionalCardActionLabel || locale.cardLabel
        : locale.cardLabel;
    const cardBadge = isInformationCategory
      ? `<span class="price-card__badge price-card__badge--static">${escapeHtml(locale.informationCardBadge || locale.notesTitle || 'Rules')}</span>`
      : `<div class="price-card__breed-control">
          <button type="button" class="price-card__badge price-card__badge--button btn-neon" data-nav-pill="price-breed" data-price-breeds-toggle="${escapeHtml(breedMenuId)}" data-price-breed-sample="${escapeHtml(allBreeds[0] || '')}" aria-expanded="false" aria-controls="${escapeHtml(breedMenuId)}" aria-label="${escapeHtml(isAdditionalCategory ? locale.additionalCategoryMenuLabel : locale.showBreedsLabel || locale.cardCountSuffix)}">
            <span class="price-card__badge-count"><span class="price-card__badge-word">${escapeHtml(breedCountText.word)}:</span><span class="price-card__badge-number price-number">${escapeHtml(breedCountText.value)}</span></span>
            <span class="price-card__badge-icon-motion" aria-hidden="true"><span class="price-card__badge-icon"></span></span>
          </button>
          <div class="price-card__breed-menu${isAdditionalCategory ? ' price-card__breed-menu--categories' : ''}" id="${escapeHtml(breedMenuId)}" data-custom-scrollbar-host hidden>
            <p class="price-card__breed-menu-title">${escapeHtml(isAdditionalCategory ? locale.additionalCategoryMenuLabel : locale.chooseBreedLabel || locale.cardCountSuffix)}</p>
            <ul class="price-card__breed-list" id="${escapeHtml(breedListId)}" data-price-breed-list></ul>
          </div>
          <span class="price-card__breed-scrollbar" data-price-breed-scrollbar aria-hidden="true">
            <span class="price-card__breed-scrollbar-thumb" data-price-breed-scrollbar-thumb></span>
          </span>
        </div>`;
    const informationPreview = isInformationCategory
      ? locale.informationCardPreview || locale.serviceConditions?.informationLead || ''
      : '';
    const informationHighlights = isInformationCategory ? locale.informationCardHighlights || [] : [];
    const serviceOptionsLabel = isInformationCategory
      ? locale.informationCardListLabel || locale.serviceConditions?.title || ''
      : locale.servicesTitle;

    return `
      <article class="price-card" data-category-id="${escapeHtml(category.id)}" data-price-card-expanded="false">
        <div class="price-card__top">
          ${cardBadge}
          <h2 class="price-card__title">${escapeHtml(cardTitle)}</h2>
          <p class="price-card__summary">${escapeHtml(getText(category.summary))}</p>
          ${informationPreview ? `
            <div class="price-card__information">
              <p class="price-card__information-label">${escapeHtml(locale.informationCardListLabel || locale.serviceConditions?.title || '')}</p>
              <p class="price-card__information-preview">${escapeHtml(informationPreview)}</p>
            </div>` : ''}
        </div>
        <div class="price-card__meta">
          <div class="price-card__price-label">${escapeHtml(cardMetaLabel)}</div>
          <div class="price-card__price">${renderCurrencyText(cardPrice)}</div>
        </div>
        <button type="button" class="price-card__mobile-toggle" data-price-card-toggle aria-expanded="false" aria-controls="${escapeHtml(cardDetailsId)}" aria-label="${escapeHtml(`${locale.showCardDetailsLabel || locale.servicesTitle}: ${cardTitle}`)}">
          <span data-price-card-toggle-label>${escapeHtml(locale.showCardDetailsLabel || locale.servicesTitle)}</span>
          <span class="site-icon-arrow price-card__mobile-toggle-icon" aria-hidden="true"></span>
        </button>
        <div class="price-card__details" id="${escapeHtml(cardDetailsId)}" data-price-card-details>
          <div class="price-card__details-inner">
            <div class="price-card__service-options${isInformationCategory ? ' price-card__service-options--information' : ''}" role="group" aria-label="${escapeHtml(serviceOptionsLabel)}">
              ${serviceRows
                .map((row, index) => {
                  const sourceIndex = category.priceIndexes?.[index] ?? index;
                  const label = getText(row.label);
                  const price = getText(row.price);
                  return `<button type="button" class="price-card__service-option" data-price-service-select data-price-service-index="${escapeHtml(sourceIndex)}" aria-label="${escapeHtml(`${label}${price ? ` — ${price}` : ''}`)}"><span class="price-card__service-option-label"><span>${renderCurrencyText(label)}</span></span><span class="price-card__service-option-price">${renderCurrencyText(price)}</span></button>`;
                })
                .join('')}
              ${additionalServices.length ? `<button type="button" class="price-card__service-option price-card__service-option--additional" data-price-additional-select aria-label="${escapeHtml(`${additionalServicesLabel}${additionalServicesPrice ? ` — ${additionalServicesPrice}` : ''}`)}"><span class="price-card__service-option-label">${escapeHtml(additionalServicesLabel)}</span><span class="price-card__service-option-price">${renderCurrencyText(additionalServicesPrice)}</span></button>` : ''}
              ${informationHighlights.length ? `
                <div class="price-card__information-fill">
                  <ul class="price-card__information-highlights">
                    ${informationHighlights.map(highlight => `<li>${renderCurrencyText(highlight)}</li>`).join('')}
                  </ul>
                </div>` : ''}
            </div>
            <div class="price-card__footer nav-main">
              <button type="button" class="price-card__cta filter-btn" data-nav-pill="price-card-action" data-price-open="${escapeHtml(category.id)}">
                ${escapeHtml(cardActionLabel)}
              </button>
            </div>
          </div>
        </div>
      </article>
    `;
  };

  const populateBreedMenu = (card, menu) => {
    if (!card || !menu || menu.dataset.priceBreedsPopulated === 'true') return;
    const category = categoryViews.find(item => item.id === card.dataset.categoryId);
    const list = menu.querySelector('[data-price-breed-list]');
    if (!category || !list) return;

    const allBreeds = category.breeds?.[lang] || category.breeds?.en || [];
    const isAdditionalCategory = (category.sourceId || category.id) === ADDITIONAL_CATEGORY_ID;
    const breedEntries = allBreeds.map((item, index) => ({
      item,
      index,
      sourceIndex: category.breedIndexes?.[index] ?? index,
    }));
    if (searchFilterState.sort !== 'default') {
      breedEntries.sort((left, right) => {
        const leftMatch = breedSearchMatchById.get(`${category.id}:${left.sourceIndex}`) || {
          id: `${category.id}:${left.sourceIndex}`,
          label: left.item,
          weightValue: Number.POSITIVE_INFINITY,
        };
        const rightMatch = breedSearchMatchById.get(`${category.id}:${right.sourceIndex}`) || {
          id: `${category.id}:${right.sourceIndex}`,
          label: right.item,
          weightValue: Number.POSITIVE_INFINITY,
        };
        return compareBreedMatches(leftMatch, rightMatch);
      });
    }
    list.innerHTML = breedEntries
      .map(({ item, index, sourceIndex }) => {
        const photoSubject = getBreedPhotoSubject(category, item, index, sourceIndex);
        const photoKey = isAdditionalCategory ? ADDITIONAL_CATEGORY_PHOTO_KEYS[sourceIndex] : photoSubject?.photoKey;
        const photo = getAnimalPhotoEntry(photoKey);
        const displayedPhotoSubject = photoSubject || (photoKey ? {
          title: item,
          language: lang,
          kind: 'category',
          fciNumber: '',
          photoKey,
        } : null);
        const photoAttributes = displayedPhotoSubject
          ? ` data-price-breed-photo-title="${escapeHtml(displayedPhotoSubject.title)}" data-price-breed-photo-language="${escapeHtml(displayedPhotoSubject.language)}" data-price-breed-photo-kind="${escapeHtml(displayedPhotoSubject.kind)}" data-price-breed-photo-fci="${escapeHtml(displayedPhotoSubject.fciNumber || '')}" data-price-breed-photo-key="${escapeHtml(displayedPhotoSubject.photoKey || '')}"`
          : '';
        const credit = getPhotoAttribution(photo);
        return `<li><button type="button" class="price-card__breed-option" data-price-breed-select data-price-breed-index="${escapeHtml(sourceIndex)}" data-price-breed-label="${escapeHtml(item)}" aria-label="${escapeHtml(item)}"${photoAttributes}>${renderAnimalPhotoThumbnail(photo, 'price-card__breed-option-media')}<span class="price-card__breed-option-copy"><span class="price-card__breed-option-name">${escapeHtml(item)}</span>${credit ? `<span class="price-card__breed-option-credit">${escapeHtml(credit)}</span>` : ''}</span></button></li>`;
      })
      .join('');
    menu.dataset.priceBreedsPopulated = 'true';
  };

  const modalTitle = modal.querySelector('[data-price-modal-title]');
  const modalKicker = modal.querySelector('[data-price-modal-kicker]');
  const modalSummary = modal.querySelector('[data-price-modal-summary]');
  const modalClose = modal.querySelector('[data-price-modal-close]');
  const modalContent = modal.querySelector('.price-category-modal__content');
  modalContent?.classList.add('price-category-modal--compact');
  if (!isPriceBookingFlow) bindModalWheelScroll(modalContent);

  const modalSelection = document.createElement('section');
  modalSelection.className = 'price-category-modal__selection';
  modalSelection.innerHTML = `
    <div class="price-category-modal__selection-header" data-price-modal-selection-header>
      <div class="price-category-modal__selection-head">
        <p class="price-category-modal__selection-title">${escapeHtml(locale.selectionTitle || locale.chooseBreedLabel || 'Select a breed and service')}</p>
      </div>
      <label class="price-category-modal__selection-field">
        <span data-price-modal-breed-label>${escapeHtml(locale.breedSelectLabel || 'Choose breed')}</span>
        <select data-price-modal-breed></select>
      </label>
      <figure class="price-category-modal__breed-photo" data-price-modal-breed-photo hidden>
        <span class="price-category-modal__breed-photo-media">
          <img data-price-modal-breed-photo-image alt="" width="720" height="540" decoding="async" />
        </span>
        <figcaption class="price-category-modal__breed-photo-caption">
          <strong data-price-modal-breed-photo-name></strong>
          <span data-price-modal-breed-photo-credit></span>
          <a data-price-modal-breed-photo-source data-compact-label="${escapeHtml(breedPhotoCopy.sourceShort)}" target="_blank" rel="noopener noreferrer">${escapeHtml(breedPhotoCopy.viewSource)}</a>
        </figcaption>
      </figure>
    </div>
    <div class="price-category-modal__selection-controls" data-price-modal-selection-controls>
      <fieldset class="price-category-modal__service-fieldset" data-price-modal-service-fieldset>
        <legend data-price-modal-service-legend>${escapeHtml(locale.selectServicesLabel || locale.serviceSelectLabel || 'Choose a service')}</legend>
        <p class="price-category-modal__service-hint" data-price-modal-service-hint></p>
        <div class="price-category-modal__service-options" data-price-modal-service-options></div>
      </fieldset>
      <fieldset class="price-category-modal__service-fieldset price-category-modal__service-fieldset--additional" data-price-modal-additional-service-fieldset hidden>
        <legend data-price-modal-additional-service-legend>${escapeHtml(locale.selectAdditionalServicesLabel || locale.additionalServicesLabel || 'Choose additional services')}</legend>
        <p class="price-category-modal__service-hint price-category-modal__service-hint--additional" data-price-modal-additional-service-hint></p>
        <div class="price-category-modal__service-options" data-price-modal-additional-service-options></div>
      </fieldset>
      <div class="price-category-modal__dental-weight" data-price-modal-dental-weight hidden>
        <label for="price-modal-dental-weight-input">${escapeHtml(locale.dentalWeightLabel || 'Dog weight for ultrasonic teeth cleaning (kg)')}</label>
        <input id="price-modal-dental-weight-input" type="number" min="0.1" max="${DENTAL_MAX_WEIGHT_KG}" step="0.1" inputmode="decimal" data-price-modal-dental-weight-input aria-describedby="price-modal-dental-weight-status" disabled />
        <p id="price-modal-dental-weight-status" data-price-modal-dental-weight-status aria-live="polite"></p>
      </div>
      <div class="price-category-modal__calculation" aria-live="polite">
        <p class="price-category-modal__calculation-label" data-price-modal-calculation-label>${escapeHtml(locale.calculationLabel || 'Calculation')}</p>
        <ul class="price-category-modal__breakdown" data-price-modal-breakdown></ul>
        <p class="price-category-modal__selection-price" data-price-modal-selected-price></p>
        <p class="price-category-modal__calculation-note" data-price-modal-calculation-note></p>
      </div>
    </div>
    <section class="price-category-modal__service-conditions" data-price-modal-service-conditions hidden>
      <div class="price-category-modal__service-conditions-heading">
        <div>
          <p class="price-category-modal__service-conditions-kicker" data-price-modal-service-conditions-kicker></p>
          <h3 class="price-category-modal__service-conditions-title" data-price-modal-service-conditions-title></h3>
        </div>
        <strong class="price-category-modal__service-conditions-price" data-price-modal-service-conditions-price></strong>
      </div>
      <p class="price-category-modal__service-conditions-lead" data-price-modal-service-conditions-lead></p>
      <p class="price-category-modal__service-conditions-breed" data-price-modal-service-conditions-breed></p>
      <p class="price-category-modal__service-conditions-service" data-price-modal-service-conditions-service></p>
      <div class="price-category-modal__service-conditions-details" data-price-modal-service-conditions-details hidden>
        <p class="price-category-modal__service-conditions-details-label" data-price-modal-service-conditions-details-label></p>
        <ul class="price-category-modal__service-conditions-details-list" data-price-modal-service-conditions-details-list></ul>
      </div>
      <ul class="price-category-modal__service-conditions-list" data-price-modal-service-conditions-list></ul>
      <div class="price-category-modal__service-conditions-consent" data-price-modal-service-conditions-consent-wrap hidden>
        <label class="price-category-modal__service-conditions-consent-label">
          <input type="checkbox" data-price-modal-service-conditions-consent aria-describedby="price-modal-service-conditions-consent-message" />
          <span data-price-modal-service-conditions-consent-label></span>
        </label>
        <p class="price-category-modal__service-conditions-consent-message" id="price-modal-service-conditions-consent-message" data-price-modal-service-conditions-consent-message role="alert" hidden></p>
      </div>
      <div data-price-modal-service-conditions-booking-slot></div>
    </section>
  `;
  const modalHero = modalSummary?.closest('.price-category-modal__hero');
  modalHero?.insertAdjacentElement('afterend', modalSelection);
  const modalSelectionControls = modalSelection.querySelector('[data-price-modal-selection-controls]');
  const modalSelectionHeader = modalSelection.querySelector('[data-price-modal-selection-header]');
  const modalContext = document.createElement('div');
  modalContext.className = 'price-category-modal__context';
  modalSelection.prepend(modalContext);
  if (modalHero) modalContext.append(modalHero);
  modalContext.append(modalSelectionHeader);
  const modalBreedSelect = modalSelection.querySelector('[data-price-modal-breed]');
  const modalBreedPhoto = modalSelection.querySelector('[data-price-modal-breed-photo]');
  const modalBreedPhotoImage = modalSelection.querySelector('[data-price-modal-breed-photo-image]');
  const modalBreedPhotoName = modalSelection.querySelector('[data-price-modal-breed-photo-name]');
  const modalBreedPhotoCredit = modalSelection.querySelector('[data-price-modal-breed-photo-credit]');
  const modalBreedPhotoSource = modalSelection.querySelector('[data-price-modal-breed-photo-source]');
  const modalServiceHint = modalSelection.querySelector('[data-price-modal-service-hint]');
  const modalServiceLegend = modalSelection.querySelector('[data-price-modal-service-legend]');
  const modalServiceFieldset = modalSelection.querySelector('[data-price-modal-service-fieldset]');
  const modalServiceOptions = modalSelection.querySelector('[data-price-modal-service-options]');
  const modalDentalWeight = modalSelection.querySelector('[data-price-modal-dental-weight]');
  const modalDentalWeightInput = modalSelection.querySelector('[data-price-modal-dental-weight-input]');
  const modalDentalWeightStatus = modalSelection.querySelector('[data-price-modal-dental-weight-status]');
  const modalAdditionalServiceFieldset = modalSelection.querySelector('[data-price-modal-additional-service-fieldset]');
  const modalAdditionalServiceLegend = modalSelection.querySelector('[data-price-modal-additional-service-legend]');
  const modalAdditionalServiceHint = modalSelection.querySelector('[data-price-modal-additional-service-hint]');
  const modalAdditionalServiceOptions = modalSelection.querySelector('[data-price-modal-additional-service-options]');
  const modalSelectedPrice = modalSelection.querySelector('[data-price-modal-selected-price]');
  const modalBreakdown = modalSelection.querySelector('[data-price-modal-breakdown]');
  const modalCalculationNote = modalSelection.querySelector('[data-price-modal-calculation-note]');
  const modalServiceConditions = modalSelection.querySelector('[data-price-modal-service-conditions]');
  const modalServiceConditionsKicker = modalSelection.querySelector('[data-price-modal-service-conditions-kicker]');
  const modalServiceConditionsTitle = modalSelection.querySelector('[data-price-modal-service-conditions-title]');
  const modalServiceConditionsPrice = modalSelection.querySelector('[data-price-modal-service-conditions-price]');
  const modalServiceConditionsLead = modalSelection.querySelector('[data-price-modal-service-conditions-lead]');
  const modalServiceConditionsBreed = modalSelection.querySelector('[data-price-modal-service-conditions-breed]');
  const modalServiceConditionsService = modalSelection.querySelector('[data-price-modal-service-conditions-service]');
  const modalServiceConditionsDetails = modalSelection.querySelector('[data-price-modal-service-conditions-details]');
  const modalServiceConditionsDetailsLabel = modalSelection.querySelector('[data-price-modal-service-conditions-details-label]');
  const modalServiceConditionsDetailsList = modalSelection.querySelector('[data-price-modal-service-conditions-details-list]');
  const modalServiceConditionsList = modalSelection.querySelector('[data-price-modal-service-conditions-list]');
  const modalServiceConditionsConsentWrap = modalSelection.querySelector('[data-price-modal-service-conditions-consent-wrap]');
  const modalServiceConditionsConsent = modalSelection.querySelector('[data-price-modal-service-conditions-consent]');
  const modalServiceConditionsConsentLabel = modalSelection.querySelector('[data-price-modal-service-conditions-consent-label]');
  const modalServiceConditionsConsentMessage = modalSelection.querySelector('[data-price-modal-service-conditions-consent-message]');
  const modalServiceConditionsBookingSlot = modalSelection.querySelector('[data-price-modal-service-conditions-booking-slot]');

  const clearServiceConditionsConsentMessage = () => {
    modalServiceConditionsConsentWrap?.classList.remove('is-invalid');
    if (modalServiceConditionsConsentMessage) {
      modalServiceConditionsConsentMessage.hidden = true;
      modalServiceConditionsConsentMessage.textContent = '';
    }
  };

  const resetServiceConditionsConsent = () => {
    if (modalServiceConditionsConsent) modalServiceConditionsConsent.checked = false;
    clearServiceConditionsConsentMessage();
  };

  const showServiceConditionsConsentRequired = () => {
    const message = locale.serviceConditions?.consentRequired || '';
    if (modalServiceConditionsConsentWrap) modalServiceConditionsConsentWrap.classList.add('is-invalid');
    if (modalServiceConditionsConsentMessage) {
      modalServiceConditionsConsentMessage.textContent = message;
      modalServiceConditionsConsentMessage.hidden = !message;
    }
    modalServiceConditionsConsent?.focus({ preventScroll: true });
  };

  modalServiceConditionsConsent?.addEventListener('change', () => {
    if (modalServiceConditionsConsent.checked) clearServiceConditionsConsentMessage();
    if (modalBooking) {
      const hasSelectedService = Boolean(modalBooking.dataset.bookingServices);
      const hasValidDentalWeight = modalBooking.dataset.bookingDentalWeightValid !== 'false';
      modalBooking.setAttribute('aria-disabled', String(
        !hasSelectedService || !hasValidDentalWeight || !modalServiceConditionsConsent.checked
      ));
    }
  });

  if (modalBooking && modalServiceConditionsBookingSlot) {
    const modalBookingFooter = modalBooking.closest('.price-category-modal__footer');
    modalServiceConditionsBookingSlot.appendChild(modalBooking);
    modalBooking.classList.add('price-category-modal__service-conditions-register');
    modalBookingFooter?.remove();
  } else if (!modalBooking && isPriceBookingFlow) {
    modal.querySelector('.price-category-modal__footer')?.remove();
    const heading = document.createElement('h2');
    heading.className = 'price-catalog-heading';
    heading.textContent = locale.heroKicker;
    modal.querySelector('.step-indicator')?.replaceWith(heading);
  }

  const modalCopy = {
    title: locale.modalTitle,
    breedsTitle: locale.breedsTitle,
    servicesTitle: locale.servicesTitle,
    pricesTitle: locale.pricesTitle,
    notesTitle: locale.notesTitle,
    priceItemLabel: locale.priceItemLabel,
    priceValueLabel: locale.priceValueLabel,
    bookingLabel: locale.bookingLabel,
    closeLabel: locale.closeLabel,
  };

  const registrationModal = document.createElement('div');
  registrationModal.id = 'client-registration-modal';
  registrationModal.className = 'modal client-registration-modal';
  registrationModal.setAttribute('aria-hidden', 'true');
  registrationModal.innerHTML = `
    <div class="modal-content client-registration-modal__content">
      <div class="client-registration-modal__controls">
        <button type="button" class="modal-close client-registration-modal__close" data-client-registration-close aria-label="${escapeHtml(locale.closeLabel || 'Close')}" >&times;</button>
      </div>
      <header class="client-registration-modal__header">
        <p class="section-kicker" data-client-registration-kicker></p>
        <h2 class="section-title" data-client-registration-title></h2>
        <p class="client-registration-modal__lead" data-client-registration-lead></p>
      </header>
      <form class="client-registration-form" data-client-registration-form data-disable-draft="true" data-form-type="client_registration" action="/sendmail" method="POST">
        <input type="hidden" name="form_type" value="client_registration" />
        <input type="hidden" name="lang" value="${escapeHtml(lang)}" />
        <input type="hidden" name="promotion_key" data-client-registration-promotion />
        <input type="hidden" name="service" data-client-registration-service />
        <input type="hidden" name="service_price" data-client-registration-price />
        <input type="hidden" name="service_category" data-client-registration-category />
        <input type="hidden" name="pet_species" data-client-registration-pet-species value="dog" />
        <input type="hidden" name="pet_breed" data-client-registration-pet-breed />
        <div class="client-registration-selection" data-client-registration-selection>
          <p><span data-client-registration-selected-service-label></span><strong data-client-registration-selected-service></strong></p>
          <p><span data-client-registration-selected-price-label></span><strong data-client-registration-selected-price></strong></p>
        </div>
        <fieldset class="client-registration-form__fieldset">
          <legend data-client-registration-client-legend></legend>
          <div class="client-registration-form__grid">
            <label class="booking-field-label"><span data-client-registration-client-name-label></span><input type="text" name="name" autocomplete="name" required /></label>
            <label class="booking-field-label"><span data-client-registration-email-label></span><input type="email" name="email" autocomplete="email" required /></label>
            <label class="booking-field-label"><span data-client-registration-phone-label></span><input type="tel" name="phone" autocomplete="tel" required /></label>
          </div>
        </fieldset>
        <fieldset class="client-registration-form__fieldset">
          <legend data-client-registration-pet-legend></legend>
          <div class="client-registration-form__grid">
            <label class="booking-field-label"><span data-client-registration-pet-name-label></span><input type="text" name="pet_name" required /></label>
            <p class="client-registration-selection client-registration-form__pet-context" data-client-registration-pet-context></p>
            <label class="booking-field-label"><span data-client-registration-pet-age-label></span><input type="text" name="pet_age" inputmode="text" /></label>
            <label class="booking-field-label"><span data-client-registration-pet-sex-label></span><select name="pet_sex" data-client-registration-pet-sex></select></label>
            <label class="booking-field-label"><span data-client-registration-pet-tag-label></span><input type="text" name="pet_tag_number" inputmode="text" maxlength="60" /></label>
          </div>
          <label class="booking-field-label client-registration-form__notes"><span data-client-registration-notes-label></span><textarea name="message" rows="3"></textarea></label>
        </fieldset>
        <p class="client-registration-form__required-hint" data-client-registration-required-hint></p>
        <label class="booking-check-label client-registration-form__consent"><input type="checkbox" name="privacy_consent" required /><span data-client-registration-privacy></span></label>
        <label class="booking-check-label client-registration-form__consent"><input type="checkbox" name="agb_consent" required /><span data-client-registration-terms></span></label>
        <div class="client-registration-form__actions">
          <button type="button" class="btn-neon" data-nav-pill="client-registration-action" data-client-registration-cancel></button>
          <button type="submit" class="btn-neon" data-nav-pill="client-registration-action" data-client-registration-submit></button>
        </div>
      </form>
      <section class="client-registration-success" data-client-registration-success hidden>
        <p data-client-registration-success-text></p>
        <button type="button" class="btn-neon" data-client-registration-booking></button>
      </section>
    </div>
  `;
  if (!isPriceBookingFlow) document.body.appendChild(registrationModal);
  window.HundesalonNavPill?.scan?.(registrationModal);

  const registrationForm = registrationModal.querySelector('[data-client-registration-form]');
  const registrationContent = registrationModal.querySelector('.client-registration-modal__content');
  bindModalWheelScroll(registrationContent);
  const registrationSuccess = registrationModal.querySelector('[data-client-registration-success]');
  const registrationSuccessText = registrationModal.querySelector('[data-client-registration-success-text]');
  const registrationBooking = registrationModal.querySelector('[data-client-registration-booking]');
  const registrationClose = registrationModal.querySelector('[data-client-registration-close]');
  const registrationCancel = registrationModal.querySelector('[data-client-registration-cancel]');
  const registrationPromotion = registrationForm?.querySelector('[data-client-registration-promotion]');
  const registrationService = registrationForm?.querySelector('[data-client-registration-service]');
  const registrationPrice = registrationForm?.querySelector('[data-client-registration-price]');
  const registrationCategory = registrationForm?.querySelector('[data-client-registration-category]');
  const registrationBreed = registrationForm?.querySelector('[data-client-registration-pet-breed]');
  const registrationSex = registrationForm?.querySelector('[data-client-registration-pet-sex]');
  const registrationPetSpeciesValue = registrationForm?.querySelector('[data-client-registration-pet-species]');
  const registrationPetContext = registrationForm?.querySelector('[data-client-registration-pet-context]');
  const registrationSelectedService = registrationModal.querySelector('[data-client-registration-selected-service]');
  const registrationSelectedPrice = registrationModal.querySelector('[data-client-registration-selected-price]');
  let registrationCompletedForSelection = false;
  let registrationSelectionSignature = '';

  const setRegistrationText = (context, selectedBreed, petSpecies) => {
    const copy = locale.registration || {};
    const fields = copy.fields || {};
    const petTypeLabel = copy.petTypes?.[petSpecies] || fields.other || '';
    const setText = (selector, value) => {
      const element = registrationModal.querySelector(selector);
      if (element) element.textContent = value || '';
    };
    const setConsent = (selector, value, href) => {
      const element = registrationModal.querySelector(selector);
      if (!element) return;
      element.innerHTML = `${escapeHtml(value || '')} <a href="${escapeHtml(href)}">${escapeHtml(href.endsWith('agb.html') ? (lang === 'ru' ? 'условиями салона' : lang === 'uk' ? 'умовами салону' : lang === 'de' ? 'Salonregeln' : 'salon rules') : lang === 'ru' ? 'политикой конфиденциальности' : lang === 'uk' ? 'політикою конфіденційності' : lang === 'de' ? 'Datenschutzerklärung' : 'privacy policy')}</a>`;
    };

    setText('[data-client-registration-kicker]', copy.kicker);
    setText('[data-client-registration-title]', copy.title);
    setText('[data-client-registration-lead]', copy.lead);
    setText('[data-client-registration-client-legend]', copy.clientLegend);
    setText('[data-client-registration-pet-legend]', copy.petLegend);
    setText('[data-client-registration-selected-service-label]', copy.selectedServiceLabel);
    setText('[data-client-registration-selected-price-label]', copy.selectedPriceLabel);
    setText('[data-client-registration-client-name-label]', fields.clientName);
    setText('[data-client-registration-email-label]', fields.email);
    setText('[data-client-registration-phone-label]', fields.phone);
    setText('[data-client-registration-pet-name-label]', fields.petName);
    setText('[data-client-registration-pet-breed-label]', fields.petBreed);
    setText('[data-client-registration-pet-age-label]', fields.petAge);
    setText('[data-client-registration-pet-sex-label]', fields.petSex);
    setText('[data-client-registration-pet-tag-label]', fields.petTag);
    setText('[data-client-registration-pet-species-label]', fields.petSpecies);
    setText('[data-client-registration-notes-label]', fields.notes);
    setText('[data-client-registration-required-hint]', fields.requiredHint);
    setText('[data-client-registration-submit]', copy.submit);
    setText('[data-client-registration-cancel]', copy.cancel);
    setText('[data-client-registration-booking]', copy.continue);
    setConsent('[data-client-registration-privacy]', fields.privacy, 'datenschutz.html');
    setConsent('[data-client-registration-terms]', fields.terms, 'agb.html');

    if (registrationSex) {
      registrationSex.replaceChildren();
      [
        ['', fields.sexPlaceholder],
        ['female', fields.sexFemale],
        ['male', fields.sexMale],
        ['unknown', fields.sexUnknown],
      ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label || '';
        registrationSex.appendChild(option);
      });
    }

    if (registrationBreed) registrationBreed.value = selectedBreed?.label || '';
    if (registrationPetContext) {
      registrationPetContext.textContent = [
        selectedBreed?.label && fields.petBreed ? `${fields.petBreed}: ${selectedBreed.label}` : selectedBreed?.label,
        petTypeLabel && fields.petSpecies ? `${fields.petSpecies}: ${petTypeLabel}` : petTypeLabel,
      ].filter(Boolean).join(' · ');
    }
    if (registrationSelectedService) registrationSelectedService.textContent = context.serviceLabel || '';
    if (registrationSelectedPrice) registrationSelectedPrice.innerHTML = renderCurrencyText(context.priceText || '');
  };

  const closeRegistrationModal = () => {
    registrationModal.classList.remove('active', 'is-closing');
    registrationModal.setAttribute('aria-hidden', 'true');
    setPriceModalScrollLock(false);
  };

  const openRegistrationModal = context => {
    if (!context || !registrationForm) return;
    const showRegistrationModal = () => {
      registrationForm.hidden = false;
      registrationSuccess.hidden = true;
      registrationForm.reset();
      registrationPromotion.value = '';
      registrationService.value = context.serviceLabel || '';
      registrationPrice.value = context.priceText || '';
      registrationCategory.value = context.categoryLabel || '';
      registrationPetSpeciesValue.value = context.petSpecies?.key || 'other';
      setRegistrationText(context, context.selectedBreed, context.petSpecies?.labelKey || 'other');
      registrationModal.classList.remove('is-closing');
      registrationModal.classList.add('active');
      registrationModal.setAttribute('aria-hidden', 'false');
      setPriceModalScrollLock(true);
      window.requestAnimationFrame(() => registrationModal.querySelector('input[name="name"]')?.focus());
    };

    if (modal.classList.contains('active')) {
      closeModal();
      window.setTimeout(showRegistrationModal, 240);
      return;
    }
    showRegistrationModal();
  };

  registrationClose?.addEventListener('click', closeRegistrationModal);
  registrationCancel?.addEventListener('click', closeRegistrationModal);
  registrationModal.addEventListener('click', event => {
    if (event.target === registrationModal) closeRegistrationModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && registrationModal.classList.contains('active')) closeRegistrationModal();
  });
  registrationForm?.addEventListener('sendmail:success', event => {
    const values = event.detail?.values || {};
    const bookingForm = document.querySelector('#booking-form');
    ['name', 'email', 'phone', 'pet_name', 'pet_species', 'pet_breed', 'pet_age', 'pet_sex', 'pet_tag_number'].forEach(name => {
      const field = bookingForm?.querySelector(`[name="${name}"]`);
      if (field && values[name]) field.value = values[name];
    });
    const registrationId = event.detail?.response?.registration_id || '';
    if (registrationId) {
      const registrationIdField = bookingForm?.querySelector('[name="client_registration_id"]');
      if (registrationIdField) registrationIdField.value = registrationId;
    }
    registrationForm.hidden = true;
    registrationSuccess.hidden = false;
    registrationCompletedForSelection = true;
    if (registrationSuccessText) registrationSuccessText.textContent = event.detail?.message || '';
    registrationBooking?.focus();
  });
  registrationBooking?.addEventListener('click', () => {
    closeRegistrationModal();
    modalClose?.click();
    window.setTimeout(() => modalBooking?.click(), 280);
  });

  const getPetSpecies = (category, selectedBreed) => {
    const sourceCategoryId = category?.sourceId || category?.id;
    let key = category?.animalType || 'dog';
    if (sourceCategoryId === 'ru-cats-grooming') key = 'cat';
    else if (sourceCategoryId === 'ru-small-animals') key = 'smallAnimal';
    else if (sourceCategoryId === 'ru-important-information') key = 'other';
    else if (sourceCategoryId === ADDITIONAL_CATEGORY_ID) {
      key = selectedBreed?.index === 1 ? 'cat' : selectedBreed?.index >= 2 ? 'smallAnimal' : 'dog';
    }
    const species = selectedBreed?.metadata?.species || category?.species;
    if (species === 'rabbit') key = 'rabbit';
    else if (species === 'guinea-pig') key = 'guinea_pig';
    const registration = locale.registration || {};
    return {
      key: key === 'smallAnimal' ? 'small_animal' : key,
      labelKey: key,
      label: registration.petTypes?.[key] || registration.fields?.other || '',
    };
  };
  const catCoatLabels = {
    long: { de: 'Langhaar', en: 'Long-haired', ru: 'Длинная шерсть', uk: 'Довга шерсть' },
    short: { de: 'Kurzhaar', en: 'Short-haired', ru: 'Короткая шерсть', uk: 'Коротка шерсть' },
    special: { de: 'Rex / Drahthaar / haarlos', en: 'Rex / wire-haired / hairless', ru: 'Рексовая / жёсткая / бесшёрстная', uk: 'Рексова / жорстка / безшерста' },
    double: { de: 'Doppeltes Fell', en: 'Double coat', ru: 'Двойной тип шерсти', uk: 'Подвійний тип шерсті' },
  };
  const animalSizeLabels = {
    small: { de: 'klein', en: 'small', ru: 'маленький', uk: 'малий' },
    medium: { de: 'mittel', en: 'medium', ru: 'средний', uk: 'середній' },
    large: { de: 'groß', en: 'large', ru: 'большой', uk: 'великий' },
  };
  const weightUnit = { de: 'kg', en: 'kg', ru: 'кг', uk: 'кг' }[lang] || 'kg';
  const formatWeight = value => new Intl.NumberFormat(amountNumberLocale, { maximumFractionDigits: 2 }).format(value);
  const getBreedMetadataSummary = selectedBreed => {
    const metadata = selectedBreed?.metadata;
    if (!metadata) return '';
    const weight = metadata.weightKg?.min && metadata.weightKg?.max
      ? `${formatWeight(metadata.weightKg.min)}–${formatWeight(metadata.weightKg.max)} ${weightUnit}`
      : '';
    const parts = [
      weight && `${locale.breedWeightLabel || 'Adult weight'}: ${weight}`,
      metadata.coatType && `${locale.breedCoatLabel || 'Coat type'}: ${catCoatLabels[metadata.coatType]?.[lang] || metadata.coatType}`,
      metadata.sizeClass && `${locale.breedSizeLabel || 'Size'}: ${animalSizeLabels[metadata.sizeClass]?.[lang] || metadata.sizeClass}`,
      Number(metadata.surcharge) > 0 && `${locale.breedSurchargeLabel || 'Breed surcharge'}: +${formatExactAmount(Number(metadata.surcharge))}`,
    ].filter(Boolean);
    return parts.length ? ` · ${parts.join(', ')}` : '';
  };

  const getServiceDetails = (category, selectedServices, selectionMode = 'primary', selectedBreed = null) => {
    if (!category || !selectedServices.length) return [];
    const sourceCategoryId = category.sourceId || category.id;
    if (selectionMode === 'additional' && sourceCategoryId !== ADDITIONAL_CATEGORY_ID) {
      return getAdditionalServiceNotes(category);
    }
    if (sourceCategoryId !== ADDITIONAL_CATEGORY_ID) {
      if (selectedServices.every(service => service.key === 'puppy-intro')) {
        const puppyService = global.PriceCatalog?.build?.(lang)?.services.find(service => service.key === 'puppy-intro');
        if (puppyService) return [puppyService.note, puppyService.description].filter(Boolean);
      }
      const breedNotes = selectedBreed ? category.breedNotes?.[selectedBreed.index] : null;
      const notes = (breedNotes || category.notes || []).map(note => getText(note)).filter(Boolean);
      if (breedNotes) return notes;
      const priceRowCount = (category.priceRows || []).length;
      if (notes.length && notes.length === priceRowCount) {
        const selectedDetails = selectedServices
          .map(service => notes[service.index])
          .filter(Boolean);
        if (selectedDetails.length) return [...new Set(selectedDetails)];
      }
      return notes;
    }
    if (sourceCategoryId === ADDITIONAL_CATEGORY_ID) {
      return (category.notes || []).map(note => getText(note)).filter(Boolean);
    }
    return (category.notes || []).map(note => getText(note)).filter(Boolean);
  };

  const updateServiceConditions = (category, selectedBreed, selectedServices, priceText, selectedPrimaryServices = [], selectedAdditionalServices = [], informationMode = false) => {
    const conditions = locale.serviceConditions || {};
    const hasSelectedServices = selectedServices.length > 0;
    const showConditions = hasSelectedServices || informationMode;
    if (modalServiceConditions) {
      modalServiceConditions.hidden = !showConditions;
      modalServiceConditions.classList.toggle('price-category-modal__service-conditions--information', informationMode);
    }
    if (modalSelectionControls) modalSelectionControls.hidden = informationMode;
    if (modalSelectionHeader) modalSelectionHeader.hidden = informationMode;
    const needsConsent = Boolean(modalBooking && hasSelectedServices);
    if (modalServiceConditionsConsentWrap) modalServiceConditionsConsentWrap.hidden = !needsConsent;
    if (modalServiceConditionsConsentLabel) modalServiceConditionsConsentLabel.textContent = conditions.consentLabel || '';
    if (modalServiceConditionsConsent) modalServiceConditionsConsent.required = needsConsent;
    if (!needsConsent) resetServiceConditionsConsent();
    const serviceLabels = selectedServices.map(service => service.label).filter(Boolean);
    if (modalBooking) modalBooking.hidden = informationMode;
    if (modalServiceConditionsKicker) modalServiceConditionsKicker.textContent = informationMode
      ? locale.informationCardMetaLabel || locale.notesTitle || ''
      : conditions.priceLabel || '';
    if (modalServiceConditionsTitle) modalServiceConditionsTitle.textContent = conditions.title || '';
    if (modalServiceConditionsPrice) modalServiceConditionsPrice.innerHTML = renderCurrencyText(informationMode
      ? locale.informationCardMetaValue || locale.noPriceLabel || ''
      : priceText || locale.noPriceLabel || '');
    if (modalServiceConditionsLead) modalServiceConditionsLead.textContent = informationMode
      ? conditions.informationLead || conditions.lead || ''
      : conditions.lead || '';
    if (modalServiceConditionsBreed) modalServiceConditionsBreed.textContent = !informationMode && selectedBreed?.label
      ? `${conditions.breedLabel || locale.breedContextLabel || ''}: ${selectedBreed.label}${getBreedMetadataSummary(selectedBreed)}`
      : '';
    if (modalServiceConditionsService) modalServiceConditionsService.textContent = !informationMode
      ? `${conditions.serviceLabel || locale.servicesTitle || ''}: ${serviceLabels.join(' + ') || conditions.noService || ''}`
      : '';
    const selectionMode = modalBreedSelect?.dataset.selectionMode || 'primary';
    const primaryDetails = selectedPrimaryServices.length
      ? getServiceDetails(category, selectedPrimaryServices, selectionMode, selectedBreed)
      : [];
    const additionalDetails = selectedAdditionalServices.length
      ? getAdditionalServiceNotes(category)
      : [];
    const serviceDetails = [...new Set([...primaryDetails, ...additionalDetails])];
    if (modalServiceConditionsDetailsLabel) modalServiceConditionsDetailsLabel.textContent = locale.serviceDetailsLabel || locale.notesTitle || '';
    if (modalServiceConditionsDetailsList) {
      modalServiceConditionsDetailsList.innerHTML = serviceDetails
        .map(detail => `<li>${renderCurrencyText(detail)}</li>`)
        .join('');
    }
    if (modalServiceConditionsDetails) modalServiceConditionsDetails.hidden = !serviceDetails.length;
    if (modalServiceConditionsList) {
      modalServiceConditionsList.innerHTML = (conditions.rules || [])
        .map(condition => `<li>${renderCurrencyText(condition)}</li>`)
        .join('');
    }
    if (modalBooking) modalBooking.textContent = isPriceBookingFlow ? flowCopy.next : conditions.registerLabel || locale.registration?.title || '';
  };

  const getCheckedServiceIds = container => new Set(
    Array.from(container?.querySelectorAll('input[type="checkbox"]:checked') || []).map(input => input.value)
  );

  const getSelectedServices = (services, container) => {
    const selectedIds = getCheckedServiceIds(container);
    return services.filter(service => selectedIds.has(service.id));
  };

  const NAIL_TRIM_SERVICE_INDEXES = new Set([0]);

  const getDentalWeight = () => {
    const normalized = String(modalDentalWeightInput?.value || '').replace(',', '.');
    const value = Number.parseFloat(normalized);
    return Number.isFinite(value) && value > 0 ? value : null;
  };

  const syncDentalEligibility = additionalServices => {
    const dentalService = additionalServices.find(isDentalService);
    const dentalInput = dentalService && modalAdditionalServiceOptions
      ? Array.from(modalAdditionalServiceOptions.querySelectorAll('input[type="checkbox"]'))
        .find(input => input.value === dentalService.id)
      : null;
    const dentalOption = dentalInput?.closest('.price-category-modal__service-option');
    const dentalSelected = Boolean(dentalInput?.checked);
    const weight = dentalSelected ? getDentalWeight() : null;
    const eligible = dentalSelected && weight !== null && weight <= DENTAL_MAX_WEIGHT_KG;

    if (modalDentalWeight) modalDentalWeight.hidden = !dentalSelected;
    if (modalDentalWeightInput) {
      modalDentalWeightInput.disabled = !dentalSelected;
      modalDentalWeightInput.required = dentalSelected;
      modalDentalWeightInput.setAttribute('aria-required', String(dentalSelected));
      if (dentalSelected) {
        modalDentalWeightInput.setAttribute('aria-invalid', String(!eligible));
      } else {
        modalDentalWeightInput.removeAttribute('aria-invalid');
      }
    }
    if (modalDentalWeightStatus) {
      modalDentalWeightStatus.textContent = !dentalSelected
        ? ''
        : weight === null
          ? locale.dentalWeightRequired || ''
          : eligible
            ? locale.dentalWeightEligible || ''
            : locale.dentalWeightTooHigh || '';
      if (dentalSelected) {
        modalDentalWeightStatus.dataset.state = weight === null ? 'required' : eligible ? 'eligible' : 'ineligible';
      } else {
        modalDentalWeightStatus.removeAttribute('data-state');
      }
    }

    if (dentalInput) {
      dentalInput.disabled = false;
    }
    dentalOption?.classList.remove('is-disabled');
    dentalOption?.removeAttribute('aria-disabled');
    return !dentalSelected || eligible;
  };

  const syncIncludedAdditionalServices = (additionalServices, selectedPrimaryServices) => {
    if (!modalAdditionalServiceOptions) return;
    const nailsIncluded = selectedPrimaryServices.some(service => service.includesNailTrim);
    const fullCareSelected = selectedPrimaryServices.some(service => service.key === 'full-groom');
    if (modalAdditionalServiceHint) {
      modalAdditionalServiceHint.textContent = fullCareSelected
        ? locale.fullCareIncludedHint || locale.additionalServicesHint || ''
        : locale.additionalServicesHint || '';
    }
    const additionalServiceById = new Map(additionalServices.map(service => [service.id, service]));

    modalAdditionalServiceOptions.querySelectorAll('label.price-category-modal__service-option').forEach(option => {
      const input = option.querySelector('input[type="checkbox"]');
      const service = additionalServiceById.get(input?.value);
      if (!service) return;
      const shouldHide = (nailsIncluded && NAIL_TRIM_SERVICE_INDEXES.has(service.index))
        || (fullCareSelected && [4, DESHEDDING_ADDITIONAL_SERVICE_INDEX].includes(service.index));
      option.hidden = shouldHide;
      input.disabled = shouldHide;
      if (shouldHide && input.checked) input.checked = false;
    });
  };

  const updateModalQuote = (category, primaryServices, additionalServices = []) => {
    if (!bookingCatalog || !modalBreedSelect || !modalSelectedPrice) return;
    const sourceCategoryId = category.sourceId || category.id;
    const selectedBreed = bookingCatalog.getBreed(modalBreedSelect.value);
    const selectedPrimaryServices = getSelectedServices(primaryServices, modalServiceOptions);
    syncIncludedAdditionalServices(additionalServices, selectedPrimaryServices);
    const dentalWeightValid = syncDentalEligibility(additionalServices);
    const selectedAdditionalServices = getSelectedServices(additionalServices, modalAdditionalServiceOptions);
    const {
      selectedServices,
      hasRequestPrice,
      subtotalAmount,
      dentalBaseAmount,
      dentalDiscountAmount,
      surchargeAmount,
      totalAmount,
    } = calculateQuoteAmounts({
      selectedPrimaryServices,
      selectedAdditionalServices,
      dentalWeightValid,
      breedSurcharge: category.animalType === 'cat' || sourceCategoryId === 'ru-cats-grooming'
        ? Number(selectedBreed?.metadata?.surcharge) || 0
        : 0,
    });
    const priceText = !selectedServices.length
      ? locale.chooseServiceLabel || locale.selectServicesLabel || 'Choose a service'
      : hasRequestPrice
        ? locale.priceOnRequestLabel || locale.noPriceLabel
        : selectedServices.length === 1 && !surchargeAmount
          ? selectedServices[0].price
          : formatFromAmount(totalAmount);

    if (modalSelectedPrice) {
      const hasNumericTotal = Boolean(selectedServices.length && !hasRequestPrice);
      const totalLabel = hasNumericTotal
        ? locale.totalFromLabel || locale.selectedPriceLabel || 'Total from'
        : locale.selectedPriceLabel || locale.calculationLabel || 'Price';
      const totalValue = hasNumericTotal ? formatExactAmount(totalAmount) : priceText;
      modalSelectedPrice.innerHTML = `<span class="price-category-modal__selection-price-label">${escapeHtml(totalLabel)}</span><strong>${renderCurrencyText(totalValue)}</strong>`;
      modalSelectedPrice.dataset.totalAmount = hasNumericTotal ? String(totalAmount) : '';
    }
    if (modalBreakdown) {
      const serviceRows = selectedServices
        .map(service => `<li class="price-category-modal__breakdown-service"><span>${escapeHtml(service.label)}</span><strong>${renderCurrencyText(service.price || locale.priceOnRequestLabel || locale.noPriceLabel)}</strong></li>`)
        .join('');
      const subtotalRow = selectedServices.length > 1 && !hasRequestPrice
        ? `<li class="price-category-modal__breakdown-subtotal" data-price-subtotal-amount="${escapeHtml(subtotalAmount)}"><span>${escapeHtml(locale.subtotalBeforeDiscountLabel || 'Subtotal before discount')}</span><strong>${renderCurrencyText(formatFromAmount(subtotalAmount))}</strong></li>`
        : '';
      const discountRow = dentalDiscountAmount > 0
        ? `<li class="price-category-modal__breakdown-discount" data-price-discount-base="${escapeHtml(dentalBaseAmount)}" data-price-discount-rate="${DENTAL_GROOMING_DISCOUNT_RATE}" data-price-discount-amount="${escapeHtml(dentalDiscountAmount)}"><span><span>${escapeHtml(locale.dentalDiscountLabel || '30% dental discount')}</span><small class="price-category-modal__breakdown-formula">${renderCurrencyText(`${formatExactAmount(dentalBaseAmount)} × ${DENTAL_GROOMING_DISCOUNT_RATE * 100}% = ${formatExactAmount(dentalDiscountAmount)}`)}</small></span><strong>−${renderCurrencyText(formatExactAmount(dentalDiscountAmount))}</strong></li>`
        : '';
      const surchargeRow = surchargeAmount > 0
        ? `<li class="price-category-modal__breakdown-surcharge" data-price-surcharge-amount="${escapeHtml(surchargeAmount)}"><span>${escapeHtml(locale.breedSurchargeLabel || 'Breed surcharge')}</span><strong>+${renderCurrencyText(formatExactAmount(surchargeAmount))}</strong></li>`
        : '';
      modalBreakdown.innerHTML = `${serviceRows}${subtotalRow}${discountRow}${surchargeRow}`;
    }
    if (modalCalculationNote) {
      const calculationNotes = [
        dentalDiscountAmount > 0 ? locale.dentalDiscountTerms : '',
        surchargeAmount > 0 ? locale.breedSurchargeLabel : '',
        locale.calculationNote,
      ].filter(Boolean);
      modalCalculationNote.textContent = calculationNotes.join(' ');
      modalCalculationNote.hidden = !calculationNotes.length;
    }
    updateServiceConditions(category, selectedBreed, selectedServices, priceText, selectedPrimaryServices, selectedAdditionalServices);
    if (!modalBooking) return;

    const firstService = selectedServices[0];
    const selectionSignature = `${category.id}|${modalBreedSelect.value}|${selectedServices.map(service => service.id).join(',')}`;
    if (selectionSignature !== registrationSelectionSignature) {
      registrationSelectionSignature = selectionSignature;
      registrationCompletedForSelection = false;
      resetServiceConditionsConsent();
    }
    modalBooking.classList.add('online-order-btn');
    modalBooking.textContent = isPriceBookingFlow ? flowCopy.next : locale.bookSelectionLabel || locale.bookingLabel;
    modalBooking.dataset.bookingCategory = sourceCategoryId;
    modalBooking.dataset.bookingBreed = selectedBreed?.id || modalBreedSelect.value;
    modalBooking.dataset.bookingService = firstService?.id || '';
    modalBooking.dataset.bookingServices = selectedServices.map(service => service.id).join(',');
    modalBooking.dataset.bookingServiceLabel = selectedServices.map(service => service.label).join(' + ');
    modalBooking.dataset.bookingPrice = priceText;
    modalBooking.dataset.bookingPromotionKey = dentalDiscountAmount > 0 ? 'ultrasonic-dental-grooming-30' : '';
    modalBooking.dataset.bookingPromotionLabel = dentalDiscountAmount > 0 ? locale.dentalDiscountLabel || '' : '';
    modalBooking.dataset.bookingPromotionPrice = dentalDiscountAmount > 0 ? `−${formatExactAmount(dentalDiscountAmount)}` : '';
    modalBooking.dataset.bookingDentalWeightValid = String(dentalWeightValid);
    modalBooking.dataset.bookingPetSpecies = getPetSpecies(category, selectedBreed).key;
    const hasConsent = Boolean(modalServiceConditionsConsent?.checked);
    modalBooking.setAttribute('aria-disabled', String(!selectedServices.length || !dentalWeightValid || !hasConsent));
    modalBooking.tabIndex = selectedServices.length ? 0 : -1;
    modalBooking.classList.toggle('is-disabled', !selectedServices.length);
  };

  const renderServiceOptions = (container, services, {
    category,
    idPrefix,
    preferredServiceId = '',
    defaultFirst = false,
    allowMultiple = false,
    onChange,
  }) => {
    if (!container) return;
    container.replaceChildren();
    services.forEach((service, index) => {
      const id = `${idPrefix}-${category.id}-${service.index}`;
      const label = document.createElement('label');
      label.className = 'price-category-modal__service-option';
      label.dataset.serviceIndex = String(service.index);
      const isChecked = preferredServiceId ? service.id === preferredServiceId : defaultFirst && index === 0;
      label.innerHTML = `
        <input type="checkbox" id="${escapeHtml(id)}" value="${escapeHtml(service.id)}" ${isChecked ? 'checked' : ''} />
        <span class="price-category-modal__service-option-check" aria-hidden="true"></span>
        <span class="price-category-modal__service-option-name"><span>${renderCurrencyText(service.label)}</span></span>
        <strong>${renderCurrencyText(service.price || locale.priceOnRequestLabel || locale.noPriceLabel)}</strong>`;
      const input = label.querySelector('input');
      input?.addEventListener('change', () => {
        if (!allowMultiple && input.checked) {
          container.querySelectorAll('input[type="checkbox"]').forEach(other => {
            if (other !== input) other.checked = false;
          });
        }
        onChange?.();
      });
      container.appendChild(label);
    });
  };

  const syncModalBreedPhoto = () => {
    if (!modalBreedPhoto || !modalBreedPhotoImage || !modalBreedSelect) return;
    const selectedOption = modalBreedSelect.selectedOptions?.[0];
    const photo = getAnimalPhotoEntry(selectedOption?.dataset.priceBreedPhotoKey || '');
    if (!selectedOption || !photo) {
      modalBreedPhoto.hidden = true;
      modalSelectionHeader?.classList.remove('has-breed-photo');
      modalBreedPhotoImage.removeAttribute('src');
      return;
    }

    const breedName = selectedOption.textContent?.trim() || '';
    modalBreedPhotoName.textContent = breedName;
    const attribution = getPhotoAttribution(photo);
    modalBreedPhotoCredit.textContent = photo.generated
      ? attribution
      : `${breedPhotoCopy.creditLabel}: ${attribution}`;
    modalBreedPhotoImage.alt = breedName;
    modalBreedPhotoImage.src = photo.src;

    const sourceUrl = photo.sourceUrl || photo.licenseUrl || '';
    if (modalBreedPhotoSource) {
      const hasSourceUrl = /^https:\/\//i.test(sourceUrl);
      modalBreedPhotoSource.hidden = !hasSourceUrl;
      if (hasSourceUrl) modalBreedPhotoSource.href = sourceUrl;
      else modalBreedPhotoSource.removeAttribute('href');
    }
    modalBreedPhoto.hidden = false;
    modalSelectionHeader?.classList.add('has-breed-photo');
  };

  modalBreedPhotoImage?.addEventListener('error', () => {
    modalBreedPhoto.hidden = true;
    modalSelectionHeader?.classList.remove('has-breed-photo');
    modalBreedPhotoImage.removeAttribute('src');
  });

  const updateModalBookingSelection = (category, preferredBreedIndex = null, preferredServiceIndex = null, selectionMode = 'primary') => {
    if (!bookingCatalog || !modalBreedSelect || !modalServiceOptions || !modalSelectedPrice) return;
    const sourceCategoryId = category.sourceId || category.id;
    const bookingCategory = bookingCatalog.getCategory(sourceCategoryId);
    if (!bookingCategory) return;
    modalSelection.querySelector('[data-price-modal-breed-label]').textContent =
      sourceCategoryId === ADDITIONAL_CATEGORY_ID || sourceCategoryId === 'ru-small-animals'
        ? flowCopy.species
        : locale.breedSelectLabel || 'Choose breed';
    const isAdditionalSelection = selectionMode === 'additional';
    const resolvedPreferredBreedIndex = Number.isInteger(preferredBreedIndex)
      ? preferredBreedIndex
      : bookingCategory.source.breedServiceRows && Number.isInteger(preferredServiceIndex)
        ? bookingCategory.breeds.find(breed => bookingCatalog.getServices(sourceCategoryId, breed.id)
          .some(service => service.index === preferredServiceIndex))?.index ?? null
      : sourceCategoryId === 'ru-short-coat' && Number.isInteger(preferredServiceIndex)
        ? bookingCategory.breeds.find(breed => breed.serviceIndex === preferredServiceIndex)?.index ?? 0
        : null;

    if (modalBreedSelect.dataset.categoryId !== category.id) {
      modalBreedSelect.replaceChildren();
      modalBreedSelect.dataset.categoryId = category.id;
      const breedIndexes = new Set(category.breedIndexes || bookingCategory.breeds.map(breed => breed.index));
      bookingCategory.breeds.filter(breed => breedIndexes.has(breed.index)).forEach(breed => {
        const option = document.createElement('option');
        option.value = breed.id;
        option.textContent = breed.label;
        const photo = getAnimalPhotoRecord(category, breed.label, breed.index, breed.index);
        if (photo) option.dataset.priceBreedPhotoKey = photo.key;
        modalBreedSelect.appendChild(option);
      });
    }

    if (Number.isInteger(resolvedPreferredBreedIndex)) {
      const preferredBreedId = `${sourceCategoryId}:breed:${resolvedPreferredBreedIndex}`;
      if (Array.from(modalBreedSelect.options).some(option => option.value === preferredBreedId)) {
        modalBreedSelect.value = preferredBreedId;
      }
    }
    window.refreshSiteSelect?.(modalBreedSelect);
    syncModalBreedPhoto();

    const serviceIndexes = new Set(category.priceIndexes || bookingCategory.services.map(service => service.index));
    const primaryServices = isAdditionalSelection
      ? []
      : sourceCategoryId === ADDITIONAL_CATEGORY_ID
        ? getAdditionalServices(category)
        : bookingCatalog
          .getServices(sourceCategoryId, modalBreedSelect.value)
          .filter(service => serviceIndexes.has(service.index));
    const additionalServices = isAdditionalSelection || sourceCategoryId !== ADDITIONAL_CATEGORY_ID
      ? getAdditionalServices(category)
      : [];
    const allowMultiplePrimary = isAdditionalSelection || sourceCategoryId === ADDITIONAL_CATEGORY_ID;
    const preferredServiceId = Number.isInteger(preferredServiceIndex)
      ? `${isAdditionalSelection ? ADDITIONAL_CATEGORY_ID : sourceCategoryId}:service:${preferredServiceIndex}`
      : '';
    state.primaryServices = primaryServices;
    state.additionalServices = additionalServices;

    if (modalSummary) {
      modalSummary.textContent = `${getText(category.summary)}${isAdditionalSelection ? ` — ${locale.additionalServicesLabel || ''}` : ''}`;
    }
    if (modalServiceLegend) {
      modalServiceLegend.textContent = locale.selectServicesLabel || locale.serviceSelectLabel || 'Choose a service';
    }
    if (modalServiceHint) {
      modalServiceHint.textContent = allowMultiplePrimary
        ? locale.multipleServicesHint || ''
        : locale.singleServiceHint || '';
    }
    if (modalAdditionalServiceLegend) {
      modalAdditionalServiceLegend.textContent = locale.selectAdditionalServicesLabel || locale.additionalServicesLabel || 'Choose additional services';
    }
    if (modalAdditionalServiceHint) {
      modalAdditionalServiceHint.textContent = locale.additionalServicesHint || locale.multipleServicesHint || '';
    }
    if (modalServiceFieldset) modalServiceFieldset.hidden = isAdditionalSelection || !primaryServices.length;
    if (modalAdditionalServiceFieldset) modalAdditionalServiceFieldset.hidden = !additionalServices.length;

    renderServiceOptions(modalServiceOptions, primaryServices, {
      category,
      idPrefix: 'price-modal-service',
      preferredServiceId: isAdditionalSelection ? '' : preferredServiceId,
      defaultFirst: false,
      allowMultiple: allowMultiplePrimary,
      onChange: () => updateModalQuote(category, primaryServices, additionalServices),
    });
    renderServiceOptions(modalAdditionalServiceOptions, additionalServices, {
      category,
      idPrefix: 'price-modal-additional-service',
      preferredServiceId: isAdditionalSelection ? preferredServiceId : '',
      defaultFirst: false,
      allowMultiple: true,
      onChange: () => updateModalQuote(category, primaryServices, additionalServices),
    });

    updateModalQuote(category, primaryServices, additionalServices);
  };

  modalBreedSelect?.addEventListener('change', () => {
    const category = categoryViews.find(item => item.id === modalBreedSelect.dataset.categoryId);
    const selectionMode = modalBreedSelect.dataset.selectionMode || 'primary';
    if (category) {
      updateModalBookingSelection(
        category,
        null,
        null,
        selectionMode
      );
    }
  });

  const bookingHref = catalog.bookingHref?.[lang] || 'onlayn-bronirovanie.html';
  if (modalBooking instanceof HTMLElement && modalBooking.tagName === 'A') {
    modalBooking.href = bookingHref;
  }
  if (modalKicker) modalKicker.textContent = modalCopy.title;
  if (modalClose) modalClose.setAttribute('aria-label', modalCopy.closeLabel);

  const state = {
    activeCategory: null,
    lastFocus: null,
    primaryServices: [],
    additionalServices: [],
  };

  modalDentalWeightInput?.addEventListener('input', () => {
    if (!state.activeCategory) return;
    updateModalQuote(state.activeCategory, state.primaryServices, state.additionalServices);
  });

  const getCurrentRegistrationContext = () => {
    const category = state.activeCategory;
    if (!category || !bookingCatalog || !modalBreedSelect) return null;
    const sourceCategoryId = category.sourceId || category.id;
    const selectedBreed = bookingCatalog.getBreed(modalBreedSelect.value);
    const selectionMode = modalBreedSelect.dataset.selectionMode || 'primary';
    const bookingCategory = bookingCatalog.getCategory(sourceCategoryId);
    if (!bookingCategory) return null;
    const serviceIndexes = new Set(category.priceIndexes || bookingCategory.services.map(service => service.index));
    const primaryServices = selectionMode === 'additional'
      ? []
      : bookingCatalog.getServices(sourceCategoryId, modalBreedSelect.value).filter(service => serviceIndexes.has(service.index));
    const additionalServices = selectionMode === 'additional' || sourceCategoryId !== ADDITIONAL_CATEGORY_ID
      ? getAdditionalServices(category, selectedBreed)
      : [];
    const selectedPrimaryServices = getSelectedServices(primaryServices, modalServiceOptions);
    const selectedAdditionalServices = getSelectedServices(additionalServices, modalAdditionalServiceOptions);
    const selectedServices = [...selectedPrimaryServices, ...selectedAdditionalServices];
    const priceText = modalBooking?.dataset.bookingPrice || locale.noPriceLabel || '';
    return {
      categoryLabel: getText(category.title),
      serviceLabel: selectedServices.map(service => service.label).join(' + '),
      priceText,
      selectedBreed,
      petSpecies: getPetSpecies(category, selectedBreed),
    };
  };

  const closeModal = () => {
    if (isPriceBookingFlow) {
      window.dispatchEvent(new Event('price:close-request'));
      return;
    }
    if (!modal.classList.contains('active')) return;
    modal.classList.add('is-closing');
    window.setTimeout(() => {
      modal.classList.remove('active', 'is-closing');
      modal.setAttribute('aria-hidden', 'true');
      setPriceModalScrollLock(false);
      state.lastFocus?.focus?.();
    }, 220);
  };

  const openModal = (category, preferredBreedIndex = null, preferredServiceIndex = null, selectionMode = 'primary') => {
    if (!category) return;
    registrationCompletedForSelection = false;
    if (modalDentalWeightInput) modalDentalWeightInput.value = '';
    state.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.querySelectorAll('.is-price-selected').forEach(element => element.classList.remove('is-price-selected'));
    const selectedCard = state.lastFocus?.closest('.price-card');
    selectedCard?.classList.add('is-price-selected');
    state.lastFocus?.closest('.price-card__service-option')?.classList.add('is-price-selected');
    state.activeCategory = category;
    const isAdditionalSelection = selectionMode === 'additional';
    const isInformationSelection = selectionMode === 'information';
    const additionalServicesLabel = locale.additionalServicesLabel || locale.sizeGroupTitles?.additional || 'Additional services';

    modalTitle.textContent = isAdditionalSelection
      ? `${category.modalTitle || getText(category.title)} — ${additionalServicesLabel}`
      : category.modalTitle || getText(category.title);
    modalSummary.textContent = getText(category.summary);
    modalKicker.textContent = modalCopy.title;

    modalBreedSelect.dataset.selectionMode = selectionMode;
    modalBreedSelect.dataset.promotionKey = '';
    modalBreedSelect.dataset.promotionServiceIndex = '';
    modal.classList.remove('price-category-modal--promotion');
    if (isInformationSelection) {
      updateServiceConditions(category, null, [], locale.informationCardMetaValue || locale.noPriceLabel || '', [], [], true);
    } else {
      updateModalBookingSelection(category, preferredBreedIndex, preferredServiceIndex, selectionMode);
    }

    if (isPriceBookingFlow) {
      window.dispatchEvent(new CustomEvent('price:selection-open', { detail: { trigger: state.lastFocus } }));
      return;
    }
    modal.classList.remove('is-closing');
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    if (modalContent) modalContent.scrollTop = 0;
    setPriceModalScrollLock(true);

    window.requestAnimationFrame(() => {
      modalClose?.focus?.();
    });
  };

  window.HundesalonNavPill?.scan?.(heroRoot);
  const getCategoryActions = () => Array.from(document.querySelectorAll('[data-price-section-action]'));
  const heroCategoryActions = Array.from(heroRoot.querySelectorAll('[data-price-section-action]'));
  const searchInput = heroRoot.querySelector('[data-price-breed-search-input]');
  const searchClear = heroRoot.querySelector('[data-price-breed-search-clear]');
  const searchSuggestions = heroRoot.querySelector('[data-price-breed-search-suggestions]');
  const searchSuggestionsList = heroRoot.querySelector('[data-price-breed-search-suggestions-list]');
  const searchStatus = heroRoot.querySelector('[data-price-breed-search-status]');
  const searchFilterSelects = Array.from(heroRoot.querySelectorAll('[data-price-search-filter]'));
  const searchResultCount = heroRoot.querySelector('[data-price-search-result-count]');
  const searchReset = heroRoot.querySelector('[data-price-search-reset]');
  const SEARCH_MIN_CHARS = 2;
  const searchFilterState = { animal: 'all', weight: 'all', coat: 'all', sort: 'default' };

  const normalizeSearch = value => String(value || '')
    .toLocaleLowerCase(lang)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const normalizeBreedTokens = value => normalizeSearch(value).split(/[\s/–—-]+/u).filter(Boolean);
  const breedSearchCollator = new Intl.Collator(lang, { sensitivity: 'base', numeric: true });
  const getBreedSearchTokens = label => {
    const aliases = locale.breedSearchAliases?.[label] || [];
    return [...new Set([label, ...aliases].flatMap(normalizeBreedTokens))];
  };

  const getSearchAnimalType = category => {
    if (category.animalType === 'dog' || ['small', 'medium', 'large', 'giant'].includes(category.groupKey)) return 'dog';
    if (category.animalType === 'cat' || category.groupKey === 'cats') return 'cat';
    if (category.animalType === 'smallAnimal' || category.groupKey === 'smallAnimals') return 'smallAnimals';
    return 'other';
  };
  const getBreedSearchContext = category => {
    const aliases = ({
      ru: {
        dog: 'собака|собаки|собак|пёс|пес|псы', cat: 'кошка|кошки|кошек|кот|коты',
        smallAnimals: 'мелкие животные|маленькие животные', rabbit: 'кролик|кролики|кроликов',
        'guinea-pig': 'морская свинка|морские свинки|свинка|свинки',
      },
      uk: {
        dog: 'собака|собаки|собак|пес|пси', cat: 'кішка|кішки|кіт|коти|котів',
        smallAnimals: 'дрібні тварини|маленькі тварини', rabbit: 'кролик|кролики|кролів',
        'guinea-pig': 'морська свинка|морські свинки|свинка|свинки',
      },
      de: {
        dog: 'Hund|Hunde|Hunderasse|Hunderassen', cat: 'Katze|Katzen|Katzenrasse|Katzenrassen',
        smallAnimals: 'Kleintier|Kleintiere', rabbit: 'Kaninchen|Zwergkaninchen',
        'guinea-pig': 'Meerschweinchen',
      },
      en: {
        dog: 'dog|dogs|dog breed|dog breeds', cat: 'cat|cats|cat breed|cat breeds',
        smallAnimals: 'small animal|small animals|small pet|small pets', rabbit: 'rabbit|rabbits|bunny|bunnies',
        'guinea-pig': 'guinea pig|guinea pigs|cavy|cavies',
      },
    })[lang] || {};
    const animalType = getSearchAnimalType(category);
    return [...new Set([
      aliases[animalType], aliases[category.species],
      animalType === 'smallAnimals' ? getText(category.title) : '',
    ].filter(Boolean).flatMap(value => value.split('|')).map(normalizeSearch))];
  };
  const dogWeightRanges = {
    small: { min: 0, max: 5.99, value: 3 },
    medium: { min: 6, max: 14.99, value: 10.5 },
    large: { min: 15, max: 29.99, value: 22.5 },
    giant: { min: 30, max: 60, value: 30 },
  };
  const getWeightBands = (min, max) => {
    const bands = [];
    if (min < 6) bands.push('small');
    if (max >= 6 && min < 15) bands.push('medium');
    if (max >= 15 && min < 30) bands.push('large');
    if (max >= 30) bands.push('giant');
    return bands;
  };
  const getBreedWeightProfile = (category, filteredIndex, sourceIndex, animalType) => {
    if (animalType === 'dog' && dogWeightRanges[category.groupKey]) {
      const range = dogWeightRanges[category.groupKey];
      return { ...range, bands: [category.groupKey] };
    }
    if (animalType === 'smallAnimals') {
      return { min: 0, max: 5.99, value: 2, bands: ['small'] };
    }

    const metadata = category.breedMetadata?.[lang]?.[sourceIndex]
      || category.breedMetadata?.[lang]?.[filteredIndex]
      || null;
    const min = Number(metadata?.weightKg?.min);
    const max = Number(metadata?.weightKg?.max);
    if (Number.isFinite(min) && Number.isFinite(max)) {
      return { min, max, value: (min + max) / 2, bands: getWeightBands(min, max) };
    }
    return { min: null, max: null, value: Number.POSITIVE_INFINITY, bands: [] };
  };
  const matchesSearchFilters = match => {
    if (searchFilterState.animal !== 'all' && match.animalType !== searchFilterState.animal) return false;
    if (searchFilterState.weight !== 'all' && !match.weightBands.includes(searchFilterState.weight)) return false;
    if (searchFilterState.coat !== 'all' && match.coat !== searchFilterState.coat) return false;
    return true;
  };
  const hasActiveSearchFilters = () => searchFilterState.animal !== 'all'
    || searchFilterState.weight !== 'all'
    || searchFilterState.coat !== 'all'
    || searchFilterState.sort !== 'default';

  const breedSearchMatches = categoryViews
    .filter(category => getSearchAnimalType(category) !== 'other')
    .flatMap(category => {
      const animalType = getSearchAnimalType(category);
      const contextLabels = getBreedSearchContext(category);
      const contextTokens = [...new Set(contextLabels.flatMap(normalizeBreedTokens))];
      return (category.breeds?.[lang] || category.breeds?.en || []).map((label, index) => {
        const breedIndex = category.breedIndexes?.[index] ?? index;
        let photo;
        const weight = getBreedWeightProfile(category, index, breedIndex, animalType);
        return {
          id: `${category.id}:${breedIndex}`,
          label,
          normalizedTokens: getBreedSearchTokens(label),
          contextLabels,
          contextTokens,
          categoryId: category.id,
          breedIndex,
          categoryLabel: getText(category.title),
          sectionLabel: locale.sizeGroupTitles?.[category.groupKey] || locale.servicesTitle,
          animalType,
          weightBands: weight.bands,
          weightValue: weight.value,
          coat: category.coatType || '',
          getPhoto() {
            if (photo === undefined) photo = getAnimalPhotoRecord(category, label, index, breedIndex);
            return photo;
          },
        };
      });
    });
  const breedSearchMatchById = new Map(breedSearchMatches.map(match => [match.id, match]));

  const compareBreedMatches = (left, right) => {
    if (searchFilterState.sort === 'weight-asc' || searchFilterState.sort === 'weight-desc') {
      const direction = searchFilterState.sort === 'weight-desc' ? -1 : 1;
      const leftWeight = Number.isFinite(left.weightValue) ? left.weightValue : Number.MAX_SAFE_INTEGER;
      const rightWeight = Number.isFinite(right.weightValue) ? right.weightValue : Number.MAX_SAFE_INTEGER;
      return direction * (leftWeight - rightWeight)
        || breedSearchCollator.compare(left.label, right.label)
        || left.id.localeCompare(right.id);
    }
    return left.id.localeCompare(right.id);
  };
  const sortBreedMatches = matches => {
    if (searchFilterState.sort === 'default') return matches;
    return [...matches].sort(compareBreedMatches);
  };

  const findBreedMatches = query => {
    const normalizedQuery = normalizeSearch(query);
    if (normalizedQuery.length < SEARCH_MIN_CHARS) {
      return sortBreedMatches(breedSearchMatches.filter(matchesSearchFilters));
    }
    const queryTokens = normalizeBreedTokens(query);
    const exactSpeciesMatches = breedSearchMatches.filter(match => match.contextLabels.includes(normalizedQuery));
    const scoreTokens = tokens => queryTokens.map(queryToken =>
      Math.min(...tokens.map(token => getBreedTokenScore(token, queryToken)))
    );
    const contextScoreCache = new Map();
    const scoredMatches = (exactSpeciesMatches.length ? exactSpeciesMatches : breedSearchMatches)
      .map(match => {
        const breedScores = scoreTokens(match.normalizedTokens);
        const breedScore = breedScores.reduce((total, score) => total + score, 0);
        const contextOnly = !Number.isFinite(breedScore);
        let score = breedScore;
        if (contextOnly) {
          const contextKey = match.contextTokens.join('|');
          if (!contextScoreCache.has(contextKey)) contextScoreCache.set(contextKey, scoreTokens(match.contextTokens));
          const contextScores = contextScoreCache.get(contextKey);
          score = breedScores.reduce((total, breedTokenScore, index) =>
            total + Math.min(breedTokenScore, contextScores[index]), 0);
        }
        return {
          match,
          contextOnly,
          score,
        };
      })
      .filter(result => Number.isFinite(result.score));
    if (searchFilterState.sort === 'default') {
      scoredMatches.sort((left, right) =>
        Number(left.contextOnly) - Number(right.contextOnly)
        || left.score - right.score
        || breedSearchCollator.compare(left.match.label, right.match.label)
        || left.match.id.localeCompare(right.match.id)
      );
    } else {
      scoredMatches.sort((left, right) => compareBreedMatches(left.match, right.match));
    }
    return scoredMatches.map(result => result.match).filter(matchesSearchFilters);
  };
  const getCategoryWeightValue = categoryId => {
    const weights = breedSearchMatches
      .filter(match => match.categoryId === categoryId && Number.isFinite(match.weightValue))
      .map(match => match.weightValue);
    return weights.length ? weights.reduce((sum, value) => sum + value, 0) / weights.length : Number.POSITIVE_INFINITY;
  };
  const sortCategoryViews = views => {
    if (searchFilterState.sort === 'default') return views;
    const sorted = [...views];
    sorted.sort((left, right) => {
      const leftTitle = getText(left.title);
      const rightTitle = getText(right.title);
      const direction = searchFilterState.sort === 'weight-desc' ? -1 : 1;
      const leftWeight = getCategoryWeightValue(left.id);
      const rightWeight = getCategoryWeightValue(right.id);
      return direction * (leftWeight - rightWeight) || breedSearchCollator.compare(leftTitle, rightTitle);
    });
    return sorted;
  };

  let activeSuggestionIndex = -1;
  const closeBreedSuggestions = () => {
    if (searchSuggestions) searchSuggestions.hidden = true;
    searchInput?.setAttribute('aria-expanded', 'false');
    searchInput?.removeAttribute('aria-activedescendant');
    activeSuggestionIndex = -1;
    searchSuggestionsList?.querySelectorAll('[data-price-breed-result]')
      .forEach(option => option.setAttribute('aria-selected', 'false'));
  };

  const getBreedSuggestionOptions = () => Array.from(
    searchSuggestionsList?.querySelectorAll('[data-price-breed-result]') || []
  );
  const setActiveBreedSuggestion = index => {
    const options = getBreedSuggestionOptions();
    if (!options.length) {
      activeSuggestionIndex = -1;
      searchInput?.removeAttribute('aria-activedescendant');
      return;
    }
    activeSuggestionIndex = (index + options.length) % options.length;
    options.forEach((option, optionIndex) => {
      const selected = optionIndex === activeSuggestionIndex;
      option.setAttribute('aria-selected', String(selected));
      if (selected) option.scrollIntoView({ block: 'nearest' });
    });
    searchInput?.setAttribute('aria-activedescendant', options[activeSuggestionIndex].id);
  };

  const renderBreedSuggestions = (query, providedMatches) => {
    const normalizedQuery = normalizeSearch(query);
    const matches = providedMatches || findBreedMatches(query);
    const hasSuggestions = normalizedQuery.length >= SEARCH_MIN_CHARS && matches.length > 0;
    const visibleMatches = hasSuggestions ? matches.slice(0, 48) : [];
    const suggestionsTitle = searchSuggestions?.querySelector('[data-price-breed-search-suggestions-title]');
    if (suggestionsTitle) {
      const limitedCopy = ({
        ru: `Показаны ${visibleMatches.length} из ${matches.length}; уточните запрос`,
        uk: `Показано ${visibleMatches.length} із ${matches.length}; уточніть запит`,
        de: `${visibleMatches.length} von ${matches.length} angezeigt; bitte Suche eingrenzen`,
        en: `Showing ${visibleMatches.length} of ${matches.length}; refine your search`,
      })[lang];
      suggestionsTitle.textContent = hasSuggestions && matches.length > visibleMatches.length
        ? limitedCopy
        : locale.searchSuggestionsLabel || 'Possible breeds';
    }
    activeSuggestionIndex = -1;
    searchInput?.removeAttribute('aria-activedescendant');
    if (searchSuggestionsList) {
      searchSuggestionsList.innerHTML = visibleMatches
        .map(
          (match, index) => `
            <li class="price-breed-search__suggestion-item">
              <button type="button" class="price-breed-search__suggestion" id="price-breed-search-option-${index}" role="option" aria-selected="false" tabindex="-1" data-price-breed-result data-price-breed-result-category="${escapeHtml(match.categoryId)}" data-price-breed-result-index="${escapeHtml(match.breedIndex)}">
                ${renderAnimalPhotoThumbnail(match.getPhoto(), 'price-breed-search__suggestion-media')}
                <span class="price-breed-search__suggestion-copy">
                  <span class="price-breed-search__suggestion-name">${escapeHtml(match.label)}</span>
                  <span class="price-breed-search__suggestion-category">${escapeHtml(match.sectionLabel)} · ${escapeHtml(match.categoryLabel)}</span>
                </span>
              </button>
            </li>`
        )
        .join('');
    }

    if (searchSuggestions) searchSuggestions.hidden = !hasSuggestions;
    searchInput?.setAttribute('aria-expanded', String(hasSuggestions));
    return matches;
  };

  const renderSection = (sectionKey, views, options = {}) => {
    const title = locale.sizeGroupTitles?.[sectionKey] || locale.servicesTitle;
    const weightRange = locale.sizeGroupWeightRanges?.[sectionKey] || '';
    const gridAttribute = options.grid ? ` data-price-section-grid="${escapeHtml(options.grid)}"` : '';
    if (options.layout === 'category-row') {
      const categorySections = (options.sourceKeys || [])
        .map(categoryKey => {
          const categoryViews = views.filter(category => category.groupKey === categoryKey);
          if (!categoryViews.length) return '';
          const categoryTitle = locale.sizeGroupTitles?.[categoryKey] || locale.servicesTitle;
          return `
              <div class="price-size-section__category" id="price-section-${escapeHtml(categoryKey)}" data-price-section-target="${escapeHtml(categoryKey)}">
              <div class="price-size-section__heading">
                <h2 class="price-size-section__title">${escapeHtml(categoryTitle)}</h2>
              </div>
              <div class="price-size-section__cards">
                ${categoryViews.map(renderCard).join('')}
              </div>
            </div>`;
        })
        .join('');
      return `
        <section class="price-size-section price-size-section--category-row" data-price-section="${escapeHtml(sectionKey)}"${gridAttribute}>
          <div class="price-size-section__category-grid">
            ${categorySections}
          </div>
          ${renderCategoryNavigation()}
        </section>
      `;
    }
    const sectionClass = options.showHeading === false ? ' price-size-section--cards-only' : '';
    return `
        <section class="price-size-section${sectionClass}" id="price-section-${escapeHtml(sectionKey)}" data-price-section="${escapeHtml(sectionKey)}" data-price-section-target="${escapeHtml(sectionKey)}"${gridAttribute}>
        ${options.showHeading === false ? '' : `
          <div class="price-size-section__heading">
            <h2 class="price-size-section__title">${escapeHtml(title)}</h2>
            ${weightRange ? `<span class="price-size-section__weight">${escapeHtml(weightRange)}</span>` : ''}
          </div>`}
        <div class="price-size-section__cards">
          ${views.map(renderCard).join('')}
        </div>
        ${renderCategoryNavigation()}
      </section>
    `;
  };

  let cardAlignmentFrame = 0;
  const markPricePageReady = () => {
    if (!cardsHaveRendered || document.documentElement.dataset.priceReady === 'true') return;
    document.documentElement.dataset.priceReady = 'true';
    window.dispatchEvent(new Event('site:page-ready'));
  };
  const alignPriceCardRows = () => {
    cardAlignmentFrame = 0;
    const allTops = Array.from(cardsRoot.querySelectorAll('.price-card__top'));
    allTops.forEach(top => top.style.removeProperty('min-height'));
    cardsRoot.querySelectorAll(`${DOG_SIZE_SECTION_SELECTOR} .price-card__service-option`)
      .forEach(service => service.style.removeProperty('min-height'));
    cardsRoot.querySelectorAll(`${CAT_ANIMALS_SECTION_SELECTOR} .price-card`)
      .forEach(card => card.style.removeProperty('min-height'));
    if (window.matchMedia('(max-width: 720px)').matches) {
      markPricePageReady();
      return;
    }

    // Measure only after the reset has reached layout, then apply all writes together.
    cardAlignmentFrame = window.requestAnimationFrame(() => {
      cardAlignmentFrame = 0;
      const standaloneCardGrids = Array.from(cardsRoot.querySelectorAll('.price-size-section__cards'))
        .filter(grid => !grid.closest('.price-size-section__category-grid'));
      const alignmentRoots = [
        ...standaloneCardGrids,
        ...cardsRoot.querySelectorAll('.price-size-section__category-grid'),
      ];
      const updates = [];

      alignmentRoots.forEach(root => {
        const isDogGrid = Boolean(root.closest(DOG_SIZE_SECTION_SELECTOR));
        const rows = new Map();
        root.querySelectorAll('.price-card').forEach(card => {
          const top = card.querySelector('.price-card__top');
          const rect = card.getBoundingClientRect();
          if (!top || rect.width <= 0 || rect.height <= 0) return;
          // Hover and entrance transforms must not split a logical grid row.
          const rowKey = isDogGrid ? card.offsetTop : Math.round(rect.top);
          const row = rows.get(rowKey) || [];
          row.push({ top, card });
          rows.set(rowKey, row);
        });

        rows.forEach(row => {
          if (row.length < 2) return;
          const maxHeight = Math.ceil(Math.max(...row.map(({ top }) => isDogGrid ? top.offsetHeight : top.getBoundingClientRect().height)));
          row.forEach(({ top }) => updates.push([top, maxHeight]));
          if (!isDogGrid) return;

          // Keep only like-for-like dog services level when a longer label or price wraps.
          const serviceIndexes = new Set(
            row.flatMap(({ card }) => Array.from(card.querySelectorAll('[data-price-service-select]'))
              .map(service => service.dataset.priceServiceIndex))
          );
          serviceIndexes.forEach(index => {
            const services = row.map(({ card }) => card.querySelector(`[data-price-service-select][data-price-service-index="${index}"]`));
            if (services.some(service => !service)) return;
            const heights = services.map(service => service.offsetHeight);
            if (heights.some(height => height <= 0)) return;
            const serviceHeight = Math.ceil(Math.max(...heights));
            services.forEach(service => updates.push([service, serviceHeight]));
          });
        });
      });

      updates.forEach(([element, height]) => element.style.setProperty('min-height', `${height}px`));
      markPricePageReady();
    });
  };

  const schedulePriceCardAlignment = () => {
    window.cancelAnimationFrame(cardAlignmentFrame);
    cardAlignmentFrame = window.requestAnimationFrame(alignPriceCardRows);
  };

  const mobileCardDetailsMedia = window.matchMedia('(max-width: 720px)');
  const setCardDetailsExpanded = (card, expanded, collapseSiblings = false) => {
    if (!card) return;
    if (collapseSiblings && expanded) {
      cardsRoot.querySelectorAll('.price-card[data-price-card-expanded="true"]').forEach(otherCard => {
        if (otherCard !== card) setCardDetailsExpanded(otherCard, false);
      });
    }

    const toggle = card.querySelector('[data-price-card-toggle]');
    const details = card.querySelector('[data-price-card-details]');
    if (!toggle || !details) return;

    const isMobile = mobileCardDetailsMedia.matches;
    if (!isMobile) {
      details.removeAttribute('inert');
      details.removeAttribute('aria-hidden');
      return;
    }

    const nextExpanded = expanded;
    const title = card.querySelector('.price-card__title')?.textContent?.trim() || '';
    const label = nextExpanded
      ? locale.hideCardDetailsLabel || locale.servicesTitle
      : locale.showCardDetailsLabel || locale.servicesTitle;

    card.dataset.priceCardExpanded = String(nextExpanded);
    toggle.setAttribute('aria-expanded', String(nextExpanded));
    toggle.setAttribute('aria-label', `${label}: ${title}`);
    const toggleLabel = toggle.querySelector('[data-price-card-toggle-label]');
    if (toggleLabel) toggleLabel.textContent = label;

    if (!nextExpanded) {
      details.setAttribute('inert', '');
      details.setAttribute('aria-hidden', 'true');
    } else {
      details.removeAttribute('inert');
      details.removeAttribute('aria-hidden');
    }
  };

  const syncCardDetails = () => {
    cardsRoot.querySelectorAll('.price-card').forEach(card => {
      const expanded = card.dataset.priceCardExpanded === 'true';
      setCardDetailsExpanded(card, expanded);
    });
  };

  const resetSearchFilters = () => {
    searchFilterState.animal = 'all';
    searchFilterState.weight = 'all';
    searchFilterState.coat = 'all';
    searchFilterState.sort = 'default';
  };
  const syncSearchFilterControls = () => {
    searchFilterSelects.forEach(select => {
      const filterKey = select.dataset.priceSearchFilter;
      if (!Object.hasOwn(searchFilterState, filterKey)) return;
      if (filterKey === 'coat') {
        const coatOptions = getCoatFilterOptions(searchFilterState.animal);
        const supportedValues = new Set(coatOptions.map(([value]) => value));
        const isRelevant = coatOptions.length > 1;
        if (!supportedValues.has(searchFilterState.coat)) searchFilterState.coat = 'all';
        const optionSignature = coatOptions.map(([value, label]) => `${value}:${label}`).join('|');
        if (select.dataset.optionSignature !== optionSignature) {
          select.innerHTML = renderSearchFilterOptions(coatOptions);
          select.dataset.optionSignature = optionSignature;
        }
        const filterLabel = select.closest('label');
        if (filterLabel) filterLabel.hidden = !isRelevant;
        select.disabled = !isRelevant;
      } else {
        select.disabled = false;
      }
      select.value = searchFilterState[filterKey];
      select.dispatchEvent(new Event('site-select:refresh'));
    });
    if (searchReset) {
      searchReset.hidden = !hasActiveSearchFilters() && !normalizeSearch(searchInput?.value);
    }
  };

  let cardsHaveRendered = false;
  let renderedCategoryIds = null;
  const renderCards = (query, providedMatches) => {
    cardsHaveRendered = true;
    const normalizedQuery = normalizeSearch(query);
    const isTextSearchActive = normalizedQuery.length >= SEARCH_MIN_CHARS;
    const isSearchActive = isTextSearchActive || hasActiveSearchFilters();
    const matches = providedMatches || findBreedMatches(query);
    const matchingBreedIds = new Set(matches.map(match => match.categoryId));
    const visibleCategories = isSearchActive
      ? categoryViews.filter(category => matchingBreedIds.has(category.id))
      : categoryViews;

    const categoryIds = `${searchFilterState.sort}|${visibleCategories.map(category => category.id).join('|')}`;
    const cardsChanged = categoryIds !== renderedCategoryIds;
    if (cardsChanged) {
      const sections = sectionGroups
        .map(group => renderSection(
          group.key,
          sortCategoryViews(visibleCategories.filter(category => group.sourceKeys.includes(category.groupKey))),
          group
        ))
        .filter(section => section.includes('price-card'))
        .join('');

      setBreedMenuScrollLock(false);
      cardsRoot.querySelectorAll('[data-nav-pill]').forEach(toggle => {
        window.HundesalonNavPill?.deactivate?.(toggle);
      });
      cardsRoot.innerHTML = visibleCategories.length
        ? sections
        : `<div class="price-breed-search__empty">${escapeHtml(locale.searchEmpty || 'Порода не найдена. Попробуйте другой запрос.')}</div>`;
      renderedCategoryIds = categoryIds;
      syncCardDetails();
    }
    if (searchStatus) {
      if (!normalizedQuery) {
        searchStatus.textContent = '';
      } else if (!isTextSearchActive) {
        searchStatus.textContent = locale.searchMinChars || 'Enter at least 2 letters.';
      } else {
        searchStatus.textContent = matches.length ? '' : locale.searchEmpty || 'No matching breed found.';
      }
    }
    if (searchResultCount) {
      const counts = { dog: 0, cat: 0, smallAnimals: 0 };
      matches.forEach(match => {
        if (Object.hasOwn(counts, match.animalType)) counts[match.animalType] += 1;
      });
      searchResultCount.innerHTML = [
        `<span class="price-breed-search__count-total">${escapeHtml(searchFilterCopy.results)}: ${matches.length}</span>`,
        ...Object.entries(counts).map(([type, count]) =>
          `<span class="price-breed-search__count-group">${escapeHtml(searchFilterCopy[type])}: ${count}</span>`
        ),
      ].join(' ');
    }
    if (searchClear) searchClear.hidden = !normalizedQuery;
    syncSearchFilterControls();
    if (cardsChanged) {
      window.HundesalonNavPill?.scan?.(cardsRoot);
      schedulePriceCardAlignment();
    }
  };

  const renderInitialCards = () => {
    if (!cardsHaveRendered) renderCards('');
  };
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(renderInitialCards, { timeout: 1000 });
      } else {
        window.setTimeout(renderInitialCards, 50);
      }
    });
  });
  document.fonts?.ready?.then(schedulePriceCardAlignment);


  const navigateToPriceSection = action => {
    const sectionKey = action.dataset.priceSectionAction || '';
    if (!sectionKey) return;
    activePriceSection = sectionKey;
    if (searchInput) searchInput.value = '';
    resetSearchFilters();
    closeBreedSuggestions();
    renderCards('', findBreedMatches(''));

    window.requestAnimationFrame(() => {
      const target = cardsRoot.querySelector(`[data-price-section-target="${sectionKey}"]`);
      if (!target) return;
      getCategoryActions().forEach(button => {
        const selected = button.dataset.priceSectionAction === activePriceSection;
        button.classList.toggle('active', selected);
        if (selected) {
          button.setAttribute('aria-current', 'true');
          window.HundesalonNavPill?.activate(button);
        } else {
          button.removeAttribute('aria-current');
          window.HundesalonNavPill?.deactivate(button);
        }
      });
      const behavior = 'smooth';
      const scrollRoot = document.querySelector('.site-scroll-root');

      if (scrollRoot) {
        const targetRect = target.getBoundingClientRect();
        // The collapsed navigation hint extends below its 24px reveal rail.
        // Reserve its footprint even before scrolling makes the hint visible.
        const navigationHint = document.querySelector('.header-reveal-control__hint');
        const hintStyle = navigationHint ? getComputedStyle(navigationHint) : null;
        const navigationInset = hintStyle
          ? (Number.parseFloat(hintStyle.top) || 0)
            + Math.max(navigationHint.offsetHeight, Number.parseFloat(hintStyle.minHeight) || 0) + 8
          : 18;
        const maxScroll = Math.max(0, scrollRoot.scrollHeight - scrollRoot.clientHeight);
        const destination = Math.max(
          0,
          Math.min(maxScroll, scrollRoot.scrollTop + targetRect.top - Math.max(18, navigationInset))
        );
        scrollRoot.scrollTo({ top: destination, behavior });
      } else {
        target.scrollIntoView({ behavior, block: 'start' });
      }

      target.querySelector(
        '[data-price-breeds-toggle], [data-price-open], [data-price-service-select], [data-price-additional-select]'
      )?.focus({ preventScroll: true });
    });
  };
  heroCategoryActions.forEach(action => {
    action.addEventListener('click', () => navigateToPriceSection(action));
  });
  cardsRoot.addEventListener('click', event => {
    const action = event.target.closest('[data-price-section-action]');
    if (action) navigateToPriceSection(action);
  });

  searchFilterSelects.forEach(select => {
    select.addEventListener('change', () => {
      const filterKey = select.dataset.priceSearchFilter;
      if (!Object.hasOwn(searchFilterState, filterKey)) return;
      searchFilterState[filterKey] = select.value;

      syncSearchFilterControls();
      const query = searchInput?.value || '';
      const matches = findBreedMatches(query);
      if (normalizeSearch(query).length >= SEARCH_MIN_CHARS) {
        renderBreedSuggestions(query, matches);
      } else {
        closeBreedSuggestions();
      }
      renderCards(query, matches);
    });
  });

  searchInput?.addEventListener('input', event => {
    const query = event.target.value;
    const matches = findBreedMatches(query);
    renderBreedSuggestions(query, matches);
    renderCards(query, matches);
  });
  searchClear?.addEventListener('click', () => {
    if (!searchInput) return;
    searchInput.value = '';
    closeBreedSuggestions();
    renderCards('', findBreedMatches(''));
    searchInput.focus();
  });
  searchReset?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    resetSearchFilters();
    closeBreedSuggestions();
    renderCards('', findBreedMatches(''));
    searchInput?.focus();
  });

  searchInput?.addEventListener('focus', () => {
    if (normalizeSearch(searchInput.value).length >= SEARCH_MIN_CHARS) {
      renderBreedSuggestions(searchInput.value, findBreedMatches(searchInput.value));
    }
  });
  searchInput?.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeBreedSuggestions();
      return;
    }
    if (event.key === 'Enter' && activeSuggestionIndex >= 0) {
      event.preventDefault();
      getBreedSuggestionOptions()[activeSuggestionIndex]?.click();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (normalizeSearch(searchInput.value).length < SEARCH_MIN_CHARS) return;

    const matches = findBreedMatches(searchInput.value);
    if (!matches.length) return;
    event.preventDefault();
    if (searchSuggestions?.hidden) renderBreedSuggestions(searchInput.value, matches);
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const startIndex = activeSuggestionIndex < 0
      ? (direction > 0 ? 0 : getBreedSuggestionOptions().length - 1)
      : activeSuggestionIndex + direction;
    setActiveBreedSuggestion(startIndex);
  });

  heroRoot.addEventListener('click', event => {
    const result = event.target instanceof HTMLElement ? event.target.closest('[data-price-breed-result]') : null;
    if (!result) return;
    const categoryId = result.dataset.priceBreedResultCategory || '';
    const breedIndex = Number(result.dataset.priceBreedResultIndex);
    const match = breedSearchMatches.find(item => item.categoryId === categoryId && item.breedIndex === breedIndex);
    if (!match || !searchInput) return;

    searchInput.value = match.label;
    closeBreedSuggestions();
    renderCards(match.label);

    window.requestAnimationFrame(() => {
      const targetCard = Array.from(cardsRoot.querySelectorAll('[data-category-id]')).find(card => card.dataset.categoryId === match.categoryId);
      if (!targetCard) return;
      const targetCategory = categoryViews.find(category => category.id === match.categoryId);
      if (mobileCardDetailsMedia.matches) setCardDetailsExpanded(targetCard, true, true);
      targetCard.dataset.selectedBreedIndex = String(match.breedIndex);
      syncSelectedBreedServices(targetCard, targetCategory, match.breedIndex);
      targetCard.classList.add('price-card--search-target');
      targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetCard.querySelector('[data-price-service-select]:not([hidden])')?.focus({ preventScroll: true });
      window.setTimeout(() => targetCard.classList.remove('price-card--search-target'), 2200);
    });

    if (searchStatus) searchStatus.textContent = '';
  });

  document.addEventListener('click', event => {
    if (!(event.target instanceof Node) || !heroRoot.contains(event.target)) closeBreedSuggestions();
  });

  const positionBreedMenu = toggle => {
    const menu = document.getElementById(toggle.dataset.priceBreedsToggle || '');
    const control = toggle.closest('.price-card__breed-control');
    const card = toggle.closest('.price-card');
    const row = card?.closest('.price-size-section__cards, .price-size-section__category-grid');
    if (!menu || !control || !card) return;

    const gap = 12;
    const edge = 20;
    const controlRect = control.getBoundingClientRect();
    const toggleRect = toggle.getBoundingClientRect();
    const scale = controlRect.height / control.offsetHeight || 1;
    const cardRect = card.getBoundingClientRect();
    const rowRect = row?.getBoundingClientRect() || cardRect;
    const rowWidth = Math.max(0, rowRect.width - edge * 2);
    const preferredWidth = Math.min(680, Math.max(300, cardRect.width * 1.42), rowWidth);
    const preferredLeft = toggleRect.right + gap - controlRect.left;
    const availableRight = rowRect.right - edge - toggleRect.right - gap;
    const opensToRight = availableRight >= Math.min(preferredWidth, 320);
    const menuWidth = opensToRight ? Math.min(preferredWidth, availableRight) : preferredWidth;
    const rowRight = rowRect.right - edge - menuWidth - controlRect.left;
    const left = opensToRight ? preferredLeft : rowRight;
    menu.style.left = `${left / scale}px`;
    menu.style.right = 'auto';
    menu.style.width = `${Math.max(0, menuWidth) / scale}px`;
    const spaceBelow = window.innerHeight - edge - toggleRect.bottom - gap;
    const spaceAbove = toggleRect.top - edge - gap;
    const opensBelow = spaceBelow >= Math.min(220, spaceAbove);
    const maxMenuHeight = Math.min(480, Math.max(0, window.innerHeight - edge * 2), Math.max(0,
      opensToRight ? window.innerHeight - edge * 2 : opensBelow ? spaceBelow : spaceAbove
    ));
    menu.style.maxHeight = `${Math.floor(maxMenuHeight / scale)}px`;
    // The revealed menu gains its final scrollbar gutter after layout. Reserve a
    // small amount of vertical space so its final box cannot cross the viewport edge.
    const menuHeight = Math.min((menu.getBoundingClientRect().height || menu.scrollHeight || maxMenuHeight) + 20, maxMenuHeight);
    const preferredTop = opensToRight ? controlRect.top
      : opensBelow ? toggleRect.bottom + gap : toggleRect.top - gap - menuHeight;
    const menuViewportTop = Math.max(
      edge,
      Math.min(preferredTop, window.innerHeight - edge - menuHeight)
    );
    const menuTop = (menuViewportTop - controlRect.top) / scale;
    menu.style.top = `${Math.round(menuTop)}px`;
    menu.dataset.priceMenuAlign = opensToRight ? 'start' : opensBelow ? 'below' : 'above';
    syncBreedMenuScrollIndicator(menu);
  };

  const startBreedArrowCloseAnimation = toggle => {
    const icon = toggle.querySelector('.price-card__badge-icon');
    if (!icon) return;

    toggle.classList.remove('price-breed-arrow--closing');
    void toggle.offsetWidth;
    toggle.classList.add('price-breed-arrow--closing');

    const cleanup = event => {
      if (event.animationName !== 'priceBreedArrowClose') return;
      toggle.classList.remove('price-breed-arrow--closing');
      icon.removeEventListener('animationend', cleanup);
      icon.removeEventListener('animationcancel', cleanup);
    };
    icon.addEventListener('animationend', cleanup);
    icon.addEventListener('animationcancel', cleanup);
  };

  const closeBreedMenu = toggle => {
    const breedMenu = document.getElementById(toggle.dataset.priceBreedsToggle || '');
    const card = toggle.closest('.price-card');
    if (!breedMenu) return;
    const wasExpanded = toggle.getAttribute('aria-expanded') === 'true';
    breedMenu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', locale.showBreedsLabel || locale.cardCountSuffix);
    card?.classList.remove('price-card--breeds-open');
    card?.style.removeProperty('transition-property');
    card?.style.removeProperty('transform');
    if (wasExpanded) startBreedArrowCloseAnimation(toggle);
    window.HundesalonNavPill?.deactivate?.(toggle);
    setBreedMenuScrollLock(false);
  };

  cardsRoot.addEventListener('click', event => {
    const cardDetailsToggle = event.target instanceof HTMLElement ? event.target.closest('[data-price-card-toggle]') : null;
    if (cardDetailsToggle) {
      const card = cardDetailsToggle.closest('.price-card');
      const expanded = cardDetailsToggle.getAttribute('aria-expanded') === 'true';
      setCardDetailsExpanded(card, !expanded, !expanded);
      return;
    }
    const additionalOption = event.target instanceof HTMLElement ? event.target.closest('[data-price-additional-select]') : null;
    if (additionalOption) {
      const card = additionalOption.closest('[data-category-id]');
      const category = categoryViews.find(item => item.id === card?.dataset.categoryId);
      const selectedBreedIndex = Number(card?.dataset.selectedBreedIndex);
      const defaultBreedIndex = category?.breedIndexes?.[0] ?? 0;
      if (category) {
        openModal(category, Number.isInteger(selectedBreedIndex) ? selectedBreedIndex : defaultBreedIndex, null, 'additional');
      }
      return;
    }
    const serviceOption = event.target instanceof HTMLElement ? event.target.closest('[data-price-service-select]') : null;
    if (serviceOption) {
      const card = serviceOption.closest('[data-category-id]');
      const category = categoryViews.find(item => item.id === card?.dataset.categoryId);
      const serviceIndex = Number(serviceOption.dataset.priceServiceIndex);
      const selectedBreedIndex = Number(card?.dataset.selectedBreedIndex);
      if (category && Number.isInteger(serviceIndex)) {
        openModal(category, Number.isInteger(selectedBreedIndex) ? selectedBreedIndex : null, serviceIndex);
      }
      return;
    }
    const breedOption = event.target instanceof HTMLElement ? event.target.closest('[data-price-breed-select]') : null;
    if (breedOption) {
      const card = breedOption.closest('[data-category-id]');
      const category = categoryViews.find(item => item.id === card?.dataset.categoryId);
      const breedIndex = Number(breedOption.dataset.priceBreedIndex);
      const toggle = card?.querySelector('[data-price-breeds-toggle]');
      if (toggle) closeBreedMenu(toggle);
      if (card && Number.isInteger(breedIndex)) card.dataset.selectedBreedIndex = String(breedIndex);
      syncSelectedBreedServices(card, category, breedIndex);
      if (category && Number.isInteger(breedIndex)) openModal(category, breedIndex);
      return;
    }
    const breedsToggle = event.target instanceof HTMLElement ? event.target.closest('[data-price-breeds-toggle]') : null;
    if (breedsToggle) {
      const breedMenu = document.getElementById(breedsToggle.dataset.priceBreedsToggle || '');
      if (!breedMenu) return;
      const expanded = breedsToggle.getAttribute('aria-expanded') === 'true';
      if (expanded) {
        closeBreedMenu(breedsToggle);
      } else {
        cardsRoot.querySelectorAll('[data-price-breeds-toggle][aria-expanded="true"]').forEach(otherToggle => {
          if (otherToggle !== breedsToggle) closeBreedMenu(otherToggle);
        });
        const breedCard = breedsToggle.closest('.price-card');
        populateBreedMenu(breedCard, breedMenu);
        breedsToggle.classList.remove('price-breed-arrow--closing');
        breedCard?.style.setProperty('transition-property', 'box-shadow, background');
        breedCard?.style.setProperty('transform', 'none');
        breedMenu.hidden = false;
        breedsToggle.setAttribute('aria-expanded', 'true');
        breedsToggle.setAttribute('aria-label', locale.hideBreedsLabel || locale.cardCountSuffix);
        breedCard?.classList.add('price-card--breeds-open');
        window.HundesalonNavPill?.activate?.(breedsToggle);
        setBreedMenuScrollLock(true);
        positionBreedMenu(breedsToggle);
        showBreedMenuScrollIndicator(breedMenu);
        window.requestAnimationFrame(() => {
          if (breedsToggle.getAttribute('aria-expanded') === 'true') positionBreedMenu(breedsToggle);
        });
      }
      return;
    }
    const trigger = event.target instanceof HTMLElement ? event.target.closest('[data-price-open]') : null;
    if (!trigger) return;
    const category = categoryViews.find(item => item.id === trigger.dataset.priceOpen);
    const sourceCategoryId = category?.sourceId || category?.id;
    const card = trigger.closest('[data-category-id]');
    const selectedBreedIndex = Number(card?.dataset.selectedBreedIndex);
    openModal(
      category,
      Number.isInteger(selectedBreedIndex) ? selectedBreedIndex : null,
      null,
      sourceCategoryId === IMPORTANT_CATEGORY_ID ? 'information' : 'primary'
    );
  });

  cardsRoot.addEventListener('pointerover', event => {
    const option = event.target instanceof HTMLElement ? event.target.closest('[data-price-breed-photo-title]') : null;
    if (option) showBreedPhoto(option);
  });
  cardsRoot.addEventListener('pointerout', event => {
    const option = event.target instanceof HTMLElement ? event.target.closest('[data-price-breed-photo-title]') : null;
    if (option && !option.contains(event.relatedTarget)) hideBreedPhoto();
  });
  cardsRoot.addEventListener('focusin', event => {
    const option = event.target instanceof HTMLElement ? event.target.closest('[data-price-breed-photo-title]') : null;
    if (option) showBreedPhoto(option);
  });
  cardsRoot.addEventListener('focusout', event => {
    const option = event.target instanceof HTMLElement ? event.target.closest('[data-price-breed-photo-title]') : null;
    if (option && !option.contains(event.relatedTarget)) hideBreedPhoto();
  });
  cardsRoot.addEventListener('scroll', () => {
    const focusedOption = document.activeElement instanceof HTMLElement
      ? document.activeElement.closest('[data-price-breed-photo-title]')
      : null;
    if (focusedOption) showBreedPhoto(focusedOption);
    else hideBreedPhoto();
  }, true);

  const closeBreedMenusOutside = target => {
    if (!(target instanceof Node)) return;
    cardsRoot.querySelectorAll('[data-price-breeds-toggle][aria-expanded="true"]').forEach(openToggle => {
      const openMenu = document.getElementById(openToggle.dataset.priceBreedsToggle || '');
      if (openToggle.contains(target) || openMenu?.contains(target)) return;
      closeBreedMenu(openToggle);
    });
  };

  document.addEventListener('pointerdown', event => closeBreedMenusOutside(event.target), { capture: true });
  document.addEventListener('click', event => closeBreedMenusOutside(event.target));

  let cardResizeFrame = 0;
  let cardLayoutWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (cardResizeFrame) return;
    cardResizeFrame = window.requestAnimationFrame(() => {
      cardResizeFrame = 0;
      hideBreedPhoto();
      // Mobile browser chrome changes viewport height during scrolling, not card width.
      if (window.innerWidth !== cardLayoutWidth) {
        cardLayoutWidth = window.innerWidth;
        syncCardDetails();
        schedulePriceCardAlignment();
      }
      cardsRoot.querySelectorAll('[data-price-breeds-toggle][aria-expanded="true"]').forEach(positionBreedMenu);
    });
  }, { passive: true });

  modalClose?.addEventListener('click', closeModal);
  modal.addEventListener('click', event => {
    if (event.target === modal) closeModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      const openBreedToggle = cardsRoot.querySelector('[data-price-breeds-toggle][aria-expanded="true"]');
      if (openBreedToggle) {
        closeBreedMenu(openBreedToggle);
        openBreedToggle.focus();
        return;
      }
    }
    if (event.key === 'Escape' && modal.classList.contains('active')) {
      closeModal();
    }
  });

  if (modalBooking) {
    modalBooking.addEventListener('click', event => {
      if (!modalBooking.dataset.bookingServices) {
        event.preventDefault();
        event.stopImmediatePropagation();
        modalServiceFieldset?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        modalServiceOptions?.querySelector('input')?.focus({ preventScroll: true });
        return;
      }
      if (modalBooking.dataset.bookingDentalWeightValid === 'false') {
        event.preventDefault();
        event.stopImmediatePropagation();
        modalDentalWeight?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        modalDentalWeightInput?.focus({ preventScroll: true });
        return;
      }
      if (!modalServiceConditionsConsent?.checked) {
        event.preventDefault();
        event.stopImmediatePropagation();
        modalServiceConditions?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        showServiceConditionsConsentRequired();
        return;
      }
      if (isPriceBookingFlow) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const data = modalBooking.dataset;
        window.dispatchEvent(new CustomEvent('price:booking-start', {
          detail: {
            categoryId: data.bookingCategory,
            breedId: data.bookingBreed,
            serviceId: data.bookingService,
            serviceIds: data.bookingServices.split(','),
            price: data.bookingPrice,
            serviceLabel: data.bookingServiceLabel,
            priceOverride: data.bookingPrice,
            petSpecies: data.bookingPetSpecies,
            promotionKey: data.bookingPromotionKey,
            promotionLabel: data.bookingPromotionLabel,
            promotionPrice: data.bookingPromotionPrice,
          },
        }));
        return;
      }
      if (!registrationCompletedForSelection) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const context = getCurrentRegistrationContext();
        if (context) openRegistrationModal(context);
        return;
      }
      closeModal();
    });
  }
})(window);
