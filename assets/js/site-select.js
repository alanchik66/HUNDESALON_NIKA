/* Keyboard and pointer interaction for native-backed site selectors. */
export function initSiteSelects() {
  document.querySelectorAll('select:not([data-site-select-skip])').forEach(select => enhanceSiteSelect(select));
}

function enhanceSiteSelect(select) {
  if (!(select instanceof Element) || select.tagName !== 'SELECT' || select.closest('.site-select')) {
    return;
  }

  const bookingPicker = select.matches('[data-booking-breed]') ? select.closest('[data-booking-breed-picker]') : null;
  const bookingSearch = bookingPicker?.querySelector('[data-booking-search]');
  const wrapper = bookingPicker || document.createElement('div');
  wrapper.classList.add('site-select');
  if (select.classList.contains('price-configurator__select')) {
    wrapper.classList.add('site-select--price');
  }

  if (bookingSearch) {
    select.closest('label').replaceWith(select);
  } else {
    select.parentNode?.insertBefore(wrapper, select);
    wrapper.append(select);
  }
  select.classList.add('site-select__native');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'site-select__trigger';

  const valueEl = document.createElement('span');
  valueEl.className = 'site-select__value';

  const arrow = document.createElement('span');
  arrow.className = 'site-select__arrow';
  arrow.setAttribute('aria-hidden', 'true');

  if (!bookingSearch) trigger.append(valueEl);
  trigger.append(arrow);

  const searchable = bookingSearch || (select.dataset.siteSelectSearch !== 'false' && select.matches(
    '[data-site-select-search], [data-price-modal-breed], [data-booking-breed], select[name="pet_breed"], select[name="pet_species"]'
  ));
  const selectLang = document.documentElement.lang.split('-')[0];
  const searchCopy = ({
    ru: { placeholder: 'Найти породу или вид', empty: 'Ничего не найдено. Измените запрос.' },
    uk: { placeholder: 'Знайти породу або вид', empty: 'Нічого не знайдено. Змініть запит.' },
    de: { placeholder: 'Rasse oder Tierart suchen', empty: 'Keine Treffer. Bitte die Suche ändern.' },
    en: { placeholder: 'Search breed or animal', empty: 'No matches. Try another search.' },
  })[selectLang] || { placeholder: 'Search breed or animal', empty: 'No matches. Try another search.' };
  const menu = document.createElement(searchable ? 'div' : 'ul');
  menu.className = 'site-select__menu';
  menu.hidden = true;
  const optionList = searchable ? document.createElement('ul') : menu;
  optionList.setAttribute('role', 'listbox');
  enhanceSiteSelect.nextId = (enhanceSiteSelect.nextId || 0) + 1;
  optionList.id = `site-select-options-${enhanceSiteSelect.nextId}`;
  trigger.setAttribute('aria-controls', optionList.id);
  if (bookingSearch) {
    select.setAttribute('aria-hidden', 'true');
    select.tabIndex = -1;
    trigger.tabIndex = -1;
    trigger.setAttribute('aria-label', select.dataset.siteSelectTriggerLabel);
  }
  let searchInput = bookingSearch || null;
  let searchEmpty = null;
  if (searchable) {
    if (!searchInput) {
      const searchField = document.createElement('label');
      searchField.className = 'site-select__search-field';
      searchInput = document.createElement('input');
      searchInput.className = 'site-select__search-input';
      searchInput.type = 'search';
      searchInput.autocomplete = 'off';
      searchInput.placeholder = select.dataset.siteSelectSearchPlaceholder || searchCopy.placeholder;
      searchInput.setAttribute('aria-label', searchInput.placeholder);
      searchField.append(searchInput);
      menu.append(searchField);
    }
    searchInput.setAttribute('autocapitalize', 'off');
    searchInput.spellcheck = false;
    searchInput.setAttribute('role', 'combobox');
    searchInput.setAttribute('aria-autocomplete', 'list');
    searchInput.setAttribute('aria-controls', optionList.id);
    searchInput.setAttribute('aria-expanded', 'false');
    optionList.className = 'site-select__search-results';
    searchEmpty = document.createElement('p');
    searchEmpty.className = 'site-select__search-empty';
    searchEmpty.setAttribute('role', 'status');
    searchEmpty.textContent = select.dataset.siteSelectSearchEmpty || searchCopy.empty;
    searchEmpty.hidden = true;
    menu.append(optionList, searchEmpty);
  }

  if (bookingSearch) {
    const searchLabel = bookingSearch.labels[0];
    searchLabel.id = `${optionList.id}-label`;
    optionList.setAttribute('aria-labelledby', searchLabel.id);
    bookingSearch.parentElement.append(trigger);
    searchLabel.parentElement.after(menu);
  } else {
    wrapper.append(trigger, menu);
  }

  const scrollRoot = document.querySelector('.site-scroll-root') || window;
  const useFixedMenu = () => Boolean(wrapper.closest('[data-price-configurator], .price-configurator'));
  const bookingSearchPanel = searchInput && select.matches('[data-booking-breed]')
    ? wrapper.closest('#booking-modal .booking-step')
    : null;
  const compactBookingMedia = bookingSearchPanel && window.matchMedia('(max-width: 720px)');
  const visualViewport = window.visualViewport;
  const getMenuScrollport = () => (bookingSearch || compactBookingMedia?.matches) ? optionList : menu;

  const revealBookingSearch = () => {
    if (!compactBookingMedia?.matches || menu.hidden) return;

    const panel = bookingSearchPanel.getBoundingClientRect();
    const viewportTop = visualViewport?.offsetTop ?? 0;
    const top = Math.max(panel.top, viewportTop) + 6;
    const bottom = Math.min(panel.bottom, viewportTop + (visualViewport?.height ?? window.innerHeight)) - 6;
    if (bottom <= top) return;

    const availableHeight = bottom - top;
    const menuTop = menu.getBoundingClientRect().top;
    const searchHeight = optionList.getBoundingClientRect().top - menuTop + 6;
    const roomBelowSearch = bottom - menuTop - searchHeight;
    const resultsHeight = roomBelowSearch >= 132 ? roomBelowSearch : availableHeight - searchHeight;
    menu.style.setProperty('--booking-breed-results-height', `${Math.max(44, resultsHeight)}px`);

    const bounds = menu.getBoundingClientRect();
    const anchorTop = (bookingSearch || trigger).getBoundingClientRect().top;
    const start = bounds.bottom - anchorTop <= availableHeight ? anchorTop : bounds.top;
    const end = Math.min(bounds.bottom, start + availableHeight);
    const offset = end > bottom ? end - bottom : Math.min(0, start - top);
    if (offset) bookingSearchPanel.scrollTop += offset;
  };

  const focusTrigger = () => {
    trigger.focus({ preventScroll: true });
    if (!compactBookingMedia?.matches) return;

    const clipped = bookingSearchPanel.getBoundingClientRect().top + 6 - trigger.getBoundingClientRect().top;
    if (clipped > 0) bookingSearchPanel.scrollTop -= clipped;
  };

  const syncScrollable = () => {
    // Closed lists have no visible geometry. Measuring after every option
    // rebuild forced a document layout even though the menu was still hidden.
    if (menu.hidden) return;
    const scrollport = getMenuScrollport();
    if (scrollport.scrollHeight > scrollport.clientHeight) {
      menu.classList.add('is-scrollable');
    } else {
      menu.classList.remove('is-scrollable');
    }
  };

  const resetMenuPosition = () => {
    menu.classList.remove('site-select__menu--fixed');
    menu.style.removeProperty('top');
    menu.style.removeProperty('left');
    menu.style.removeProperty('width');
    menu.style.removeProperty('max-height');
    menu.style.removeProperty('transform');
    menu.style.removeProperty('transform-origin');
  };

  const positionMenu = () => {
    if (!wrapper.classList.contains('is-open') || !useFixedMenu()) {
      resetMenuPosition();
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const gap = 8;
    const viewportPad = 12;
    const preferredMax = wrapper.classList.contains('site-select--price') ? 360 : 320;
    const spaceBelow = window.innerHeight - rect.bottom - viewportPad;
    const maxHeight = Math.max(140, Math.min(preferredMax, spaceBelow - gap));

    menu.classList.add('site-select__menu--fixed');
    menu.style.left = `${Math.max(viewportPad, rect.left)}px`;
    menu.style.width = `${rect.width}px`;
    menu.style.maxHeight = `${maxHeight}px`;
    menu.style.top = `${rect.bottom + gap}px`;
    menu.style.transform = 'none';
    menu.style.transformOrigin = '50% 0';
    syncScrollable();
  };

  const unbindMenuPosition = () => {
    scrollRoot.removeEventListener('scroll', positionMenu, true);
    window.removeEventListener('resize', positionMenu);
    visualViewport?.removeEventListener('resize', revealBookingSearch);
  };

  if (!bookingSearch) {
    const label = select.labels?.[0] || select.closest('label');
    if (label?.id) {
      trigger.setAttribute('aria-labelledby', label.id);
    } else if (label instanceof HTMLElement) {
      const labelText = label.querySelector('.price-configurator__field-label, .complaint-form label, span')?.textContent?.trim();
      if (labelText) {
        trigger.setAttribute('aria-label', labelText);
      }
    } else if (select.getAttribute('aria-label')) {
      trigger.setAttribute('aria-label', select.getAttribute('aria-label'));
    }
  }

  let hasBreedDraft = false;
  const previewBreed = value => {
    select.dispatchEvent(new CustomEvent('site-select:preview', { detail: value }));
  };
  let firstBreedEdit = null;
  const restoreBreedValue = () => {
    hasBreedDraft = false;
    firstBreedEdit = null;
    const selected = select.selectedOptions[0];
    bookingSearch.value = selected?.value ? selected.textContent.trim() : '';
  };

  const closeMenu = () => {
    const wasOpen = !menu.hidden;
    wrapper.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    searchInput?.setAttribute('aria-expanded', 'false');
    bookingSearch?.removeAttribute('aria-activedescendant');
    if (bookingSearch) optionList.querySelector('[data-search-active]')?.removeAttribute('data-search-active');
    menu.hidden = true;
    if (bookingSearchPanel) menu.style.removeProperty('--booking-breed-results-height');
    unbindMenuPosition();
    resetMenuPosition();
    if (bookingSearch && wasOpen) {
      bookingSearch.dispatchEvent(new Event('site-select:clear-search'));
      restoreBreedValue();
      previewBreed(select.value);
    }
  };

  const openMenu = (focusSearch = true) => {
    if (trigger.disabled) return;
    document.querySelectorAll('.site-select.is-open').forEach(node => {
      if (node !== wrapper) {
        if (node.closeSiteSelect) {
          node.closeSiteSelect();
          return;
        }
        node.classList.remove('is-open');
        node.querySelector('.site-select__trigger')?.setAttribute('aria-expanded', 'false');
        const otherMenu = node.querySelector('.site-select__menu');
        if (otherMenu) {
          otherMenu.hidden = true;
          otherMenu.classList.remove('site-select__menu--fixed');
        }
      }
    });
    wrapper.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    searchInput?.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    if (searchInput) {
      if (!bookingSearch) searchInput.value = '';
      filterOptions();
      getMenuScrollport().scrollTop = 0;
      if (compactBookingMedia?.matches) {
        revealBookingSearch();
        if (focusSearch) searchInput.focus({ preventScroll: true });
        visualViewport?.addEventListener('resize', revealBookingSearch);
      }
    } else {
      menu.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }
    requestAnimationFrame(() => {
      positionMenu();
      syncScrollable();
      if (focusSearch && wrapper.classList.contains('is-open') && !compactBookingMedia?.matches) {
        searchInput?.focus({ preventScroll: true });
      }
    });
    scrollRoot.addEventListener('scroll', positionMenu, true);
    window.addEventListener('resize', positionMenu);
  };
  wrapper.closeSiteSelect = closeMenu;

  const getNavigableOptions = () => Array.from(optionList.querySelectorAll('.site-select__option'))
    .filter(option => !option.hidden && option.getAttribute('aria-disabled') !== 'true');
  const normalizeSearch = value => String(value || '').toLocaleLowerCase(selectLang || 'en')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const filterOptions = () => {
    const query = bookingSearch ? '' : searchInput?.value.trim() || '';
    const normalizedQuery = normalizeSearch(query);
    const scoreBreed = window.PriceBookingCatalog?.breedSearchScore;
    const sourceOptions = new Map(Array.from(select.options).map(option => [option.value, option]));
    optionList.querySelectorAll('.site-select__option').forEach(item => {
      const sourceOption = sourceOptions.get(item.dataset.value);
      const matches = !normalizedQuery || (scoreBreed
        ? Number.isFinite(scoreBreed(item.textContent, query, selectLang))
        : normalizedQuery.split(/\s+/).every(token => normalizeSearch(item.textContent).includes(token)));
      item.hidden = Boolean(sourceOption?.hidden) || (Boolean(bookingSearch) && !item.dataset.value) || !matches;
    });
    optionList.querySelectorAll('.site-select__group').forEach(group => {
      let sibling = group.nextElementSibling;
      let hasOptions = false;
      while (sibling && !sibling.classList.contains('site-select__group')) {
        if (!sibling.hidden) hasOptions = true;
        sibling = sibling.nextElementSibling;
      }
      group.hidden = !hasOptions;
    });
    if (searchEmpty) searchEmpty.hidden = getNavigableOptions().length > 0;
    syncScrollable();
  };
  // Open the booking list before its native options can refresh on the same keystroke.
  searchInput?.addEventListener('input', event => {
    if (bookingSearch) {
      if (!hasBreedDraft && !event.isComposing) {
        // A tap can leave Safari's caret inside the confirmed name.
        if (typeof event.data === 'string') {
          bookingSearch.value = event.data;
        } else if (event.inputType?.startsWith('delete')) {
          bookingSearch.value = '';
        } else if (firstBreedEdit) {
          const { before, after } = firstBreedEdit;
          const value = bookingSearch.value;
          if (value.length >= before.length + after.length && value.startsWith(before) && value.endsWith(after)) {
            bookingSearch.value = value.slice(before.length, value.length - after.length);
          }
        }
      }
      firstBreedEdit = null;
      hasBreedDraft = true;
      if (menu.hidden) openMenu();
    }
    filterOptions();
    getMenuScrollport().scrollTop = 0;
  }, Boolean(bookingSearch));
  if (bookingSearch) {
    optionList.addEventListener('pointerover', event => {
      const option = event.target.closest('.site-select__option');
      if (option && !option.hidden && option.dataset.value) previewBreed(option.dataset.value);
    });
    bookingSearch.addEventListener('compositionstart', () => {
      if (!hasBreedDraft) bookingSearch.value = '';
    });
    bookingSearch.addEventListener('compositionend', () => {
      if (!hasBreedDraft) restoreBreedValue();
    });
    bookingSearch.addEventListener('beforeinput', () => {
      if (hasBreedDraft) return;
      firstBreedEdit = {
        before: bookingSearch.value.slice(0, bookingSearch.selectionStart),
        after: bookingSearch.value.slice(bookingSearch.selectionEnd),
      };
    });
  }

  const syncFromNative = () => {
    const focusedValue = optionList.contains(document.activeElement)
      ? document.activeElement?.dataset.value
      : undefined;
    if (bookingSearch) {
      if (menu.hidden) restoreBreedValue();
    } else {
      valueEl.textContent = select.selectedOptions[0]?.textContent?.trim() || '';
      if (searchInput) searchInput.value = '';
    }
    trigger.disabled = select.disabled;
    bookingSearch?.removeAttribute('aria-activedescendant');
    optionList.replaceChildren();

    const appendOption = option => {
      const item = document.createElement('li');
      item.className = 'site-select__option';
      if (option.dataset.other === 'true' || option.classList.contains('site-select-option-other')) {
        item.classList.add('site-select__option--other');
      }
      item.setAttribute('role', 'option');
      if (bookingSearch) item.id = `${optionList.id}-${optionList.children.length}`;
      item.dataset.value = option.value;
      item.textContent = option.textContent;
      item.setAttribute('aria-selected', option.selected ? 'true' : 'false');
      item.setAttribute('aria-disabled', String(option.disabled));
      item.hidden = option.hidden;
      item.tabIndex = !bookingSearch && option.selected && !option.disabled ? 0 : -1;
      optionList.append(item);
    };

    Array.from(select.children).forEach(child => {
      if (child.tagName === 'OPTGROUP') {
        const group = document.createElement('li');
        group.className = 'site-select__group';
        group.setAttribute('role', 'presentation');
        group.textContent = child.label;
        optionList.append(group);
        Array.from(child.querySelectorAll('option')).forEach(appendOption);
        return;
      }
      if (child.tagName === 'OPTION') {
        appendOption(child);
      }
    });
    filterOptions();
    if (bookingSearch) {
      // The confirmed native option can be hidden while filtering. Preview the
      // first visible match without committing it or changing the quote.
      const searching = !menu.hidden && hasBreedDraft && bookingSearch.value.trim();
      previewBreed(searching ? optionList.querySelector('[data-value]:not([hidden])')?.dataset.value : select.value);
    }
    if (wrapper.classList.contains('is-open')) {
      requestAnimationFrame(() => {
        positionMenu();
        if (bookingSearch) revealBookingSearch();
      });
      if (focusedValue !== undefined) {
        const replacement = getNavigableOptions().find(option => option.dataset.value === focusedValue);
        (replacement || searchInput || trigger).focus({ preventScroll: true });
      }
    }
    if (select.disabled) closeMenu();
  };

  const chooseValue = value => {
    const option = Array.from(select.options).find(item => item.value === value);
    if (select.disabled || !option || option.disabled || option.hidden) return;
    const focusWasInMenu = menu.contains(document.activeElement);
    const restoreTriggerFocus = () => {
      if (focusWasInMenu && (document.activeElement === document.body || wrapper.contains(document.activeElement))) {
        focusTrigger();
      }
    };
    if (select.value === value) {
      closeMenu();
      restoreTriggerFocus();
      return;
    }

    const parentScrollHost = wrapper.closest('.modal-content, .client-registration-modal__content');
    const parentScrollTop = parentScrollHost?.scrollTop;
    const restoreParentScroll = () => {
      if (parentScrollHost && typeof parentScrollTop === 'number' && parentScrollHost.scrollTop !== parentScrollTop) {
        parentScrollHost.scrollTop = parentScrollTop;
      }
    };

    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    syncFromNative();
    closeMenu();
    restoreTriggerFocus();
    restoreParentScroll();
    requestAnimationFrame(restoreParentScroll);
  };

  trigger.addEventListener('click', () => {
    // WebKit can leave focus on the page after a tap, so Escape misses the open list.
    if (!searchInput && document.activeElement !== trigger) focusTrigger();
    wrapper.classList.contains('is-open') ? closeMenu() : openMenu(!bookingSearch);
  });

  menu.addEventListener('click', event => {
    const option = event.target.closest('.site-select__option');
    if (!option || option.hidden || option.getAttribute('aria-disabled') === 'true') return;
    chooseValue(option.dataset.value || '');
    if (bookingSearch && document.activeElement === bookingSearch) focusTrigger();
  });

  menu.addEventListener(
    'wheel',
    event => {
      if (event.ctrlKey || event.metaKey) return;

      const scrollport = getMenuScrollport();
      const delta = event.deltaY * (
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? scrollport.clientHeight
            : 1
      );
      const maxScroll = Math.max(0, scrollport.scrollHeight - scrollport.clientHeight);
      if (maxScroll > 0 && Math.abs(delta) > 0.01) {
        scrollport.scrollTop = Math.max(0, Math.min(maxScroll, scrollport.scrollTop + delta));
      }

      event.preventDefault();
      event.stopPropagation();
    },
    { passive: false }
  );

  menu.addEventListener('touchmove', event => event.stopPropagation(), { passive: true });

  const focusMenuOption = option => {
    if (!option) return;
    if (bookingSearch) previewBreed(option.dataset.value);
    if (bookingSearch && document.activeElement === bookingSearch) {
      optionList.querySelector('[data-search-active]')?.removeAttribute('data-search-active');
      option.setAttribute('data-search-active', '');
      bookingSearch.setAttribute('aria-activedescendant', option.id);
    } else {
      option.focus({ preventScroll: true });
    }
    if (!bookingSearch && !compactBookingMedia?.matches) {
      option.scrollIntoView({ block: 'nearest' });
      return;
    }

    const row = option.getBoundingClientRect();
    const list = optionList.getBoundingClientRect();
    optionList.scrollTop += row.bottom > list.bottom ? row.bottom - list.bottom : Math.min(0, row.top - list.top);
  };

  const handleMenuKeydown = event => {
    if (event.isComposing) return;
    const inBookingSearch = event.target === bookingSearch;
    if (inBookingSearch && event.key === 'Tab') {
      closeMenu();
      return;
    }
    if (inBookingSearch && !wrapper.classList.contains('is-open')) {
      if (event.key === 'Enter') event.preventDefault();
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      openMenu();
    }
    const options = getNavigableOptions();
    const activeOption = inBookingSearch ? optionList.querySelector('[data-search-active]') : document.activeElement;
    const currentIndex = options.indexOf(activeOption);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusMenuOption(options[Math.min(options.length - 1, currentIndex + 1)]);
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (currentIndex === 0 && searchInput && !inBookingSearch) searchInput.focus({ preventScroll: true });
      else {
        focusMenuOption(options[currentIndex < 0 ? options.length - 1 : Math.max(0, currentIndex - 1)]);
      }
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (event.target === searchInput && event.key === ' ') return;
      event.preventDefault();
      const focused = document.activeElement;
      if (inBookingSearch) {
        const choice = activeOption || (options.length === 1 ? options[0] : null);
        if (choice) chooseValue(choice.dataset.value);
      } else if (focused === searchInput) {
        if (options[0]) chooseValue(options[0].dataset.value || '');
      } else if (focused?.classList.contains('site-select__option')) {
        chooseValue(focused.dataset.value || '');
      }
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      if (!inBookingSearch) focusTrigger();
    }
  };
  menu.addEventListener('keydown', handleMenuKeydown);
  bookingSearch?.addEventListener('keydown', handleMenuKeydown);

  menu.addEventListener('focusin', event => {
    if (bookingSearch) return;
    const option = event.target.closest('.site-select__option');
    if (!option) return;
    menu.querySelectorAll('.site-select__option').forEach(node => {
      node.setAttribute('aria-selected', node === option ? 'true' : 'false');
      node.tabIndex = node === option ? 0 : -1;
    });
  });

  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu();
      if (!searchInput) menu.querySelector('.site-select__option[aria-selected="true"]')?.focus({ preventScroll: true });
    }
    if (event.key === 'Escape') {
      if (wrapper.classList.contains('is-open')) event.stopPropagation();
      closeMenu();
    }
  });

  const closeFromOutside = event => {
    if (wrapper.classList.contains('is-open') && !wrapper.contains(event.target)) {
      closeMenu();
    }
  };
  document.addEventListener('pointerdown', closeFromOutside, { capture: true });
  document.addEventListener('touchstart', closeFromOutside, { capture: true, passive: true });
  document.addEventListener('click', closeFromOutside);
  bookingPicker?.addEventListener('focusout', event => {
    if (event.relatedTarget && !wrapper.contains(event.relatedTarget)) closeMenu();
  });

  select.addEventListener('change', syncFromNative);
  select.addEventListener('site-select:refresh', syncFromNative);

  new MutationObserver(syncFromNative).observe(select, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['disabled', 'value'],
  });

  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  syncFromNative();
}

export function refreshSiteSelect(select) {
  if (!(select instanceof Element) || select.tagName !== 'SELECT') return;
  if (!select.closest('.site-select')) {
    enhanceSiteSelect(select);
    return;
  }
  select.dispatchEvent(new Event('site-select:refresh'));
}
