// Installed once by the weather loader. Keep layout work out of the initial page shell.
export function createHeaderWeatherPlacement({
  syncHeaderWeatherDropdownPlacement,
  HEADER_WEATHER_STRICT_STYLE_LOCK,
  resetHeaderWeatherPlacementRetry,
  refreshHeaderWeatherPreviewValues,
  applyHeaderWeatherTextReadability,
  scheduleHeaderBrandColumnAlign,
  ensureHeaderWeatherInfoPanel,
  ensureHeaderWeatherMenuToggleAnchor,
  applyHeaderWeatherConditionTypography,
  formatHeaderWeatherCityDistrictDisplayLabel,
  syncHeaderWeatherMetaWidthToEyebrow,
  getHeaderWeatherPressureUnitText,
  hydrateHeaderWeatherReadingsFromCache,
  isHeaderWeatherCelsiusUnitText,
  syncHeaderWeatherCelsiusUnitTopToDigit,
  updateHeaderWeatherHumidityValue,
  getHeaderWeatherPressureLang,
  formatHeaderWeatherPressureValue,
  sanitizeHeaderWeatherBottomRow,
  syncHeaderWeatherRightColumnAlign,
  applyHeaderWeatherFeelsLikePreview,
  alignHeaderWeatherFeelsLikeRow,
  syncHeaderWeatherLeftTextColumn,
  runHeaderWeatherPostLayoutPass,
  ensureHeaderWeatherCollapsedFeelsFallback,
  syncHeaderWeatherFeelsBaseline,
  scheduleHeaderWeatherPlacementRetry,
  HEADER_WEATHER_FEELS_LABEL_FONT_SIZE_PX,
  HEADER_WEATHER_FEELS_LABEL_LETTER_SPACING_PX,
  normalizeHeaderWeatherCelsiusUnits,
}) {
  return function enforceHeaderWeatherMenuPlacement(host) {
    const root = host?.shadowRoot;
    if (!root || host.__weatherPlacementApplying) {
      return;
    }
    syncHeaderWeatherDropdownPlacement(host);
    if (host.hasAttribute?.('data-weather-curtain-open')) return;
    const hasCompleteLockedPreview = () => {
      if (!root) {
        return false;
      }

      const rightColumn = root.querySelector('.weather-header-card__right-column');
      const pressureChip = root.querySelector(
        '.weather-header-card__chip--pressure-fallback, .weather-header-card__chip[data-weather-metric="pressure"]'
      );
      const humidityChip = root.querySelector(
        '.weather-header-card__chip--humidity-fallback, .weather-header-card__chip[data-weather-metric="humidity"]'
      );
      const feelsLikeChip = root.querySelector(
        '.weather-header-card__chip--feels-like[data-weather-feels-layout="custom"]'
      );
      const conditionNode = root.querySelector('.weather-header-card__condition');

      return [rightColumn, pressureChip, humidityChip, feelsLikeChip, conditionNode].every(
        node => node instanceof HTMLElement
      );
    };

    if (HEADER_WEATHER_STRICT_STYLE_LOCK && host.__weatherPlacementLockedOnce) {
      if (hasCompleteLockedPreview()) {
        resetHeaderWeatherPlacementRetry(host);
        refreshHeaderWeatherPreviewValues(host);
        return;
      }

      host.__weatherPlacementLockedOnce = false;
    }

    host.__weatherPlacementApplying = true;

    try {
      applyHeaderWeatherTextReadability(host, host.__weatherOrbAtmosphere || null);

      scheduleHeaderBrandColumnAlign(host);

      const card = root.querySelector('.weather-header-card');
      const topRow = root.querySelector('.weather-header-card__top');
      const titleBlock = root.querySelector('.weather-header-card__title-block');
      const eyebrow = root.querySelector('.weather-header-card__eyebrow');
      const content = root.querySelector('.weather-header-card__content');
      const condition = root.querySelector('.weather-header-card__condition');
      const meta = root.querySelector('.weather-header-card__meta');
      const bottom = root.querySelector('.weather-header-card__bottom');
      let chips = root.querySelector('.weather-header-card__chips');
      const locationCurrent = root.querySelector('.weather-header-preview .weather-location-selector__current');
      const geoArrowIcon = locationCurrent?.querySelector('svg');
      const locationRow = root.querySelector('.weather-header-card__location-row');
      const locationLabel = root.querySelector('.weather-header-card__location');
      const normalizeInlineText = element => {
        if (!element || element.childElementCount) {
          return;
        }

        const normalized = (element.textContent || '')
          .replace(/\u00a0/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (normalized && normalized !== element.textContent) {
          element.textContent = normalized;
        }
      };
      const parsedInset = Number.parseFloat(
        window.getComputedStyle(host).getPropertyValue('--header-weather-text-inset') || '0'
      );
      const triggerNode = root.querySelector('.weather-header-trigger');
      const isHeaderVariant =
        host?.dataset?.weatherVariant === 'header' || host?.getAttribute?.('data-weather-variant') === 'header';
      const triggerHeight = isHeaderVariant
        ? host.clientHeight
        : triggerNode instanceof HTMLElement ? Math.round(triggerNode.getBoundingClientRect().height || 0) : 0;
      const measuredInset = Number.isFinite(parsedInset) ? Math.max(0, Math.round(parsedInset)) : 0;
      if (isHeaderVariant && !Number.isFinite(host.__weatherLockedTextInset)) {
        host.__weatherLockedTextInset = 0;
      }
      const contentInset = isHeaderVariant
        ? Number.isFinite(host.__weatherLockedTextInset)
          ? host.__weatherLockedTextInset
          : 0
        : measuredInset;
      const compactPreview = isHeaderVariant ? true : triggerHeight > 0 && triggerHeight <= 92;
      const showMetrics = compactPreview;
      const eyebrowSizePx = compactPreview ? 10 : 12;
      const eyebrowLineHeightPx = compactPreview ? 12 : 14;
      const locationSizePx = 13.4;
      const locationMinSizePx = 8.5;
      const locationLineHeightPx = 17;
      const metaSizePx = compactPreview ? 10.2 : 13;
      const metaLineHeightPx = compactPreview ? 12 : 16;
      const tempSizePx = compactPreview ? 22 : 34;
      const verticalRhythmGapPx = compactPreview ? 6 : 7;
      const tempRowTopGapPx = compactPreview ? Math.max(0, verticalRhythmGapPx - 2) : 32;
      const rowGapPx = compactPreview ? 12 : 10;
      const cardTopInsetPx = 1;
      const cardBottomInsetPx = 4;
      const baseContentPadTopPx = cardTopInsetPx;
      const baseContentPadBottomPx = cardBottomInsetPx;
      let rightColumn = null;
      const rightColumnHost = card || content;

      if (rightColumnHost) {
        rightColumn = root.querySelector('.weather-header-card__right-column');
        if (!rightColumn) {
          rightColumn = document.createElement('div');
          rightColumn.className = 'weather-header-card__right-column weather-header-card__metrics-panel';
          rightColumnHost.appendChild(rightColumn);
        } else if (!rightColumn.classList.contains('weather-header-card__metrics-panel')) {
          rightColumn.classList.add('weather-header-card__metrics-panel');
        } else if (rightColumn.parentElement !== rightColumnHost) {
          rightColumnHost.appendChild(rightColumn);
        }
      }

      if (topRow) {
        topRow.style.setProperty('position', 'static', 'important');
        topRow.style.setProperty('width', '100%', 'important');
      }

      const infoPanel = ensureHeaderWeatherInfoPanel(root, topRow, titleBlock, bottom);
      if (infoPanel instanceof HTMLElement) {
        infoPanel.style.setProperty('position', 'absolute', 'important');
        infoPanel.style.setProperty('top', `${cardTopInsetPx}px`, 'important');
        infoPanel.style.setProperty('left', '0', 'important');
        infoPanel.style.setProperty('right', 'auto', 'important');
        infoPanel.style.setProperty('bottom', `${cardBottomInsetPx}px`, 'important');
        infoPanel.style.setProperty('display', 'flex', 'important');
        infoPanel.style.setProperty('flex-direction', 'column', 'important');
        infoPanel.style.setProperty('justify-content', 'space-between', 'important');
        infoPanel.style.setProperty('align-items', 'flex-start', 'important');
        infoPanel.style.setProperty('height', 'auto', 'important');
        infoPanel.style.setProperty('min-height', `calc(100% - ${cardTopInsetPx + cardBottomInsetPx}px)`, 'important');
        infoPanel.style.setProperty('max-height', `calc(100% - ${cardTopInsetPx + cardBottomInsetPx}px)`, 'important');
        infoPanel.style.setProperty('padding', '0', 'important');
        infoPanel.style.setProperty('margin', '0', 'important');
        infoPanel.style.setProperty('row-gap', '0', 'important');
      }
      host.__weatherCardVerticalInsetPx = cardBottomInsetPx;
      host.__weatherCardTopInsetPx = cardTopInsetPx;
      host.__weatherCardBottomInsetPx = cardBottomInsetPx;
      const tempRow = infoPanel?.querySelector('.weather-header-card__temp-row') || null;
      const tempRowChips =
        tempRow?.querySelector('.weather-header-card__chips') || root.querySelector('.weather-header-card__chips');
      if (tempRowChips instanceof HTMLElement) {
        chips = tempRowChips;
      }

      ensureHeaderWeatherMenuToggleAnchor(root, card);

      if (titleBlock instanceof HTMLElement) {
        titleBlock.style.setProperty('position', 'relative', 'important');
        titleBlock.style.setProperty('top', '0', 'important');
        titleBlock.style.setProperty('left', '0', 'important');
        titleBlock.style.setProperty('margin', '0', 'important');
        titleBlock.style.setProperty('padding', '0', 'important');
      }

      if (eyebrow instanceof HTMLElement) {
        eyebrow.style.setProperty('display', 'none', 'important');
      }

      if (content) {
        content.style.setProperty('position', 'relative', 'important');
        content.style.setProperty('width', '100%', 'important');
        content.style.setProperty('min-height', '100%', 'important');
        content.style.setProperty('height', 'auto', 'important');
        content.style.setProperty('box-sizing', 'border-box', 'important');
        content.style.setProperty('padding-top', `${baseContentPadTopPx}px`, 'important');
        content.style.setProperty('padding-right', '18px', 'important');
        content.style.setProperty('padding-bottom', `${baseContentPadBottomPx}px`, 'important');
        content.style.setProperty('padding-left', `${contentInset}px`, 'important');
      }

      if (condition instanceof HTMLElement) {
        normalizeInlineText(condition);
        applyHeaderWeatherConditionTypography(condition);
        condition.style.setProperty('display', showMetrics ? 'block' : 'none', 'important');
        condition.style.setProperty('visibility', showMetrics ? 'visible' : 'hidden', 'important');
        condition.setAttribute('aria-hidden', showMetrics ? 'false' : 'true');
      }

      if (meta) {
        meta.style.setProperty('font-size', `${metaSizePx}px`, 'important');
        meta.style.setProperty('line-height', `${metaLineHeightPx}px`, 'important');
        meta.style.setProperty('letter-spacing', '0.01em', 'important');
        meta.style.setProperty('opacity', 'calc(0.76 + 0.24 * var(--weather-sky-daylight, 0))', 'important');
        meta.style.setProperty('color',
          'color-mix(in srgb, rgb(229 230 226 / 0.76), #fff6e4 calc(100% * var(--weather-sky-daylight, 0)))', 'important');
        meta.style.setProperty('display', 'block', 'important');
        meta.style.setProperty('width', 'auto', 'important');
        meta.style.setProperty('min-width', '0', 'important');
        meta.style.setProperty('box-sizing', 'border-box', 'important');
        meta.style.setProperty('padding', '0', 'important');
        meta.style.setProperty('border-radius', '0', 'important');
        meta.style.setProperty('border', 'none', 'important');
        meta.style.setProperty('background', 'none', 'important');
        meta.style.setProperty('box-shadow', 'none', 'important');
        meta.style.setProperty('white-space', 'nowrap', 'important');
        meta.style.setProperty('overflow', 'hidden', 'important');
        meta.style.setProperty('text-overflow', 'ellipsis', 'important');
        meta.style.setProperty('margin', '0', 'important');

        const metaRegion = meta.querySelector('span');
        if (metaRegion instanceof HTMLElement) {
          metaRegion.style.setProperty('font-size', `${metaSizePx}px`, 'important');
          metaRegion.style.setProperty('line-height', `${metaLineHeightPx}px`, 'important');
          metaRegion.style.setProperty('letter-spacing', '0.01em', 'important');
          metaRegion.style.setProperty('font-weight', '400', 'important');
          metaRegion.style.setProperty('color', 'inherit', 'important');
          metaRegion.style.setProperty('display', 'inline-block', 'important');
        }
      }

      if (geoArrowIcon instanceof Element && geoArrowIcon.tagName.toLowerCase() === 'svg') {
        geoArrowIcon.style.setProperty('width', '9.6px', 'important');
        geoArrowIcon.style.setProperty('height', '9.6px', 'important');
        geoArrowIcon.style.setProperty('min-width', '9.6px', 'important');
        geoArrowIcon.style.setProperty('min-height', '9.6px', 'important');
        geoArrowIcon.style.setProperty('flex-shrink', '0', 'important');
      }

      if (locationCurrent instanceof HTMLElement) {
        locationCurrent.style.setProperty('display', 'inline-flex', 'important');
        locationCurrent.style.setProperty('align-items', 'center', 'important');
        locationCurrent.style.setProperty('gap', '6px', 'important');
        locationCurrent.style.setProperty('width', 'auto', 'important');
        locationCurrent.style.setProperty('min-width', 'max-content', 'important');
        locationCurrent.style.setProperty('max-width', 'none', 'important');
        locationCurrent.style.setProperty('overflow', 'visible', 'important');
        locationCurrent.style.setProperty('text-overflow', 'clip', 'important');
        locationCurrent.style.setProperty('white-space', 'nowrap', 'important');
        locationCurrent.style.setProperty('flex-shrink', '0', 'important');
        locationCurrent.style.setProperty('line-height', '1.2', 'important');
        locationCurrent.style.setProperty('padding-bottom', '1px', 'important');

        Array.from(locationCurrent.children).forEach(child => {
          if (!(child instanceof HTMLElement) || child.tagName.toLowerCase() === 'svg') {
            return;
          }
          child.style.setProperty('width', 'auto', 'important');
          child.style.setProperty('min-width', 'max-content', 'important');
          child.style.setProperty('max-width', 'none', 'important');
          child.style.setProperty('overflow', 'visible', 'important');
          child.style.setProperty('text-overflow', 'clip', 'important');
          child.style.setProperty('white-space', 'nowrap', 'important');
          child.style.setProperty('flex-shrink', '0', 'important');
          child.style.setProperty('line-height', '1.2', 'important');
        });
      }

      if (locationRow instanceof HTMLElement) {
        locationRow.style.setProperty('display', 'flex', 'important');
        locationRow.style.setProperty('flex-direction', 'column', 'important');
        locationRow.style.setProperty('align-items', 'flex-start', 'important');
        locationRow.style.setProperty('justify-content', 'flex-start', 'important');
        locationRow.style.setProperty('row-gap', '0', 'important');
        locationRow.style.setProperty('gap', '0', 'important');
        locationRow.style.setProperty('overflow', 'visible', 'important');
        locationRow.style.setProperty('text-overflow', 'clip', 'important');
        locationRow.style.setProperty('white-space', 'normal', 'important');
        locationRow.style.setProperty('min-height', 'auto', 'important');
        locationRow.style.setProperty('margin-bottom', '0', 'important');
      }

      if (locationLabel instanceof HTMLElement) {
        const nextLocationText = formatHeaderWeatherCityDistrictDisplayLabel(locationLabel.textContent || '');
        if (nextLocationText && nextLocationText !== locationLabel.textContent?.trim()) {
          locationLabel.textContent = nextLocationText;
        }
        locationLabel.style.setProperty('display', 'inline-block', 'important');
        locationLabel.style.setProperty('overflow', 'visible', 'important');
        locationLabel.style.setProperty('text-overflow', 'clip', 'important');
        locationLabel.style.setProperty('white-space', 'nowrap', 'important');
        locationLabel.style.setProperty('word-break', 'normal', 'important');
        locationLabel.style.setProperty('overflow-wrap', 'normal', 'important');
        locationLabel.style.setProperty('hyphens', 'none', 'important');
        locationLabel.style.setProperty('font-size', `${locationSizePx}px`, 'important');
        locationLabel.style.setProperty('line-height', `${locationLineHeightPx}px`, 'important');
        locationLabel.style.setProperty('font-weight', '600', 'important');
        locationLabel.style.setProperty('letter-spacing', '-0.015em', 'important');
        locationLabel.style.setProperty('padding-bottom', '0', 'important');
        locationLabel.style.setProperty('margin', '0', 'important');
        locationLabel.style.setProperty('margin-top', '-1.1px', 'important');
      }

      if (eyebrow instanceof HTMLElement) {
        if (locationRow instanceof HTMLElement && eyebrow.parentElement !== locationRow) {
          locationRow.prepend(eyebrow);
        }

        eyebrow.style.setProperty('display', 'block', 'important');
        eyebrow.style.setProperty('margin', '0', 'important');
        eyebrow.style.setProperty('font-size', `${eyebrowSizePx}px`, 'important');
        eyebrow.style.setProperty('line-height', `${eyebrowLineHeightPx}px`, 'important');
        eyebrow.style.setProperty('letter-spacing', '0.14em', 'important');
        eyebrow.style.setProperty('font-weight', '400', 'important');
        eyebrow.style.setProperty('text-transform', 'none', 'important');
        eyebrow.style.setProperty('color', 'rgb(233 213 165 / 0.78)', 'important');
        eyebrow.style.setProperty('opacity', '0.78', 'important');
      }

      if (locationLabel instanceof HTMLElement && eyebrow instanceof HTMLElement) {
        const baseLocationSize = locationSizePx;
        const cardWidth = card?.getBoundingClientRect().width || host.getBoundingClientRect().width || 0;
        const maxSingleLineWidth = Math.max(144, Math.min(280, cardWidth * 0.44));

        locationLabel.style.setProperty('display', 'inline-block', 'important');
        locationLabel.style.setProperty('width', 'max-content', 'important');
        locationLabel.style.setProperty('min-width', 'max-content', 'important');
        locationLabel.style.setProperty('max-width', 'none', 'important');
        locationLabel.style.setProperty('white-space', 'nowrap', 'important');
        locationLabel.style.setProperty('word-break', 'keep-all', 'important');
        locationLabel.style.setProperty('overflow-wrap', 'normal', 'important');
        locationLabel.style.setProperty('hyphens', 'none', 'important');
        locationLabel.style.setProperty('overflow', 'visible', 'important');
        locationLabel.style.setProperty('text-overflow', 'clip', 'important');
        locationLabel.style.removeProperty('-webkit-box-orient');
        locationLabel.style.removeProperty('-webkit-line-clamp');
        locationLabel.style.setProperty('font-size', `${baseLocationSize}px`, 'important');

        const naturalWidth = locationLabel.getBoundingClientRect().width || 0;
        let adjustedLocationSize =
          naturalWidth > maxSingleLineWidth
            ? Math.max(
                locationMinSizePx,
                Number((baseLocationSize * (maxSingleLineWidth / naturalWidth)).toFixed(2))
              )
            : baseLocationSize;
        let fitGuard = 0;
        locationLabel.style.setProperty('font-size', `${adjustedLocationSize}px`, 'important');
        while (
          locationLabel.getBoundingClientRect().width > maxSingleLineWidth + 0.5 &&
          adjustedLocationSize > locationMinSizePx &&
          fitGuard < 16
        ) {
          adjustedLocationSize = Number(
            Math.max(locationMinSizePx, adjustedLocationSize - 0.15).toFixed(2)
          );
          locationLabel.style.setProperty('font-size', `${adjustedLocationSize}px`, 'important');
          fitGuard += 1;
        }
        locationLabel.style.setProperty(
          'line-height',
          `${Math.max(13, Number((adjustedLocationSize * 1.18).toFixed(2)))}px`,
          'important'
        );

        if (locationRow instanceof HTMLElement) {
          locationRow.style.setProperty('align-items', 'flex-start', 'important');
          locationRow.style.setProperty('min-height', 'auto', 'important');
          locationRow.style.setProperty('margin-bottom', '0', 'important');
          locationRow.style.setProperty('white-space', 'nowrap', 'important');
        }
      }

      if (meta instanceof HTMLElement && eyebrow instanceof HTMLElement) {
        syncHeaderWeatherMetaWidthToEyebrow(host, { eyebrow, meta });
      }

      const protectHeaderTextVerticalClip = (node, minLineHeightPx, paddingPx = 1) => {
        if (!(node instanceof HTMLElement)) {
          return;
        }

        const resolvedPadding =
          typeof paddingPx === 'object' && paddingPx !== null
            ? {
                top: Number.isFinite(Number(paddingPx.top)) ? Math.max(0, Number(paddingPx.top)) : 0,
                bottom: Number.isFinite(Number(paddingPx.bottom)) ? Math.max(0, Number(paddingPx.bottom)) : 0,
              }
            : {
                top: Number.isFinite(Number(paddingPx)) ? Math.max(0, Number(paddingPx)) : 0,
                bottom: Number.isFinite(Number(paddingPx)) ? Math.max(0, Number(paddingPx)) : 0,
              };
        const computed = window.getComputedStyle(node);
        const currentLineHeightPx = Number.parseFloat(computed.lineHeight) || 0;
        const safeLineHeightPx = Math.max(minLineHeightPx, currentLineHeightPx);
        node.style.setProperty('line-height', `${Number(safeLineHeightPx.toFixed(2))}px`, 'important');
        node.style.setProperty('height', 'auto', 'important');
        node.style.setProperty(
          'min-height',
          `${Number((safeLineHeightPx + resolvedPadding.top + resolvedPadding.bottom).toFixed(2))}px`,
          'important'
        );
        node.style.setProperty('padding-top', `${resolvedPadding.top}px`, 'important');
        node.style.setProperty('padding-bottom', `${resolvedPadding.bottom}px`, 'important');
        node.style.setProperty('box-sizing', 'border-box', 'important');
        node.style.setProperty('clip-path', 'none', 'important');
        node.style.setProperty('overflow-y', 'visible', 'important');
      };

      protectHeaderTextVerticalClip(locationLabel, 16.6, { top: 0, bottom: 1 });
      protectHeaderTextVerticalClip(eyebrow, 13.8, { top: 0, bottom: 0 });
      protectHeaderTextVerticalClip(meta, 13.8, 1);

      if (locationRow instanceof HTMLElement) {
        locationRow.style.setProperty('overflow', 'visible', 'important');
        locationRow.style.setProperty('height', 'auto', 'important');
        locationRow.style.setProperty('min-height', 'max-content', 'important');
        locationRow.style.setProperty('clip-path', 'none', 'important');
      }

      const estimateTextLines = node => {
        if (!(node instanceof HTMLElement)) {
          return 1;
        }
        const computed = window.getComputedStyle(node);
        const lineHeight = Number.parseFloat(computed.lineHeight) || 0;
        const verticalPadding =
          (Number.parseFloat(computed.paddingTop) || 0) + (Number.parseFloat(computed.paddingBottom) || 0);
        const height = Math.max(0, (node.getBoundingClientRect().height || 0) - verticalPadding);
        if (!lineHeight || !height) {
          return 1;
        }
        return Math.max(1, Math.round((height / lineHeight) * 10) / 10);
      };

      const locationLines = estimateTextLines(locationLabel);
      const metaLines = estimateTextLines(meta);
      const extraTextLines = Math.max(0, locationLines - 1) + Math.max(0, metaLines - 1);
      const growthPx = !isHeaderVariant && extraTextLines > 0 ? Math.min(12, Math.ceil(extraTextLines * 6 + 2)) : 0;

      if (content instanceof HTMLElement) {
        const nextPadTopPx = baseContentPadTopPx + (growthPx > 0 ? Math.ceil(growthPx / 6) : 0);
        const nextPadBottomPx = baseContentPadBottomPx + (growthPx > 0 ? Math.ceil(growthPx / 2) : 0);
        content.style.setProperty('padding-top', `${nextPadTopPx}px`, 'important');
        content.style.setProperty('padding-bottom', `${nextPadBottomPx}px`, 'important');
      }

      if (triggerNode instanceof HTMLElement) {
        const baseTriggerHeight =
          triggerHeight > 0 ? triggerHeight : Math.round(triggerNode.getBoundingClientRect().height || 0);
        if (baseTriggerHeight > 0) {
          triggerNode.style.setProperty('height', 'auto', 'important');
          triggerNode.style.setProperty('min-height', `${baseTriggerHeight + growthPx}px`, 'important');
        }
      }

      if (card instanceof HTMLElement) {
        const baseCardHeight = triggerHeight > 0 ? triggerHeight : Math.round(card.getBoundingClientRect().height || 0);
        if (baseCardHeight > 0) {
          card.style.setProperty('height', 'auto', 'important');
          card.style.setProperty('min-height', `${baseCardHeight + growthPx}px`, 'important');
        }
      }

      if (tempRow instanceof HTMLElement) {
        tempRow.style.setProperty('margin-left', '0', 'important');
        tempRow.style.setProperty('margin-top', '0', 'important');
        tempRow.style.setProperty('top', '0', 'important');
        tempRow.style.setProperty('padding-left', '0', 'important');
        tempRow.style.setProperty('grid-template-columns', 'max-content max-content', 'important');
        tempRow.style.setProperty('column-gap', `${rowGapPx}px`, 'important');
        tempRow.style.setProperty('align-items', 'center', 'important');

        const temperatureNode = tempRow.querySelector('.weather-header-card__temperature');
        if (temperatureNode instanceof HTMLElement) {
          temperatureNode.style.setProperty('transform', 'none', 'important');
          temperatureNode.style.setProperty('--header-weather-temp-value-size', `${tempSizePx}px`, 'important');
          temperatureNode.style.setProperty('font-size', `${tempSizePx}px`, 'important');
        }

        if (locationLabel instanceof HTMLElement && meta instanceof HTMLElement) {
          const locationBox = locationLabel.getBoundingClientRect();
          const metaBox = meta.getBoundingClientRect();
          const tempRowBox = tempRow.getBoundingClientRect();

          const gapTop = metaBox.top - locationBox.bottom;
          const gapBottom = tempRowBox.top - metaBox.bottom;

          if (Number.isFinite(gapTop) && Number.isFinite(gapBottom) && gapBottom >= 0) {
            const targetGap = (gapTop + gapBottom) / 2;
            const deltaTop = targetGap - gapTop;
            const cityMetaTuckPx = 0;
            const nextMarginTop = Math.max(-2, Math.round(deltaTop - cityMetaTuckPx));
            meta.style.setProperty('margin-top', `${nextMarginTop}px`, 'important');
            meta.style.setProperty('margin-bottom', '0', 'important');

            const adjustedLocationBox = locationLabel.getBoundingClientRect();
            const adjustedMetaBox = meta.getBoundingClientRect();
            const adjustedTempRowBox = tempRow.getBoundingClientRect();
            const targetTempGap = Math.round(adjustedMetaBox.top - adjustedLocationBox.bottom);
            const currentTempGap = Math.round(adjustedTempRowBox.top - adjustedMetaBox.bottom);
            const opticalTempGapCorrectionPx = 0;
            const nextTempRowTop = Math.max(
              -6,
              Math.min(0, targetTempGap - currentTempGap + opticalTempGapCorrectionPx)
            );
            tempRow.style.setProperty('top', `${nextTempRowTop}px`, 'important');
          }
        }
      } else if (bottom instanceof HTMLElement) {
        bottom.style.setProperty('display', 'grid', 'important');
        bottom.style.setProperty('grid-template-columns', 'max-content max-content', 'important');
        bottom.style.setProperty('column-gap', `${rowGapPx}px`, 'important');
        bottom.style.setProperty('align-items', 'center', 'important');
        bottom.style.setProperty('justify-content', 'start', 'important');
        bottom.style.setProperty('margin', `${tempRowTopGapPx}px 0 0 0`, 'important');
        bottom.style.setProperty('padding', '0', 'important');

        const fallbackTemperatureNode = bottom.querySelector('.weather-header-card__temperature');
        if (fallbackTemperatureNode instanceof HTMLElement) {
          fallbackTemperatureNode.style.setProperty('--header-weather-temp-value-size', `${tempSizePx}px`, 'important');
          fallbackTemperatureNode.style.setProperty('font-size', `${tempSizePx}px`, 'important');
        }
      }

      let layoutPressureChip = null;
      let layoutHumidityChip = null;

      if (chips) {
        const allChips = Array.from(chips.querySelectorAll('.weather-header-card__chip'));
        const metaRegionForTypography = meta?.querySelector('span');
        const tempValueAnchor =
          tempRow?.querySelector('.weather-header-card__temperature-value') ||
          tempRow?.querySelector('.weather-header-card__temperature') ||
          null;
        const metaComputed = metaRegionForTypography ? window.getComputedStyle(metaRegionForTypography) : null;
        const locationComputed = locationLabel instanceof HTMLElement ? window.getComputedStyle(locationLabel) : null;
        const tempComputed = tempValueAnchor ? window.getComputedStyle(tempValueAnchor) : null;
        const applyChipTypography = chip => {
          if (!(chip instanceof HTMLElement)) {
            return;
          }

          if (chip.dataset.weatherTypographyReady === 'true') {
            return;
          }

          const normalizePressureUnit = value => {
            const normalized = String(value || '')
              .replace(/\s+/g, ' ')
              .trim();
            if (!normalized) {
              return normalized;
            }

            const pressureUnitText = getHeaderWeatherPressureUnitText(host);
            return normalized
              .replace(/(mm\s*hg|mmhg|мм\.?\s*рт\.?\s*ст\.?|мм\s*рт\s*ст)/i, pressureUnitText)
              .replace(/(mm|мм)\.?\s*(рт\.?\s*ст\.?|hg|hg\.|h\s*g)/i, pressureUnitText);
          };

          const HUMIDITY_FIXED_BLOCK = {
            valueBoostPx: 2,
            percentExtraBoostPx: 3,
            minPercentPx: 7,
          };

          const applyHumidityFixedBlock = ({ chipNode, valueNode, numberNode, unitNode, valueBaseSizePx }) => {
            if (
              !(chipNode instanceof HTMLElement) ||
              !(valueNode instanceof HTMLElement) ||
              !(numberNode instanceof HTMLElement) ||
              !(unitNode instanceof HTMLElement)
            ) {
              return;
            }

            const baseHumidityNumberSize = valueBaseSizePx - 3 + HUMIDITY_FIXED_BLOCK.valueBoostPx;
            const humidityNumberSize = Math.max(6, baseHumidityNumberSize);
            const humidityPercentSize = Math.max(HUMIDITY_FIXED_BLOCK.minPercentPx, baseHumidityNumberSize * 0.7 - 2);
            const labelNode =
              chipNode.firstElementChild instanceof HTMLElement && chipNode.firstElementChild !== valueNode
                ? chipNode.firstElementChild
                : null;

            numberNode.style.setProperty('font-size', `${humidityNumberSize.toFixed(2)}px`, 'important');
            numberNode.style.setProperty('transform', 'translateY(1px)', 'important');
            unitNode.style.setProperty('font-size', `${humidityPercentSize.toFixed(2)}px`, 'important');
            unitNode.style.setProperty('transform', 'translateY(0)', 'important');
            unitNode.style.setProperty('line-height', '1', 'important');
            unitNode.style.setProperty('margin-left', '0', 'important');

            valueNode.style.setProperty('gap', '0', 'important');
            valueNode.style.setProperty('align-items', 'flex-end', 'important');
            valueNode.style.setProperty('justify-content', 'flex-end', 'important');
            valueNode.style.setProperty('width', 'max-content', 'important');
            valueNode.style.setProperty('max-width', '100%', 'important');
            valueNode.style.setProperty('align-self', 'center', 'important');
            valueNode.style.setProperty('margin', '0', 'important');
            valueNode.style.setProperty('text-align', 'right', 'important');

            if (labelNode instanceof HTMLElement) {
              const pressureLabelRef = root?.querySelector('.weather-header-card__pressure-meta-label');
              const pressureLabelComputed =
                pressureLabelRef instanceof HTMLElement ? window.getComputedStyle(pressureLabelRef) : null;
              const syncedHumidityLabelFontSize =
                Number.parseFloat(pressureLabelComputed?.fontSize || '') > 0 ? pressureLabelComputed.fontSize : '6.4px';
              const syncedHumidityLabelLineHeight =
                Number.parseFloat(pressureLabelComputed?.lineHeight || '') > 0
                  ? pressureLabelComputed.lineHeight
                  : '6.4px';
              const syncedHumidityLabelLetterSpacing =
                pressureLabelComputed?.letterSpacing && pressureLabelComputed.letterSpacing !== 'normal'
                  ? pressureLabelComputed.letterSpacing
                  : '0px';

              const rawLabel = (labelNode.textContent || '').replace(/\s+/g, ' ').trim();
              const cleanLabel = rawLabel.replace(/[≈~]+/g, '').trim();
              const hasApprox = /[≈~]/.test(rawLabel) || /влаж|humid|feucht|волог|humedad/i.test(rawLabel);

              let approxNode = null;

              if (hasApprox) {
                const labelTextNode = document.createElement('span');
                labelTextNode.className = 'weather-header-card__humidity-label-text';
                labelTextNode.textContent = cleanLabel || rawLabel;
                labelTextNode.style.setProperty('display', 'inline-block', 'important');
                labelTextNode.style.setProperty('white-space', 'nowrap', 'important');
                labelTextNode.style.setProperty('text-align', 'left', 'important');
                labelTextNode.style.setProperty('transform', 'none', 'important');

                approxNode =
                  chipNode.querySelector(':scope > .weather-header-card__humidity-approx') ||
                  document.createElement('span');
                approxNode.className = 'weather-header-card__humidity-approx';
                approxNode.textContent = '≈';
                approxNode.style.setProperty('font-size', syncedHumidityLabelFontSize, 'important');
                approxNode.style.setProperty('line-height', syncedHumidityLabelLineHeight, 'important');
                approxNode.style.setProperty('font-weight', '400', 'important');
                approxNode.style.setProperty('margin-left', '0', 'important');
                approxNode.style.setProperty('letter-spacing', '0', 'important');
                approxNode.style.setProperty('transform', 'none', 'important');
                approxNode.style.setProperty('position', 'static', 'important');
                approxNode.style.setProperty('display', 'inline-flex', 'important');
                approxNode.style.setProperty('align-items', 'center', 'important');
                approxNode.style.setProperty('white-space', 'nowrap', 'important');
                approxNode.style.setProperty('pointer-events', 'none', 'important');

                labelNode.replaceChildren(labelTextNode);
              }

              labelNode.style.setProperty('display', 'inline-flex', 'important');
              labelNode.style.setProperty('align-items', 'center', 'important');
              labelNode.style.setProperty('justify-content', 'flex-start', 'important');
              labelNode.style.setProperty('gap', '0', 'important');
              labelNode.style.setProperty('width', 'auto', 'important');
              labelNode.style.setProperty('max-width', '100%', 'important');
              labelNode.style.setProperty('margin', '0', 'important');
              labelNode.style.setProperty('font-size', syncedHumidityLabelFontSize, 'important');
              labelNode.style.setProperty('line-height', syncedHumidityLabelLineHeight, 'important');
              labelNode.style.setProperty('letter-spacing', syncedHumidityLabelLetterSpacing, 'important');
              labelNode.style.setProperty('white-space', 'nowrap', 'important');
              labelNode.style.setProperty('text-align', 'left', 'important');
              labelNode.style.setProperty('justify-self', 'start', 'important');
              labelNode.style.setProperty('align-self', 'end', 'important');
              labelNode.style.setProperty('transform', 'none', 'important');

              if (approxNode instanceof HTMLElement && labelNode.parentElement === chipNode) {
                chipNode.insertBefore(approxNode, valueNode);
              }
            }

            chipNode.style.setProperty('display', 'inline-flex', 'important');
            chipNode.style.setProperty('position', 'static', 'important');
            chipNode.style.setProperty('align-items', 'end', 'important');
            chipNode.style.setProperty('row-gap', '0', 'important');
            chipNode.style.setProperty('column-gap', '1px', 'important');
            chipNode.style.setProperty('justify-content', 'flex-end', 'important');
            chipNode.style.setProperty('white-space', 'nowrap', 'important');
            chipNode.style.setProperty('text-align', 'left', 'important');
            chipNode.style.setProperty('padding-left', '0', 'important');
            chipNode.style.setProperty('padding-right', '0', 'important');
            chipNode.style.setProperty('width', '100%', 'important');
            chipNode.style.setProperty('max-width', '100%', 'important');
            chipNode.style.setProperty('align-self', 'stretch', 'important');
            chipNode.style.setProperty('flex', '0 0 auto', 'important');

            if (valueNode.parentElement === chipNode) {
              valueNode.style.setProperty('margin-left', 'auto', 'important');
            }

            valueNode.style.setProperty('justify-self', 'end', 'important');
            valueNode.style.setProperty('margin-left', 'auto', 'important');
          };

          const applyPressureFixedBlock = ({
            chipNode,
            valueNode,
            labelNode,
            pressureUnitText,
            pressureMetaNode,
            pressureMetaLabelNode,
            pressureMetaUnitNode,
          }) => {
            if (
              !(chipNode instanceof HTMLElement) ||
              !(valueNode instanceof HTMLElement) ||
              !(pressureMetaNode instanceof HTMLElement) ||
              !(pressureMetaLabelNode instanceof HTMLElement) ||
              !(pressureMetaUnitNode instanceof HTMLElement)
            ) {
              return;
            }

            pressureMetaLabelNode.textContent = (labelNode?.textContent || '').trim();
            pressureMetaUnitNode.textContent = pressureUnitText;
            pressureMetaNode.replaceChildren(pressureMetaLabelNode, pressureMetaUnitNode);

            const pressureSeparatorExisting = chipNode.querySelector(
              ':scope > .weather-header-card__pressure-separator'
            );
            const pressureSeparatorNode =
              pressureSeparatorExisting instanceof HTMLElement
                ? pressureSeparatorExisting
                : document.createElement('span');
            pressureSeparatorNode.className = 'weather-header-card__pressure-separator';
            pressureSeparatorNode.textContent = '≈';

            hydrateHeaderWeatherReadingsFromCache(host);
            valueNode.textContent = String(host?.__weatherPressureMmHg ?? '--');
            valueNode.style.setProperty('display', 'inline-flex', 'important');
            valueNode.style.setProperty('font-size', '15px', 'important');
            valueNode.style.setProperty('line-height', '0.92', 'important');
            valueNode.style.setProperty('font-weight', '400', 'important');
            valueNode.style.setProperty('letter-spacing', '0', 'important');
            valueNode.style.setProperty('margin', '0', 'important');
            valueNode.style.setProperty('white-space', 'nowrap', 'important');
            valueNode.style.setProperty('align-self', 'auto', 'important');
            valueNode.style.setProperty('align-items', 'center', 'important');
            valueNode.style.setProperty('justify-content', 'flex-end', 'important');
            valueNode.style.setProperty('text-align', 'right', 'important');

            pressureMetaNode.style.setProperty('display', 'inline-flex', 'important');
            pressureMetaNode.style.setProperty('flex-direction', 'column', 'important');
            pressureMetaNode.style.setProperty('align-items', 'flex-end', 'important');
            pressureMetaNode.style.setProperty('justify-content', 'center', 'important');
            pressureMetaNode.style.setProperty('row-gap', '2px', 'important');
            pressureMetaNode.style.setProperty('column-gap', '0', 'important');
            pressureMetaNode.style.setProperty('margin', '0', 'important');
            pressureMetaNode.style.setProperty('white-space', 'normal', 'important');
            pressureMetaNode.style.setProperty('width', 'max-content', 'important');
            pressureMetaNode.style.setProperty('text-align', 'right', 'important');
            pressureMetaNode.style.setProperty('transform', 'translate(0px, 2px)', 'important');

            pressureMetaLabelNode.style.setProperty('display', 'block', 'important');
            if (metaComputed) {
              pressureMetaLabelNode.style.setProperty('font-family', metaComputed.fontFamily, 'important');
              pressureMetaLabelNode.style.setProperty('font-weight', metaComputed.fontWeight, 'important');
              pressureMetaLabelNode.style.setProperty('text-transform', metaComputed.textTransform, 'important');
            } else {
              pressureMetaLabelNode.style.setProperty('font-weight', '400', 'important');
              pressureMetaLabelNode.style.setProperty('text-transform', 'uppercase', 'important');
            }
            pressureMetaLabelNode.style.setProperty('font-size', '6.4px', 'important');
            pressureMetaLabelNode.style.setProperty('line-height', '6.4px', 'important');
            pressureMetaLabelNode.style.setProperty('letter-spacing', '0', 'important');
            if (locationComputed) {
              pressureMetaLabelNode.style.setProperty('color', locationComputed.color, 'important');
              pressureMetaLabelNode.style.setProperty('opacity', locationComputed.opacity, 'important');
            } else {
              pressureMetaLabelNode.style.setProperty('opacity', '0.92', 'important');
            }
            pressureMetaLabelNode.style.setProperty('margin', '0', 'important');
            pressureMetaLabelNode.style.setProperty('text-align', 'right', 'important');
            pressureMetaLabelNode.style.setProperty('width', 'auto', 'important');
            pressureMetaLabelNode.style.setProperty('white-space', 'nowrap', 'important');

            const feelsLabelRef = root?.querySelector('.weather-header-card__feels-label');
            const feelsLabelComputed = feelsLabelRef ? window.getComputedStyle(feelsLabelRef) : null;

            pressureMetaUnitNode.style.setProperty('display', 'block', 'important');
            if (feelsLabelComputed) {
              pressureMetaUnitNode.style.setProperty('font-family', feelsLabelComputed.fontFamily, 'important');
              pressureMetaUnitNode.style.setProperty('font-weight', feelsLabelComputed.fontWeight, 'important');
            } else {
              pressureMetaUnitNode.style.setProperty('font-weight', '400', 'important');
            }
            pressureMetaUnitNode.style.setProperty('font-size', '5.8px', 'important');
            pressureMetaUnitNode.style.setProperty('line-height', '5.8px', 'important');
            pressureMetaUnitNode.style.setProperty('letter-spacing', '0.1px', 'important');
            pressureMetaUnitNode.style.setProperty('text-transform', 'none', 'important');
            pressureMetaUnitNode.style.setProperty('opacity', '0.96', 'important');
            pressureMetaUnitNode.style.setProperty('transform', 'translateY(0)', 'important');
            pressureMetaUnitNode.style.setProperty('margin', '0', 'important');
            pressureMetaUnitNode.style.setProperty('text-align', 'right', 'important');
            pressureMetaUnitNode.style.setProperty('width', 'auto', 'important');
            pressureMetaUnitNode.style.setProperty('white-space', 'nowrap', 'important');

            pressureSeparatorNode.style.setProperty('display', 'inline-flex', 'important');
            pressureSeparatorNode.style.setProperty('align-items', 'center', 'important');
            pressureSeparatorNode.style.setProperty('justify-content', 'center', 'important');
            pressureSeparatorNode.style.setProperty('font-size', '6.4px', 'important');
            pressureSeparatorNode.style.setProperty('line-height', '6.4px', 'important');
            pressureSeparatorNode.style.setProperty('font-weight', '400', 'important');
            pressureSeparatorNode.style.setProperty('letter-spacing', '0', 'important');
            pressureSeparatorNode.style.setProperty('margin', '0', 'important');
            pressureSeparatorNode.style.setProperty('padding', '0', 'important');
            pressureSeparatorNode.style.setProperty('opacity', '0.95', 'important');
            pressureSeparatorNode.style.setProperty('align-self', 'center', 'important');
            pressureSeparatorNode.style.setProperty('transform', 'translateY(0)', 'important');

            chipNode.style.setProperty('display', 'flex', 'important');
            chipNode.style.setProperty('flex-direction', 'row', 'important');
            chipNode.style.setProperty('align-items', 'center', 'important');
            chipNode.style.setProperty('justify-content', 'flex-end', 'important');
            chipNode.style.setProperty('row-gap', '0', 'important');
            chipNode.style.setProperty('column-gap', '3px', 'important');
            chipNode.style.setProperty('text-align', 'right', 'important');
            chipNode.style.setProperty('padding-left', '0', 'important');
            chipNode.style.setProperty('padding-right', '0', 'important');
            chipNode.style.setProperty('width', 'max-content', 'important');
            chipNode.style.setProperty('max-width', '100%', 'important');
            chipNode.style.setProperty('align-self', 'flex-end', 'important');
            chipNode.style.setProperty('flex', '0 0 auto', 'important');
            chipNode.dataset.weatherPressureLayout = 'reference';

            valueNode.style.setProperty('align-self', 'center', 'important');
            pressureMetaNode.style.setProperty('align-self', 'center', 'important');
            pressureMetaNode.style.setProperty('width', 'max-content', 'important');
            pressureMetaNode.style.setProperty('max-width', '100%', 'important');

            if (
              chipNode.children.length !== 3 ||
              chipNode.children[0] !== pressureMetaNode ||
              chipNode.children[1] !== pressureSeparatorNode ||
              chipNode.children[2] !== valueNode
            ) {
              chipNode.replaceChildren(pressureMetaNode, pressureSeparatorNode, valueNode);
            }

            const pressureValueWidth = Math.round((valueNode.getBoundingClientRect().width || 0) * 10) / 10;
            if (pressureValueWidth > 0) {
              const lockedPressureMetaWidth = `${pressureValueWidth}px`;
              pressureMetaNode.style.setProperty('width', lockedPressureMetaWidth, 'important');
              pressureMetaNode.style.setProperty('min-width', lockedPressureMetaWidth, 'important');
              pressureMetaNode.style.setProperty('max-width', lockedPressureMetaWidth, 'important');
            }

            const pressureMetaHeight = pressureMetaNode.getBoundingClientRect().height || 0;
            if (pressureMetaHeight > 0) {
              const targetPressureValueSizePx = Math.max(15.5, Math.round((pressureMetaHeight - 2) * 10) / 10 + 1);
              valueNode.style.setProperty('font-size', `${targetPressureValueSizePx}px`, 'important');
              valueNode.style.setProperty('min-height', `${Math.round(pressureMetaHeight * 10) / 10}px`, 'important');
              valueNode.style.setProperty('line-height', '1', 'important');
            }

            const pressureValueHeight = valueNode.getBoundingClientRect().height || 0;
            if (pressureValueHeight > 0) {
              const metaLabelComputed = window.getComputedStyle(pressureMetaLabelNode);
              const metaUnitComputed = window.getComputedStyle(pressureMetaUnitNode);
              const baseLabelFontSize = Number.parseFloat(metaLabelComputed.fontSize) || 8;
              const baseUnitFontSize = Number.parseFloat(metaUnitComputed.fontSize) || 5;
              const baseLabelLineHeight = Number.parseFloat(metaLabelComputed.lineHeight) || baseLabelFontSize;
              const baseUnitLineHeight = Number.parseFloat(metaUnitComputed.lineHeight) || baseUnitFontSize;
              const baseLabelLetterSpacing = Number.parseFloat(metaLabelComputed.letterSpacing) || 0;
              const baseUnitLetterSpacing = Number.parseFloat(metaUnitComputed.letterSpacing) || 0;

              const totalMetaLineHeight = baseLabelLineHeight + baseUnitLineHeight;
              if (totalMetaLineHeight > pressureValueHeight) {
                const fitRatio = Math.max(0.72, pressureValueHeight / totalMetaLineHeight);
                const fittedLabelFontSize = Math.max(6.2, Math.round(baseLabelFontSize * fitRatio * 100) / 100);
                const fittedUnitFontSize = Math.max(4.1, Math.round(baseUnitFontSize * fitRatio * 100) / 100);
                const fittedLabelLineHeight = Math.max(6.2, Math.round(baseLabelLineHeight * fitRatio * 100) / 100);
                const fittedUnitLineHeight = Math.max(4.1, Math.round(baseUnitLineHeight * fitRatio * 100) / 100);
                const fittedLabelLetterSpacing = Math.round(baseLabelLetterSpacing * fitRatio * 100) / 100;
                const fittedUnitLetterSpacing = Math.round(baseUnitLetterSpacing * fitRatio * 100) / 100;

                pressureMetaLabelNode.style.setProperty('font-size', `${fittedLabelFontSize}px`, 'important');
                pressureMetaLabelNode.style.setProperty('line-height', `${fittedLabelLineHeight}px`, 'important');
                pressureMetaLabelNode.style.setProperty('letter-spacing', `${fittedLabelLetterSpacing}px`, 'important');

                pressureMetaUnitNode.style.setProperty('font-size', `${fittedUnitFontSize}px`, 'important');
                pressureMetaUnitNode.style.setProperty('line-height', `${fittedUnitLineHeight}px`, 'important');
                pressureMetaUnitNode.style.setProperty('letter-spacing', `${fittedUnitLetterSpacing}px`, 'important');
              }

              const lockedPressureHeight = `${Math.round(pressureValueHeight * 10) / 10}px`;
              pressureMetaNode.style.setProperty('height', lockedPressureHeight, 'important');
              pressureMetaNode.style.setProperty('min-height', lockedPressureHeight, 'important');
              pressureMetaNode.style.setProperty('max-height', lockedPressureHeight, 'important');
            }
          };

          const parts = Array.from(chip.children).filter(el => el instanceof HTMLElement);
          let labelEl = parts[0] || null;
          let valueEl = parts[parts.length - 1] || null;
          const chipText = (chip.textContent || '').toLowerCase();
          const isPressureChip = /pressure|давлен|тиск|druck|presion/.test(chipText);
          const isHumidityChip = /humid|влаж|feucht|волог|umid|humedad/.test(chipText);

          if (
            isPressureChip &&
            chip.dataset.weatherPressureLayout === 'reference' &&
            chip.querySelector(':scope > .weather-header-card__pressure-meta') instanceof HTMLElement &&
            chip.querySelector(':scope > .weather-header-card__pressure-separator') instanceof HTMLElement &&
            chip.querySelector(':scope > span:last-child') instanceof HTMLElement
          ) {
            chip.dataset.weatherTypographyReady = 'true';
            return;
          }

          if (isPressureChip) {
            const pressureValueNode = chip.querySelector(':scope > span:last-child');
            const pressureMetaLabelNode = chip.querySelector(':scope .weather-header-card__pressure-meta-label');
            const pressureSeparatorNode = chip.querySelector(':scope > .weather-header-card__pressure-separator');

            if (pressureSeparatorNode instanceof HTMLElement && pressureValueNode instanceof HTMLElement) {
              valueEl = pressureValueNode;
            }

            if (pressureMetaLabelNode instanceof HTMLElement) {
              labelEl = pressureMetaLabelNode;
            }
          }

          if (labelEl instanceof HTMLElement) {
            if (metaComputed) {
              labelEl.style.setProperty('font-family', metaComputed.fontFamily, 'important');
              labelEl.style.setProperty('font-size', metaComputed.fontSize, 'important');
              labelEl.style.setProperty('font-weight', metaComputed.fontWeight, 'important');
              labelEl.style.setProperty('line-height', metaComputed.lineHeight, 'important');
              labelEl.style.setProperty('letter-spacing', metaComputed.letterSpacing, 'important');
              labelEl.style.setProperty('text-transform', metaComputed.textTransform, 'important');
            }
            labelEl.style.setProperty('opacity', '0.92', 'important');
            labelEl.style.setProperty('margin', '0 0 1px 0', 'important');

            if (isHumidityChip) {
              labelEl.style.setProperty('font-size', '6.4px', 'important');
              labelEl.style.setProperty('line-height', '6.4px', 'important');
              labelEl.style.setProperty('letter-spacing', '0', 'important');
              labelEl.style.setProperty('font-weight', '400', 'important');
            }

            if (isPressureChip) {
              if (metaComputed) {
                labelEl.style.setProperty('font-family', metaComputed.fontFamily, 'important');
                labelEl.style.setProperty('font-size', metaComputed.fontSize, 'important');
                labelEl.style.setProperty('line-height', metaComputed.lineHeight, 'important');
              }
              if (locationComputed) {
                labelEl.style.setProperty('color', locationComputed.color, 'important');
                labelEl.style.setProperty('opacity', locationComputed.opacity, 'important');
              }
            }

            if (isHumidityChip) {
              const pressureLabelRef = root?.querySelector('.weather-header-card__pressure-meta-label');
              const pressureLabelComputed =
                pressureLabelRef instanceof HTMLElement ? window.getComputedStyle(pressureLabelRef) : null;
              if (pressureLabelComputed) {
                labelEl.style.setProperty('font-family', pressureLabelComputed.fontFamily, 'important');
                labelEl.style.setProperty('font-size', pressureLabelComputed.fontSize, 'important');
                labelEl.style.setProperty('line-height', pressureLabelComputed.lineHeight, 'important');
                labelEl.style.setProperty('font-weight', pressureLabelComputed.fontWeight, 'important');
                labelEl.style.setProperty('letter-spacing', pressureLabelComputed.letterSpacing, 'important');
              } else {
                labelEl.style.setProperty('font-size', '6.4px', 'important');
                labelEl.style.setProperty('line-height', '6.4px', 'important');
                labelEl.style.setProperty('letter-spacing', '0', 'important');
                labelEl.style.setProperty('font-weight', '400', 'important');
              }
              labelEl.style.setProperty('text-transform', 'uppercase', 'important');
              if (locationComputed) {
                labelEl.style.setProperty('color', locationComputed.color, 'important');
                labelEl.style.setProperty('opacity', locationComputed.opacity, 'important');
              }
            }

            if (isHumidityChip) {
              const humidityLabelRaw = (labelEl.textContent || '').replace(/\s*[~≈]\s*$/u, '').trim();
              labelEl.textContent = `${humidityLabelRaw} ≈`;
            }
          }

          if (valueEl instanceof HTMLElement) {
            const rawValue = (valueEl.textContent || '').trim();
            const valueMatch = rawValue.match(/^(-?\d+(?:[.,]\d+)?|--)(.*)$/);

            if (isPressureChip && valueMatch) {
              const pressureUnitText = getHeaderWeatherPressureUnitText(host);
              let pressureMeta = chip.querySelector('.weather-header-card__pressure-meta');
              let pressureMetaLabel = pressureMeta?.querySelector('.weather-header-card__pressure-meta-label') || null;
              let pressureMetaUnit = pressureMeta?.querySelector('.weather-header-card__pressure-meta-unit') || null;

              if (!(pressureMeta instanceof HTMLElement)) {
                pressureMeta = document.createElement('span');
                pressureMeta.className = 'weather-header-card__pressure-meta';
              }
              if (!(pressureMetaLabel instanceof HTMLElement)) {
                pressureMetaLabel = document.createElement('span');
                pressureMetaLabel.className = 'weather-header-card__pressure-meta-label';
              }
              if (!(pressureMetaUnit instanceof HTMLElement)) {
                pressureMetaUnit = document.createElement('span');
                pressureMetaUnit.className = 'weather-header-card__pressure-meta-unit';
              }

              applyPressureFixedBlock({
                chipNode: chip,
                valueNode: valueEl,
                labelNode: labelEl,
                pressureUnitText,
                pressureMetaNode: pressureMeta,
                pressureMetaLabelNode: pressureMetaLabel,
                pressureMetaUnitNode: pressureMetaUnit,
              });

              chip.dataset.weatherTypographyReady = 'true';
              return;
            }

            if (tempComputed && !isPressureChip) {
              const tempSize = Number.parseFloat(tempComputed.fontSize) || 22;
              const resolvedValueSize = `${Math.max(12.5, Math.min(15.5, tempSize * 0.58)).toFixed(2)}px`;
              valueEl.style.setProperty('font-family', tempComputed.fontFamily, 'important');
              valueEl.style.setProperty('font-weight', tempComputed.fontWeight, 'important');
              valueEl.style.setProperty('line-height', '12px', 'important');
              valueEl.style.setProperty('font-size', resolvedValueSize, 'important');
            }

            valueEl.style.setProperty('letter-spacing', '0', 'important');
            valueEl.style.setProperty('text-transform', 'none', 'important');
            valueEl.style.setProperty('display', 'flex', 'important');
            valueEl.style.setProperty('align-items', 'baseline', 'important');
            valueEl.style.setProperty('justify-content', 'flex-end', 'important');
            valueEl.style.setProperty('flex-wrap', 'nowrap', 'important');
            valueEl.style.setProperty('gap', '1px', 'important');
            valueEl.style.setProperty('white-space', 'nowrap', 'important');
            valueEl.style.setProperty('margin', '0 0 1px 0', 'important');

            if (isHumidityChip) {
              valueEl.style.setProperty('font-size', '12.5px', 'important');
              valueEl.style.setProperty('line-height', '12.5px', 'important');
              valueEl.style.setProperty('font-weight', '400', 'important');
            }

            if (valueMatch) {
              const numberPart = document.createElement('span');
              const unitPart = document.createElement('span');
              const valueBaseSizePx =
                Number.parseFloat(valueEl.style.fontSize || window.getComputedStyle(valueEl).fontSize) || 13.5;

              numberPart.textContent = valueMatch[1].replace(',', '.');
              numberPart.style.setProperty('display', 'inline', 'important');
              numberPart.style.setProperty('line-height', '1', 'important');

              let unitText = valueMatch[2].trim();
              if (isPressureChip) {
                unitText = normalizePressureUnit(unitText);
              }
              unitPart.textContent = unitText;
              unitPart.style.setProperty('display', 'inline-block', 'important');
              unitPart.style.setProperty('line-height', '1', 'important');
              if (isHeaderWeatherCelsiusUnitText(unitText)) {
                syncHeaderWeatherCelsiusUnitTopToDigit(unitPart, numberPart);
              } else {
                unitPart.style.setProperty('font-size', unitText.length <= 2 ? '0.58em' : '0.66em', 'important');
                unitPart.style.setProperty(
                  'transform',
                  unitText.length <= 2 ? 'translateY(-0.42em)' : 'translateY(-0.14em)',
                  'important'
                );
              }
              unitPart.style.setProperty('text-transform', 'none', 'important');
              unitPart.style.setProperty('font-variant', 'normal', 'important');
              unitPart.style.setProperty('font-variant-caps', 'normal', 'important');
              unitPart.style.setProperty('font-feature-settings', '"smcp" 0, "c2sc" 0', 'important');
              if (isPressureChip) {
                numberPart.style.setProperty('font-size', `${valueBaseSizePx.toFixed(2)}px`, 'important');
                unitPart.style.setProperty('font-size', '5px', 'important');
                unitPart.style.setProperty('transform', 'translateY(0)', 'important');
                unitPart.style.setProperty('line-height', '1', 'important');
                unitPart.style.setProperty('margin-left', '1px', 'important');
                valueEl.style.setProperty('gap', '1px', 'important');
                valueEl.style.setProperty('align-items', 'flex-end', 'important');
              }
              unitPart.style.setProperty('letter-spacing', '0', 'important');
              unitPart.style.setProperty('opacity', '0.96', 'important');

              if (isHumidityChip) {
                applyHumidityFixedBlock({
                  chipNode: chip,
                  valueNode: valueEl,
                  numberNode: numberPart,
                  unitNode: unitPart,
                  valueBaseSizePx,
                });
              }

              valueEl.replaceChildren(numberPart, unitPart);
            }
          }

          chip.dataset.weatherTypographyReady = 'true';
        };

        const windChip = allChips.find(chip => /wind|ветер|вітер/i.test(chip.textContent || '')) || null;
        // Metrics are moved out of `chips` after the first pass. Reuse those
        // rows instead of treating their second child (the ≈ sign) as a value.
        let humidityChip =
          root.querySelector('[data-weather-metric="humidity"], .weather-header-card__chip--humidity-fallback') ||
          allChips.find(chip => /humid|влаж|feucht|волог|umid|humedad/i.test(chip.textContent || '')) || null;
        let pressureChip =
          root.querySelector('[data-weather-metric="pressure"], .weather-header-card__chip--pressure-fallback') ||
          allChips.find(chip => /pressure|давлен|тиск|druck|presion/i.test(chip.textContent || '')) || null;
        // Always render humidity row; value is sourced from menu humidity item when available.
        if (!humidityChip && root) {
          const lang = (document.documentElement.lang || 'ru').toLowerCase();
          const labelByLang = {
            ru: 'ВЛАЖНОСТЬ',
            uk: 'ВОЛОГІСТЬ',
            de: 'LUFTFEUCHTE',
            en: 'HUMIDITY',
          };
          const fallbackLabel = labelByLang[lang] || 'HUMIDITY';

          let fallbackChip = root.querySelector('.weather-header-card__chip--humidity-fallback');
          if (!(fallbackChip instanceof HTMLElement)) {
            fallbackChip = document.createElement('div');
            fallbackChip.className = 'weather-header-card__chip weather-header-card__chip--humidity-fallback';
            const labelEl = document.createElement('span');
            const valueEl = document.createElement('span');
            fallbackChip.append(labelEl, valueEl);
          }

          const children = Array.from(fallbackChip.children).filter(el => el instanceof HTMLElement);
          const labelEl = children[0];
          const valueEl = children[1];
          if (labelEl instanceof HTMLElement && valueEl instanceof HTMLElement) {
            labelEl.textContent = fallbackLabel;
            valueEl.textContent = host?.__weatherHumidityValue || '--';
          }

          humidityChip = fallbackChip;
        }

        if (humidityChip && root) {
          const syncHumidityValue = () => {
            hydrateHeaderWeatherReadingsFromCache(host);

            updateHeaderWeatherHumidityValue(humidityChip, host?.__weatherHumidityValue || '--');

            return Boolean(host?.__weatherHumidityValue && host.__weatherHumidityValue !== '--');
          };

          const hasHumidityNow = syncHumidityValue();

          // Short bounded retries so humidity appears immediately after async menu rendering.
          if (host) {
            if (host.__weatherHumidityRetryTimer) {
              window.clearTimeout(host.__weatherHumidityRetryTimer);
              host.__weatherHumidityRetryTimer = null;
            }

            if (!hasHumidityNow) {
              let attempts = 0;
              const retrySync = () => {
                attempts += 1;
                const ok = syncHumidityValue();
                if (ok || attempts >= 8) {
                  host.__weatherHumidityRetryTimer = null;
                  return;
                }
                host.__weatherHumidityRetryTimer = window.setTimeout(retrySync, 250);
              };

              host.__weatherHumidityRetryTimer = window.setTimeout(retrySync, 120);
            }
          }
        }

        // Pressure row: keep a strict locale-specific unit and never mix formats.
        if (!pressureChip && root) {
          const lang = getHeaderWeatherPressureLang(host);
          const labelByLang = {
            ru: 'ДАВЛЕНИЕ',
            uk: 'АТМОСФЕРНИЙ ТИСК',
            de: 'LUFTDRUCK',
            en: 'PRESSURE',
          };
          const fallbackLabel = labelByLang[lang] || 'PRESSURE';
          const fallbackValue = formatHeaderWeatherPressureValue(host, host?.__weatherPressureMmHg);

          let fallbackChip = root.querySelector('.weather-header-card__chip--pressure-fallback');
          if (!(fallbackChip instanceof HTMLElement)) {
            fallbackChip = document.createElement('div');
            fallbackChip.className = 'weather-header-card__chip weather-header-card__chip--pressure-fallback';
            const labelEl = document.createElement('span');
            const valueEl = document.createElement('span');
            fallbackChip.append(labelEl, valueEl);
          }

          const children = Array.from(fallbackChip.children).filter(el => el instanceof HTMLElement);
          const labelEl = children[0];
          const valueEl = children[1];
          if (labelEl instanceof HTMLElement && valueEl instanceof HTMLElement) {
            labelEl.textContent = fallbackLabel;
            valueEl.textContent = fallbackValue;
          }

          pressureChip = fallbackChip;
        }

        if (pressureChip && root) {
          hydrateHeaderWeatherReadingsFromCache(host);

          const valueEl = pressureChip.lastElementChild;
          if (valueEl instanceof HTMLElement) {
            const nextPressureValue = formatHeaderWeatherPressureValue(host, host?.__weatherPressureMmHg);
            const nextPressureMatch = nextPressureValue.match(/^(-?\d+(?:[.,]\d+)?|--)(.*)$/);
            if (pressureChip.dataset.weatherPressureLayout === 'reference' && nextPressureMatch) {
              const nextPressureNumber = nextPressureMatch[1] === '--' ? '--' : nextPressureMatch[1].replace(',', '.');
              if (valueEl.textContent !== nextPressureNumber) {
                valueEl.textContent = nextPressureNumber;
              }
            } else if (valueEl.textContent !== nextPressureValue) {
              valueEl.textContent = nextPressureValue;
              delete pressureChip.dataset.weatherTypographyReady;
            }
          }
        }

        layoutPressureChip = pressureChip;
        layoutHumidityChip = humidityChip;

        if (tempRow instanceof HTMLElement) {
          sanitizeHeaderWeatherBottomRow(tempRow, chips);
        }

        if (humidityChip) {
          normalizeInlineText(humidityChip);

          humidityChip.style.setProperty('display', 'flex', 'important');
          humidityChip.style.setProperty('flex-direction', 'row', 'important');
          humidityChip.style.setProperty('align-items', 'baseline', 'important');
          humidityChip.style.setProperty('justify-content', 'flex-end', 'important');
          humidityChip.style.setProperty('column-gap', '4px', 'important');

          Array.from(humidityChip.children).forEach(child => {
            if (!(child instanceof HTMLElement)) {
              return;
            }
            normalizeInlineText(child);
            child.style.setProperty('display', 'inline-block', 'important');
            child.style.setProperty('width', 'auto', 'important');
            child.style.setProperty('white-space', 'nowrap', 'important');
            child.style.setProperty('text-align', 'right', 'important');
            child.style.setProperty('margin', '0', 'important');
          });

          applyChipTypography(humidityChip);
        }

        if (pressureChip) {
          normalizeInlineText(pressureChip);

          if (pressureChip.dataset.weatherPressureLayout !== 'reference') {
            delete pressureChip.dataset.weatherTypographyReady;
          }

          pressureChip.style.setProperty('display', 'inline-flex', 'important');
          const isReferencePressureLayout = pressureChip.dataset.weatherPressureLayout === 'reference';
          pressureChip.style.setProperty('flex-direction', isReferencePressureLayout ? 'row' : 'column', 'important');
          pressureChip.style.setProperty(
            'align-items',
            isReferencePressureLayout ? 'flex-end' : 'flex-end',
            'important'
          );
          pressureChip.style.setProperty(
            'justify-content',
            isReferencePressureLayout ? 'flex-end' : 'flex-start',
            'important'
          );
          pressureChip.style.setProperty('column-gap', isReferencePressureLayout ? '8px' : '0', 'important');

          if (pressureChip.dataset.weatherPressureLayout === 'reference') {
            const pressureValueNode = pressureChip.querySelector(':scope > span:last-child');
            const pressureMetaNode = pressureChip.querySelector(':scope > .weather-header-card__pressure-meta');
            if (pressureValueNode instanceof HTMLElement) {
              pressureValueNode.style.setProperty('display', 'block', 'important');
              pressureValueNode.style.setProperty('font-size', '10.5px', 'important');
              pressureValueNode.style.setProperty('line-height', '0.92', 'important');
              pressureValueNode.style.setProperty('font-weight', '300', 'important');
              pressureValueNode.style.setProperty('white-space', 'nowrap', 'important');
              pressureValueNode.style.setProperty('margin', '0', 'important');
              pressureValueNode.style.setProperty('align-self', 'flex-end', 'important');
              pressureValueNode.style.setProperty('text-align', 'right', 'important');
            }
            if (pressureMetaNode instanceof HTMLElement) {
              pressureMetaNode.style.setProperty('display', 'flex', 'important');
              pressureMetaNode.style.setProperty('flex-direction', 'column', 'important');
              pressureMetaNode.style.setProperty('align-items', 'flex-end', 'important');
              pressureMetaNode.style.setProperty('justify-content', 'flex-start', 'important');
              pressureMetaNode.style.setProperty('text-align', 'right', 'important');
              pressureMetaNode.style.setProperty('row-gap', '0', 'important');
            }
          } else {
            Array.from(pressureChip.children).forEach(child => {
              if (!(child instanceof HTMLElement)) {
                return;
              }
              normalizeInlineText(child);
              child.style.setProperty('display', 'block', 'important');
              child.style.setProperty('width', 'auto', 'important');
              child.style.setProperty('white-space', 'nowrap', 'important');
              child.style.setProperty('text-align', 'right', 'important');
            });

            const pressureChildren = Array.from(pressureChip.children).filter(child => child instanceof HTMLElement);
            const pressureLabel = pressureChildren[0] || null;
            if (pressureLabel instanceof HTMLElement) {
              pressureLabel.style.setProperty('display', 'block', 'important');
              pressureLabel.style.setProperty('width', 'max-content', 'important');
              pressureLabel.style.setProperty('margin-left', 'auto', 'important');
              pressureLabel.style.setProperty('text-align', 'right', 'important');
            }
          }

          applyChipTypography(pressureChip);
        }

        if (windChip) {
          windChip.dataset.weatherMetric = 'wind';
          windChip.style.setProperty('display', 'none', 'important');
        }

        const tempRowChips = tempRow?.querySelector('.weather-header-card__chips');
        if (tempRowChips instanceof HTMLElement) {
          tempRowChips.style.setProperty('display', 'flex', 'important');
          Array.from(tempRowChips.querySelectorAll('.weather-header-card__chip')).forEach(chip => {
            if (/wind|ветер|вітер/i.test(chip.textContent || '')) {
              chip.dataset.weatherMetric = 'wind';
              chip.style.setProperty('display', 'none', 'important');
              return;
            }
            if (/gef|ощущ|feels|відчува|apparent/i.test(chip.textContent || '')) {
              chip.classList.add('weather-header-card__chip--feels-like');
            }
          });
        }

        if (!chips.children.length) {
          chips.style.setProperty('display', 'none', 'important');
        }
      }

      if (rightColumn instanceof HTMLElement) {
        rightColumn.style.setProperty('display', showMetrics ? 'flex' : 'none', 'important');
        const metricChipPool = [
          ...Array.from(rightColumn.querySelectorAll('.weather-header-card__chip')),
          ...(chips instanceof HTMLElement ? Array.from(chips.querySelectorAll('.weather-header-card__chip')) : []),
          ...Array.from(
            root.querySelectorAll(
              '.weather-header-card__chip--pressure-fallback, .weather-header-card__chip--humidity-fallback'
            )
          ),
        ];
        const pressureChipForLayout =
          layoutPressureChip ||
          rightColumn.querySelector('.weather-header-card__chip--pressure-fallback') ||
          metricChipPool.find(chip => /pressure|давлен|тиск|druck|presion/i.test(chip.textContent || '')) ||
          null;
        const humidityChipForLayout =
          layoutHumidityChip ||
          rightColumn.querySelector('.weather-header-card__chip--humidity-fallback') ||
          metricChipPool.find(chip => /humid|влаж|feucht|волог|umid|humedad/i.test(chip.textContent || '')) ||
          null;

        syncHeaderWeatherRightColumnAlign(host, {
          rightColumn,
          condition,
          pressureChip: pressureChipForLayout,
          humidityChip: humidityChipForLayout,
          infoPanel,
          titleBlock,
          tempRow,
        });

        rightColumn.style.setProperty('display', showMetrics ? 'flex' : 'none', 'important');
        rightColumn.style.setProperty('visibility', showMetrics ? 'visible' : 'hidden', 'important');
        rightColumn.style.setProperty('pointer-events', showMetrics ? 'auto' : 'none', 'important');
        rightColumn.setAttribute('aria-hidden', showMetrics ? 'false' : 'true');

        const rightColumnMetrics = rightColumn.querySelectorAll(
          '.weather-header-card__chip, .weather-header-card__condition'
        );
        rightColumnMetrics.forEach(metricNode => {
          if (!(metricNode instanceof HTMLElement)) {
            return;
          }
          metricNode.style.setProperty('display', showMetrics ? 'flex' : 'none', 'important');
          metricNode.style.setProperty('visibility', showMetrics ? 'visible' : 'hidden', 'important');
          metricNode.setAttribute('aria-hidden', showMetrics ? 'false' : 'true');
        });
      }

      refreshHeaderWeatherPreviewValues(host);

      let feelsLikeChipForAlign = null;
      const previewTempHost = tempRow instanceof HTMLElement ? tempRow : bottom instanceof HTMLElement ? bottom : null;
      if (previewTempHost instanceof HTMLElement) {
        const strayFeelsChip = content?.querySelector('.weather-header-card__chip--feels-like');
        const tempRowChipsForFeels = previewTempHost.querySelector('.weather-header-card__chips');
        if (strayFeelsChip instanceof HTMLElement && tempRowChipsForFeels instanceof HTMLElement) {
          tempRowChipsForFeels.appendChild(strayFeelsChip);
        }
        feelsLikeChipForAlign = applyHeaderWeatherFeelsLikePreview(host, {
          tempRow: previewTempHost,
          chips,
          root,
          infoPanel,
        });
        ensureHeaderWeatherInfoPanel(root, topRow, titleBlock, bottom);
        if (feelsLikeChipForAlign instanceof HTMLElement) {
          const feelsLabel = feelsLikeChipForAlign.querySelector('.weather-header-card__feels-label');
          if (feelsLabel instanceof HTMLElement) {
            alignHeaderWeatherFeelsLikeRow(feelsLikeChipForAlign, feelsLabel, {
              root,
              tempRow: previewTempHost,
              eyebrow,
              locationLabel,
              locationCurrent,
            });
          }
        }
      }

      syncHeaderWeatherLeftTextColumn(host, {
        eyebrow,
        titleBlock,
        locationRow,
        locationLabel,
        meta,
        tempRow,
        locationCurrent,
        infoPanel,
        feelsLikeChip: feelsLikeChipForAlign,
      });
      runHeaderWeatherPostLayoutPass(() => syncHeaderWeatherMetaWidthToEyebrow(host, { eyebrow, meta }), 4);

      ensureHeaderWeatherMenuToggleAnchor(root, card);

      if (feelsLikeChipForAlign instanceof HTMLElement) {
        const feelsLabelFinal = feelsLikeChipForAlign.querySelector('.weather-header-card__feels-label');
        if (feelsLabelFinal instanceof HTMLElement) {
          alignHeaderWeatherFeelsLikeRow(feelsLikeChipForAlign, feelsLabelFinal, {
            root,
            tempRow,
            eyebrow,
            locationLabel,
            locationCurrent,
          });
        }
      }

      const finalizedFeelsChip = ensureHeaderWeatherCollapsedFeelsFallback(host, root);
      if (finalizedFeelsChip instanceof HTMLElement) {
        const finalFeelsLabel = finalizedFeelsChip.querySelector('.weather-header-card__feels-label');
        if (finalFeelsLabel instanceof HTMLElement) {
          alignHeaderWeatherFeelsLikeRow(finalizedFeelsChip, finalFeelsLabel, {
            root,
            tempRow,
            eyebrow,
            locationLabel,
            locationCurrent,
          });
        }
      }

      const finalFeelsChipForBaseline =
        finalizedFeelsChip instanceof HTMLElement ? finalizedFeelsChip : feelsLikeChipForAlign;
      if (finalFeelsChipForBaseline instanceof HTMLElement) {
        const applyFinalFeelsBaseline = () => {
          const mainTempNode =
            tempRow?.querySelector('.weather-header-card__temperature') ||
            bottom?.querySelector('.weather-header-card__temperature') ||
            root.querySelector('.weather-header-card__temperature');
          const finalFeelsValueRow = finalFeelsChipForBaseline.querySelector(
            '.weather-header-card__feels-value, .weather-header-card__feels-row'
          );

          if (!(mainTempNode instanceof HTMLElement) || !(finalFeelsValueRow instanceof HTMLElement)) {
            return;
          }

          syncHeaderWeatherFeelsBaseline(finalFeelsChipForBaseline, mainTempNode, finalFeelsValueRow);
        };

        runHeaderWeatherPostLayoutPass(applyFinalFeelsBaseline, 2);
      } else {
        scheduleHeaderWeatherPlacementRetry(host);
      }

      const syncPressureLabelToLocationColor = () => {
        const finalLocationLabelNode = root.querySelector('.weather-header-card__location');
        const finalPressureMetaLabelNode = root.querySelector('.weather-header-card__pressure-meta-label');
        if (!(finalLocationLabelNode instanceof HTMLElement) || !(finalPressureMetaLabelNode instanceof HTMLElement)) {
          return;
        }

        const locationFinalComputed = window.getComputedStyle(finalLocationLabelNode);
        finalPressureMetaLabelNode.style.setProperty('color', locationFinalComputed.color, 'important');
        finalPressureMetaLabelNode.style.setProperty('opacity', locationFinalComputed.opacity, 'important');
      };
      runHeaderWeatherPostLayoutPass(syncPressureLabelToLocationColor, 2);

      const setImportantStyles = (node, styles) => {
        if (!(node instanceof HTMLElement)) {
          return;
        }

        Object.entries(styles).forEach(([property, value]) => {
          node.style.setProperty(property, value, 'important');
        });
      };

      const syncPressureAndHumidityLabels = () => {
        const metricLang = getHeaderWeatherPressureLang(host);
        const feelsLabel = root.querySelector('.weather-header-card__feels-label');
        const labelFontFamily = feelsLabel ? window.getComputedStyle(feelsLabel).fontFamily : 'Inter, sans-serif';
        const METRIC_ROW_SHIFT_X_PX = 0;
        const APPROX_COLUMN_PX = 5;
        const VALUE_COLUMN_WIDTH_PX = 24.3;
        const METRIC_COLUMN_GAP_PX = 2.4;
        const PRESSURE_META_HEIGHT_PX = 17;
        const HUMIDITY_LABEL_AND_APPROX_SHIFT_Y_PX = 3.2;
        const conditionNode = root.querySelector('.weather-header-card__right-column .weather-header-card__condition');
        const finalPressureChipNode = root.querySelector(
          '.weather-header-card__chip[data-weather-metric="pressure"], .weather-header-card__chip--pressure-fallback'
        );
        const finalHumidityChipNode = root.querySelector(
          '.weather-header-card__chip[data-weather-metric="humidity"], .weather-header-card__chip--humidity-fallback'
        );

        const setMetricRowStyles = (node, order) => {
          setImportantStyles(node, {
            display: 'grid',
            'grid-template-columns': `max-content ${APPROX_COLUMN_PX}px ${VALUE_COLUMN_WIDTH_PX}px`,
            'column-gap': `${METRIC_COLUMN_GAP_PX}px`,
            'align-items': 'center',
            'justify-items': 'stretch',
            'justify-content': 'end',
            width: 'max-content',
            'min-width': '0',
            'max-width': '100%',
            'align-self': 'flex-end',
            position: 'relative',
            inset: 'auto 0 auto auto',
            transform: METRIC_ROW_SHIFT_X_PX === 0 ? 'none' : `translateX(${METRIC_ROW_SHIFT_X_PX}px)`,
            margin: '0',
            padding: '0',
            'text-align': 'right',
            'white-space': 'nowrap',
            order: String(order),
          });
        };

        if (conditionNode instanceof HTMLElement) {
          setImportantStyles(conditionNode, {
            display: 'flex',
            'flex-direction': 'column',
            'align-items': 'flex-end',
            'justify-content': 'flex-start',
            width: '100%',
            'min-width': '0',
            'max-width': '100%',
            'align-self': 'stretch',
            margin: '0',
            padding: '0',
            transform: 'none',
            'text-align': 'right',
            'white-space': 'normal',
            order: '0',
          });

          conditionNode.querySelectorAll('.weather-header-card__condition-line').forEach(line => {
            setImportantStyles(line, {
              display: 'block',
              width: '100%',
              'max-width': '100%',
              margin: '0',
              padding: '0',
              'text-align': 'right',
              'white-space': 'nowrap',
            });
          });
        }

        const setMetricLabelStyles = (node, sizePx = HEADER_WEATHER_FEELS_LABEL_FONT_SIZE_PX) => {
          setImportantStyles(node, {
            'grid-column': '1',
            display: 'inline-flex',
            'align-items': 'center',
            'justify-content': 'flex-end',
            'justify-self': 'end',
            'align-self': 'center',
            width: 'max-content',
            'min-width': '0',
            'max-width': '100%',
            margin: '0',
            'font-family': labelFontFamily,
            'font-size': `${sizePx}px`,
            'line-height': `${sizePx}px`,
            'font-weight': '400',
            'letter-spacing': `${HEADER_WEATHER_FEELS_LABEL_LETTER_SPACING_PX}px`,
            'text-transform': 'uppercase',
            'text-align': 'right',
            'white-space': 'nowrap',
            transform: 'none',
          });
        };

        const setApproxStyles = (node, translateYPx = 0) => {
          setImportantStyles(node, {
            'grid-column': '2',
            position: 'static',
            display: 'inline-flex',
            'align-items': 'center',
            'justify-content': 'center',
            'justify-self': 'center',
            'align-self': 'center',
            width: `${APPROX_COLUMN_PX}px`,
            'min-width': `${APPROX_COLUMN_PX}px`,
            'max-width': `${APPROX_COLUMN_PX}px`,
            margin: '0',
            padding: '0',
            'font-size': '7px',
            'line-height': '6px',
            'font-weight': '400',
            'letter-spacing': '0',
            'text-align': 'center',
            'white-space': 'nowrap',
            transform: `translateY(${translateYPx}px)`,
            'pointer-events': 'none',
          });
        };

        const setMetricValueStyles = (node, fontSizePx, letterSpacingPx = 0, translateYPx = 0, lineHeightPx = null) => {
          setImportantStyles(node, {
            'grid-column': '3',
            display: 'inline-flex',
            'align-items': 'center',
            'justify-content': 'flex-end',
            'justify-self': 'end',
            'align-self': 'center',
            width: `${VALUE_COLUMN_WIDTH_PX}px`,
            'min-width': `${VALUE_COLUMN_WIDTH_PX}px`,
            'max-width': `${VALUE_COLUMN_WIDTH_PX}px`,
            margin: '0',
            'font-size': `${fontSizePx}px`,
            'line-height': lineHeightPx === null ? `${fontSizePx}px` : `${lineHeightPx}px`,
            'font-weight': '400',
            'letter-spacing': `${letterSpacingPx}px`,
            'text-align': 'right',
            'white-space': 'nowrap',
            transform: translateYPx === 0 ? 'none' : `translateY(${translateYPx}px)`,
          });
        };

        if (finalPressureChipNode instanceof HTMLElement) {
          const finalPressureSeparatorNode = finalPressureChipNode.querySelector(
            ':scope > .weather-header-card__pressure-separator'
          );
          const finalPressureValueNode = finalPressureChipNode.querySelector(':scope > span:last-child') || null;
          const finalPressureMetaNode = finalPressureChipNode.querySelector(
            ':scope > .weather-header-card__pressure-meta'
          );
          const finalPressureMetaLabelNode =
            finalPressureChipNode.querySelector(':scope .weather-header-card__pressure-meta-label') ||
            finalPressureChipNode.querySelector(':scope > span:first-child');
          const finalPressureMetaUnitNode = finalPressureChipNode.querySelector(
            ':scope .weather-header-card__pressure-meta-unit'
          );

          setMetricRowStyles(finalPressureChipNode, 1);

          setImportantStyles(finalPressureMetaNode, {
            'grid-column': '1',
            display: 'inline-flex',
            'flex-direction': 'column',
            'align-items': 'stretch',
            'justify-content': 'center',
            'row-gap': '0.4px',
            width: 'max-content',
            'min-width': '0',
            'max-width': '100%',
            height: `${PRESSURE_META_HEIGHT_PX}px`,
            'min-height': `${PRESSURE_META_HEIGHT_PX}px`,
            'max-height': `${PRESSURE_META_HEIGHT_PX}px`,
            margin: '0',
            'text-align': 'left',
            'white-space': 'normal',
            transform: 'none',
            'align-self': 'center',
            'justify-self': 'end',
          });

          const localizedPressureLabel = { de: 'LUFTDRUCK', uk: 'АТМОСФЕРНИЙ ТИСК' }[metricLang];
          if (localizedPressureLabel && finalPressureMetaLabelNode instanceof HTMLElement && finalPressureMetaLabelNode.textContent !== localizedPressureLabel) {
            finalPressureMetaLabelNode.textContent = localizedPressureLabel;
          }
          setMetricLabelStyles(finalPressureMetaLabelNode);
          setImportantStyles(finalPressureMetaLabelNode, {
            width: 'max-content',
            'min-width': '0',
            'max-width': '100%',
          });
          setMetricLabelStyles(finalPressureMetaUnitNode, 5.2);
          setImportantStyles(finalPressureMetaUnitNode, {
            width: '100%',
            'min-width': '0',
            'max-width': '100%',
            'justify-content': 'flex-end',
            'text-align': 'right',
            'box-sizing': 'border-box',
            padding: '0',
            'letter-spacing': '0',
            'text-transform': 'none',
            opacity: '0.96',
          });
          setApproxStyles(finalPressureSeparatorNode, 0);
          setMetricValueStyles(finalPressureValueNode, 15, 0, 0, PRESSURE_META_HEIGHT_PX);
        }

        if (finalHumidityChipNode instanceof HTMLElement) {
          const finalHumidityLabelNode =
            finalHumidityChipNode.querySelector(':scope > span:first-child') ||
            Array.from(finalHumidityChipNode.children).find(el => el instanceof HTMLElement) ||
            null;
          const finalHumidityValueNode =
            Array.from(finalHumidityChipNode.children).find(
              el => el instanceof HTMLElement && /%|--/.test(el.textContent || '')
            ) ||
            finalHumidityChipNode.querySelector(':scope > span:last-child') ||
            null;
          let humidityApproxNode = finalHumidityChipNode.querySelector('.weather-header-card__humidity-approx');

          if (!(humidityApproxNode instanceof HTMLElement)) {
            humidityApproxNode = document.createElement('span');
            humidityApproxNode.className = 'weather-header-card__humidity-approx';
            humidityApproxNode.textContent = '≈';
          }

          if (
            humidityApproxNode instanceof HTMLElement &&
            finalHumidityValueNode instanceof HTMLElement &&
            humidityApproxNode.nextElementSibling !== finalHumidityValueNode
          ) {
            finalHumidityChipNode.insertBefore(humidityApproxNode, finalHumidityValueNode);
          }

          if (finalHumidityLabelNode instanceof HTMLElement) {
            let humidityLabelTextNode = finalHumidityLabelNode.querySelector(
              '.weather-header-card__humidity-label-text'
            );
            if (!(humidityLabelTextNode instanceof HTMLElement)) {
              humidityLabelTextNode = document.createElement('span');
              humidityLabelTextNode.className = 'weather-header-card__humidity-label-text';
              humidityLabelTextNode.textContent = (finalHumidityLabelNode.textContent || '')
                .replace(/[≈~]+/g, '')
                .trim();
              finalHumidityLabelNode.replaceChildren(humidityLabelTextNode);
            }

            setMetricLabelStyles(finalHumidityLabelNode);
            setMetricLabelStyles(humidityLabelTextNode);
            setImportantStyles(finalHumidityLabelNode, {
              transform: `translateY(${HUMIDITY_LABEL_AND_APPROX_SHIFT_Y_PX}px)`,
            });
          }

          setMetricRowStyles(finalHumidityChipNode, 2);
          setApproxStyles(humidityApproxNode, HUMIDITY_LABEL_AND_APPROX_SHIFT_Y_PX);
          setMetricValueStyles(finalHumidityValueNode, 12.5, 0.2, 1.15, 13);
        }
      };

      const enforceHeaderWeatherMetricsRightEdge = () => {
        const rightColumnNode = root.querySelector('.weather-header-card__right-column');
        const metricsBlockNode = root.querySelector('.weather-header-card__metrics-block');

        setImportantStyles(rightColumnNode, {
          'align-items': 'flex-end',
          'text-align': 'right',
        });
        setImportantStyles(metricsBlockNode, {
          'align-items': 'flex-end',
          'justify-content': 'space-between',
          'align-self': 'stretch',
          width: '100%',
          'max-width': '100%',
          height: '100%',
          'min-height': '100%',
          'max-height': '100%',
          flex: '1 1 auto',
          'row-gap': '0',
          'text-align': 'right',
        });
        syncPressureAndHumidityLabels();
      };
      // Align both rows together once per pass, including the final font fit.
      runHeaderWeatherPostLayoutPass(enforceHeaderWeatherMetricsRightEdge, 4);

      normalizeHeaderWeatherCelsiusUnits(host);
      if (HEADER_WEATHER_STRICT_STYLE_LOCK && hasCompleteLockedPreview()) {
        resetHeaderWeatherPlacementRetry(host);
        host.__weatherPlacementLockedOnce = true;
      } else {
        scheduleHeaderWeatherPlacementRetry(host);
      }
    } finally {
      host.__weatherPlacementApplying = false;
    }
  };
}
