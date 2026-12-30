(function () {
  'use strict';

  if (globalThis.__FF_CONTENT_INITIALIZED__) return;
  globalThis.__FF_CONTENT_INITIALIZED__ = true;

  const { DEFAULT_SETTINGS, DEFAULT_RULES, storage, detector, matcher } = globalThis.FFEngine || {};
  let lastContextElement = null;
  let lastFillSnapshot = [];

  function captureSnapshot(el) {
    if (!el || !el.isConnected) return;
    if (lastFillSnapshot.some((s) => s.el === el)) return;
    const tag = el.tagName;
    if (tag === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
      lastFillSnapshot.push({ el, kind: 'checked', prev: el.checked });
    } else if (tag === 'SELECT') {
      lastFillSnapshot.push({ el, kind: 'select', prev: el.selectedIndex });
    } else if (el.isContentEditable) {
      lastFillSnapshot.push({ el, kind: 'textContent', prev: el.textContent });
    } else {
      lastFillSnapshot.push({ el, kind: 'value', prev: el.value });
    }
  }

  async function undoLastFill() {
    if (!lastFillSnapshot.length) {
      showToast('Nothing to undo', 'info');
      return { restoredCount: 0 };
    }
    const { settings } = await getStoredConfig();
    let restoredCount = 0;
    for (const snap of lastFillSnapshot) {
      if (!snap.el || !snap.el.isConnected) continue;
      if (snap.kind === 'checked') {
        setNativeChecked(snap.el, snap.prev);
      } else if (snap.kind === 'select') {
        snap.el.selectedIndex = snap.prev;
      } else if (snap.kind === 'textContent') {
        snap.el.textContent = snap.prev;
      } else {
        setNativeValue(snap.el, snap.prev);
      }
      dispatchFrameworkEvents(snap.el, settings.triggerEvents);
      restoredCount++;
    }
    lastFillSnapshot = [];
    if (filledCount > 0 && storage?.recordFillStats) {
      storage.recordFillStats(filledCount).catch(() => {});
    }

    if (settings.showToast && window === window.top) {
      showToast(`Undid ${restoredCount} field${restoredCount === 1 ? '' : 's'}`, 'info');
    }
    return { restoredCount };
  }

  document.addEventListener(
    'contextmenu',
    (e) => {
      lastContextElement = e.target;
    },
    true
  );

  function getStoredConfig() {
    if (storage?.loadConfig) {
      return storage.loadConfig();
    }
    return Promise.resolve({
      settings: { ...DEFAULT_SETTINGS },
      rules: DEFAULT_RULES
    });
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest('[aria-hidden="true"], [inert]')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0 || el.offsetParent !== null;
  }

  function getAssociatedLabelText(el) {
    const parts = [];

    if (el.labels && el.labels.length > 0) {
      for (const lbl of el.labels) {
        if (lbl.textContent) parts.push(lbl.textContent.trim());
      }
    }

    if (el.id) {
      try {
        const forLbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (forLbl?.textContent) parts.push(forLbl.textContent.trim());
      } catch (_) {}
    }

    const parentLabel = el.closest('label');
    if (parentLabel?.textContent) {
      parts.push(parentLabel.textContent.trim());
    }

    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      for (const id of labelledBy.split(/\s+/)) {
        const ref = document.getElementById(id);
        if (ref?.textContent) parts.push(ref.textContent.trim());
      }
    }

    if (parts.length === 0) {
      // Check common wrapper patterns (e.g. <div><label/span>Text</label/span><input/></div>)
      const prev = el.previousElementSibling;
      if (prev && ['LABEL', 'SPAN', 'STRONG', 'P', 'DIV'].includes(prev.tagName)) {
        const txt = prev.textContent?.trim();
        if (txt && txt.length < 120) parts.push(txt);
      } else if (el.parentElement) {
        const siblingLabel = el.parentElement.querySelector('label, .label, .form-label');
        if (siblingLabel && siblingLabel !== el && siblingLabel.textContent) {
          const txt = siblingLabel.textContent.trim();
          if (txt && txt.length < 120) parts.push(txt);
        }
      }
    }

    return [...new Set(parts.filter((p) => !isBoilerplateLabel(p)))].join(' ').trim();
  }

  function isBoilerplateLabel(txt) {
    return !txt || /^(\*|required|optional|your answer|choose|select|enter|type here|select an option)$/i.test(txt.trim());
  }

  function getNearbyQuestionText(el) {
    const questionContainer = el.closest('[role="listitem"], fieldset, .form-group, .form-field, .input-group, .field, .question, .mb-3, .mb-4, tr, li');
    if (questionContainer) {
      const headings = questionContainer.querySelectorAll('[role="heading"], legend, h1, h2, h3, h4, label, .question-title, .form-label');
      for (const h of headings) {
        if (h === el || h.contains(el)) continue;
        const txt = (h.textContent || '').trim();
        if (!isBoilerplateLabel(txt) && txt.length <= 160) {
          return txt;
        }
      }
      const txt = (questionContainer.innerText || questionContainer.textContent || '').trim();
      if (!isBoilerplateLabel(txt) && txt.length <= 240) return txt;
    }

    // Walk up up to 4 levels (stopping before <form> or <body>) to find nearest label/heading text
    let cur = el.parentElement;
    for (let depth = 0; depth < 4 && cur && cur.tagName !== 'FORM' && cur.tagName !== 'BODY'; depth++) {
      const candidates = cur.querySelectorAll('label, legend, [role="heading"], h1, h2, h3, h4, p, span');
      for (const candidate of candidates) {
        if (candidate === el || candidate.contains(el)) continue;
        const txt = (candidate.textContent || '').trim();
        if (!isBoilerplateLabel(txt) && txt.length <= 160) return txt;
      }
      cur = cur.parentElement;
    }
    return '';
  }

  function extractFieldMetadata(el) {
    const closestLangEl = el.closest('[lang]:not(html):not(body)');
    const label = getAssociatedLabelText(el);
    const nearbyText = getNearbyQuestionText(el);
    const rawAria = el.getAttribute('aria-label') || '';
    const ariaLabel = isBoilerplateLabel(rawAria) ? '' : rawAria.trim();
    return {
      tagName: el.tagName.toLowerCase(),
      type: el.tagName === 'INPUT' ? (el.type || 'text').toLowerCase() : el.tagName.toLowerCase(),
      name: el.getAttribute('name') || '',
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className : '',
      placeholder: el.getAttribute('placeholder') || '',
      ariaLabel,
      title: el.getAttribute('title') || '',
      autocomplete: el.getAttribute('autocomplete') || '',
      lang: el.getAttribute('lang') || closestLangEl?.getAttribute('lang') || '',
      label,
      nearbyText: nearbyText !== label ? nearbyText : '',
      disabled: Boolean(el.disabled),
      readOnly: Boolean(el.readOnly),
      maxLength: el.maxLength > 0 ? el.maxLength : null,
      minLength: el.minLength > 0 ? el.minLength : null,
      min: el.getAttribute('min'),
      max: el.getAttribute('max'),
      step: el.getAttribute('step'),
      pattern: el.getAttribute('pattern') || '',
      isContentEditable: Boolean(el.isContentEditable)
    };
  }

  function collectElements(rootNode) {
    const results = [];
    const selector = 'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="combobox"], [aria-haspopup="listbox"]';

    const walk = (node) => {
      if (!node || !node.querySelectorAll) return;
      for (const el of node.querySelectorAll(selector)) {
        results.push(el);
      }
      for (const el of node.querySelectorAll('*')) {
        if (el.shadowRoot) {
          walk(el.shadowRoot);
        }
      }
    };

    walk(rootNode);
    return results;
  }

  function setNativeValue(el, value) {
    const tag = el.tagName;
    let proto = null;
    if (tag === 'INPUT') proto = HTMLInputElement.prototype;
    else if (tag === 'TEXTAREA') proto = HTMLTextAreaElement.prototype;
    else if (tag === 'SELECT') proto = HTMLSelectElement.prototype;

    const nativeSetter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : null;
    const ownSetter = Object.getOwnPropertyDescriptor(el, 'value')?.set;

    if (nativeSetter && ownSetter !== nativeSetter) {
      nativeSetter.call(el, value);
    } else if (nativeSetter) {
      nativeSetter.call(el, value);
    } else {
      el.value = value;
    }
  }

  function highlightElement(el) {
    if (!el || !el.style) return;
    try {
      const prevOutline = el.style.outline;
      const prevTransition = el.style.transition;
      el.style.transition = 'outline 0.15s ease';
      el.style.outline = '2px solid #10b981';
      setTimeout(() => {
        el.style.outline = prevOutline;
        el.style.transition = prevTransition;
      }, 900);
    } catch (_) {}
  }

  function applyTextValue(el, value, settings) {
    setNativeValue(el, value);
    dispatchFrameworkEvents(el, settings.triggerEvents);

    // Fallback for stubborn controlled React inputs that revert programmatic value
    if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.value !== String(value)) {
      try {
        el.focus({ preventScroll: true });
        if (typeof el.select === 'function') el.select();
        document.execCommand('insertText', false, String(value));
        dispatchFrameworkEvents(el, settings.triggerEvents);
      } catch (_) {}
    }
    highlightElement(el);
  }

  function resolveDesiredValues(meta, settings, rules) {
    const desired = [];
    if (!meta) return desired;
    const rule = matcher.matchRule(meta, rules);
    if (settings.useCustomProfile && settings.customProfile && rule?.type && settings.customProfile[rule.type]) {
      desired.push(settings.customProfile[rule.type]);
    }
    const savedAns = matcher.getSavedAnswer?.(meta, settings, null);
    if (savedAns) desired.push(savedAns);
    return desired;
  }

  function matchOptionByText(options, getLabel, desiredValues) {
    if (matcher.matchOption) {
      return matcher.matchOption(options, getLabel, desiredValues);
    }
    return null;
  }

  function getVisibleListboxForCombobox(el) {
    const controlsId = el.getAttribute('aria-controls') || el.getAttribute('aria-owns');
    if (controlsId) {
      const byId = document.getElementById(controlsId);
      if (byId) return byId;
    }
    const listboxes = Array.from(document.querySelectorAll('[role="listbox"]')).filter((lb) => isElementVisible(lb));
    return listboxes[listboxes.length - 1] || document.querySelector('[role="listbox"]');
  }

  function triggerOptionClick(el) {
    if (!el) return;
    try {
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    } catch (_) {}
    el.click();
  }

  async function fillCustomCombobox(el, settings, meta, rules) {
    if (el.getAttribute('aria-disabled') === 'true') return { status: 'skipped' };
    try {
      el.focus({ preventScroll: true });
      el.click();
      await new Promise((r) => setTimeout(r, 70));

      let listbox = getVisibleListboxForCombobox(el);
      if (!listbox) {
        // MUI / Radix / HeadlessUI often open on ArrowDown
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 70));
        listbox = getVisibleListboxForCombobox(el);
      }
      if (!listbox) return { status: 'no-listbox' };

      const options = Array.from(listbox.querySelectorAll('[role="option"]')).filter(
        (opt) => opt.getAttribute('aria-disabled') !== 'true' && isElementVisible(opt)
      );
      if (options.length === 0) return { status: 'no-options' };

      const valid = options.filter((opt) => !/^(select|choose|--|ምረጥ|ይምረጡ)/i.test((opt.textContent || '').trim()));
      const pool = valid.length > 0 ? valid : options;
      const desired = resolveDesiredValues(meta, settings, rules);
      let chosen = matchOptionByText(pool, (opt) => opt.getAttribute('aria-label') || opt.textContent, desired);

      if (!chosen && settings.useCustomProfile) {
        // Close dangling listbox before prompting user
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const labels = pool.map((o) => (o.getAttribute('aria-label') || o.textContent || '').trim()).filter(Boolean);
        return { status: 'unmatched', optionLabels: labels };
      }

      if (!chosen) {
        chosen = pool[Math.floor(Math.random() * pool.length)];
      }
      triggerOptionClick(chosen);
      return { status: 'filled' };
    } catch (_) {
      return { status: 'error' };
    }
  }

  function setNativeChecked(el, checked) {
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set;
    if (nativeSetter) {
      nativeSetter.call(el, checked);
    } else {
      el.checked = checked;
    }
  }

  function dispatchFrameworkEvents(el, shouldTrigger = true) {
    if (!shouldTrigger) return;
    try {
      el.focus({ preventScroll: true });
    } catch (_) {}
    el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    try {
      el.blur();
    } catch (_) {}
  }

  function isPlaceholderOption(opt) {
    if (!opt || opt.disabled) return true;
    const val = (opt.value || '').trim();
    const txt = (opt.textContent || '').trim().toLowerCase();
    if (val === '' && (txt === '' || /^(select|choose|--|ምረጥ|ይምረጡ)/.test(txt))) {
      return true;
    }
    return false;
  }

  function fillSelectElement(selectEl, settings, meta = null, rules = []) {
    const options = Array.from(selectEl.options || []);
    const valid = options.filter((o) => !isPlaceholderOption(o));
    const pool = valid.length > 0 ? valid : options.filter((o) => !o.disabled);
    if (pool.length === 0) return false;

    if (!settings.overwriteExisting && selectEl.selectedIndex > 0) {
      const current = options[selectEl.selectedIndex];
      if (current && !isPlaceholderOption(current)) return false;
    }

    let chosen = null;
    if (meta) {
      const desired = [];
      const rule = matcher.matchRule(meta, rules);
      if (settings.useCustomProfile && settings.customProfile && rule?.type && settings.customProfile[rule.type]) {
        desired.push(settings.customProfile[rule.type]);
      }
      const savedAns = matcher.getSavedAnswer?.(meta, settings, null);
      if (savedAns) desired.push(savedAns);
      chosen = matchOptionByText(pool, (o) => o.textContent, desired);
    }
    if (!chosen) {
      if (settings.useCustomProfile) return { status: 'unmatched', pool };
      chosen = pool[Math.floor(Math.random() * pool.length)];
    }
    setNativeValue(selectEl, chosen.value);
    chosen.selected = true;
    dispatchFrameworkEvents(selectEl, settings.triggerEvents);
    return { status: 'filled' };
  }

  function getScopeContext(el, pageCache) {
    const form = el.closest('form, [role="form"], main, section, .form-container, .card');
    if (form) {
      if (!pageCache.formMap.has(form)) {
        const labelsText = Array.from(form.querySelectorAll('label, legend, [role="heading"], h1, h2, h3, h4, p, span'))
          .slice(0, 200)
          .map((n) => n.textContent || '')
          .join(' ');
        pageCache.formMap.set(form, {
          formText: labelsText,
          formLang: form.getAttribute('lang') || ''
        });
      }
      const cached = pageCache.formMap.get(form);
      return {
        formText: cached.formText,
        formLang: cached.formLang,
        pageText: pageCache.pageText,
        pageLang: pageCache.pageLang
      };
    }

    return {
      formText: '',
      formLang: '',
      pageText: pageCache.pageText,
      pageLang: pageCache.pageLang
    };
  }

  function buildPageCache() {
    const pageLang = document.documentElement?.getAttribute('lang') || '';
    const pageText = (document.body?.innerText || '').slice(0, 4000);
    return {
      pageLang,
      pageText,
      formMap: new Map()
    };
  }

  async function requestBatchAIClassification(fieldsPayload) {
    if (!fieldsPayload.length || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      return new Map();
    }
    try {
      const res = await chrome.runtime.sendMessage({
        action: 'AI_CLASSIFY_FIELDS',
        fields: fieldsPayload
      });
      const map = new Map();
      if (res?.ok && Array.isArray(res.results)) {
        for (const item of res.results) {
          if (typeof item.index === 'number') {
            map.set(item.index, item);
          }
        }
      }
      return map;
    } catch (_) {
      return new Map();
    }
  }

  async function fillContainer(container, overrideLang = null, options = {}) {
    const rawConfig = await getStoredConfig();
    const settings = options.onlyEmpty
      ? { ...rawConfig.settings, overwriteExisting: false }
      : rawConfig.settings;
    const rules = rawConfig.rules;
    if (matcher.isDomainIgnored?.(window.location.hostname, settings.ignoredDomains)) {
      if (filledCount > 0 && storage?.recordFillStats) {
      storage.recordFillStats(filledCount).catch(() => {});
    }

    if (settings.showToast && window === window.top) {
        showToast('Skipped: domain is on your ignore list', 'info');
      }
      return { filledCount: 0, ignoredDomain: true, langCounts: { am: 0, en: 0 } };
    }

    lastFillSnapshot = [];
    const effectiveMode = overrideLang || settings.languageMode || 'auto';
    const elements = collectElements(container);
    const pageCache = buildPageCache();
    const contextState = matcher.createFillContext ? matcher.createFillContext(settings) : { lastPassword: '', lastEmail: '' };
    const radioGroups = new Map();
    const checkboxGroups = new Map();
    const textItems = [];
    const unknownItems = [];
    const allMetas = [];

    let filledCount = 0;
    const langCounts = { am: 0, en: 0 };

    for (const el of elements) {
      const meta = extractFieldMetadata(el);
      allMetas.push(meta);
      if (matcher.isIgnoredField(meta, settings)) continue;
      if (settings.ignoreHiddenFields && !isElementVisible(el)) continue;

      const role = el.getAttribute('role');
      const hasPopup = el.getAttribute('aria-haspopup');
      if ((role === 'combobox' || hasPopup === 'listbox') && meta.tagName !== 'select') {
        if (settings.fillCustomComboboxes !== false) {
          const cbRes = await fillCustomCombobox(el, settings, meta, rules);
          if (cbRes?.status === 'filled') {
            filledCount++;
            continue;
          }
          if (cbRes?.status === 'unmatched' && settings.askForUnknownFields !== false) {
            const scope = getScopeContext(el, pageCache);
            const lang = detector.detectLanguage(meta, scope, effectiveMode);
            unknownItems.push({
              kind: 'combobox',
              el,
              meta,
              lang,
              choiceOptions: cbRes.optionLabels.slice(0, 12),
              index: `cmb_${unknownItems.length}`
            });
            continue;
          }
          if (meta.tagName !== 'input') continue;
        } else if (meta.tagName !== 'input') {
          continue;
        }
      }

      if (meta.tagName === 'input' && meta.type === 'radio') {
        if (!settings.fillCheckboxesAndRadios) continue;
        const groupKey = `${el.form ? el.form.id || 'f' : 'doc'}::${el.name || el.id || Math.random()}`;
        if (!radioGroups.has(groupKey)) radioGroups.set(groupKey, []);
        radioGroups.get(groupKey).push(el);
        continue;
      }

      if (meta.tagName === 'input' && meta.type === 'checkbox') {
        if (!settings.fillCheckboxesAndRadios) continue;
        const groupContainer = el.closest('[role="listitem"], fieldset, .form-group, .field');
        const groupId = el.name
          ? `${el.form ? el.form.id || 'f' : 'doc'}::name::${el.name}`
          : groupContainer
            ? `cont::${Array.from(document.querySelectorAll('[role="listitem"], fieldset, .form-group, .field')).indexOf(groupContainer)}`
            : `single::${el.id || Math.random()}`;
        if (!checkboxGroups.has(groupId)) checkboxGroups.set(groupId, []);
        checkboxGroups.get(groupId).push(el);
        continue;
      }

      if (meta.tagName === 'select') {
        if (!settings.fillSelects) continue;
        const selRes = fillSelectElement(el, settings, meta, rules);
        if (selRes?.status === 'filled' || selRes === true) {
          filledCount++;
        } else if (selRes?.status === 'unmatched' && settings.askForUnknownFields !== false) {
          const scope = getScopeContext(el, pageCache);
          const lang = detector.detectLanguage(meta, scope, effectiveMode);
          unknownItems.push({
            kind: 'select',
            el,
            pool: selRes.pool,
            meta,
            lang,
            choiceOptions: selRes.pool.map((o) => o.textContent.trim()).filter(Boolean).slice(0, 12),
            index: `sel_${unknownItems.length}`
          });
        }
        continue;
      }

      if (meta.isContentEditable) {
        if (!settings.overwriteExisting && el.textContent.trim() !== '') continue;
      } else {
        if (!settings.overwriteExisting && el.value && el.value.trim() !== '') continue;
      }

      const scope = getScopeContext(el, pageCache);
      const det = detector.detectLanguageWithConfidence
        ? detector.detectLanguageWithConfidence(meta, scope, effectiveMode)
        : { lang: detector.detectLanguage(meta, scope, effectiveMode), confidence: 0.9, needsAI: false };
      const matchedRule = matcher.matchRule(meta, rules);

      textItems.push({ el, meta, det, matchedRule, index: textItems.length });
    }

    // Privacy gate: sensitive domains or sensitive fields stay 100% local-only
    const sensitive = matcher.isSensitiveContext
      ? matcher.isSensitiveContext(window.location.hostname, allMetas, settings)
      : { isSensitive: false };
    const hasApiKey = settings.aiProvider === 'openai'
      ? Boolean(settings.openaiApiKey)
      : Boolean(settings.geminiApiKey);
    const canUseCloudAI = !sensitive.isSensitive && settings.aiMode === 'hybrid' && hasApiKey;

    let aiMap = new Map();
    if (canUseCloudAI && textItems.length > 0) {
      const pending = textItems
        .filter((item) => item.det.needsAI || !item.matchedRule)
        .slice(0, 25)
        .map((item) => ({
          index: item.index,
          tagName: item.meta.tagName,
          type: item.meta.type,
          name: item.meta.name,
          label: item.meta.label,
          placeholder: item.meta.placeholder,
          nearbyText: item.meta.nearbyText
        }));
      if (pending.length > 0) {
        aiMap = await requestBatchAIClassification(pending);
      }
    }

    for (const item of textItems) {
      const aiHint = aiMap.get(item.index) || null;
      const lang = (effectiveMode === 'auto' && item.det.needsAI && aiHint?.lang)
        ? aiHint.lang
        : item.det.lang;

      const value = matcher.generateValueForField(item.meta, lang, { ...settings, noGuessUnknown: true }, rules, contextState, aiHint);
      if (value === null || value === undefined || value === '') {
        if (settings.askForUnknownFields !== false) {
          unknownItems.push({ ...item, kind: 'text', lang, aiHint });
        }
        // Never guess random text for unknown or missing-profile fields
        continue;
      }

      if (item.meta.isContentEditable) {
        captureSnapshot(item.el);
        item.el.focus();
        item.el.textContent = value;
        dispatchFrameworkEvents(item.el, settings.triggerEvents);
      } else {
        captureSnapshot(item.el);
        applyTextValue(item.el, value, settings);
      }
      langCounts[lang]++;
      filledCount++;
    }

    // Process radio groups
    for (const group of radioGroups.values()) {
      const alreadyChecked = group.some((r) => r.checked);
      if (!settings.overwriteExisting && alreadyChecked) continue;
      const firstMeta = extractFieldMetadata(group[0]);
      const questionTitle = firstMeta.nearbyText || firstMeta.ariaLabel || firstMeta.name || firstMeta.label;
      const groupMeta = { ...firstMeta, label: questionTitle };
      const desired = [];
      const groupRule = matcher.matchRule(groupMeta, rules);
      if (settings.useCustomProfile && settings.customProfile && groupRule?.type && settings.customProfile[groupRule.type]) {
        desired.push(settings.customProfile[groupRule.type]);
      }
      const savedAns = matcher.getSavedAnswer?.(groupMeta, settings, null);
      if (savedAns) desired.push(savedAns);

      let chosen = matchOptionByText(group, (r) => getAssociatedLabelText(r) || r.value, desired);
      if (!chosen && settings.useCustomProfile) {
        if (settings.askForUnknownFields !== false) {
          const scope = getScopeContext(group[0], pageCache);
          const lang = detector.detectLanguage(groupMeta, scope, effectiveMode);
          unknownItems.push({
            kind: 'radio',
            el: group[0],
            group,
            meta: groupMeta,
            lang,
            choiceOptions: group.map((r) => getAssociatedLabelText(r) || r.value).filter(Boolean).slice(0, 12),
            index: `rad_${unknownItems.length}`
          });
        }
        continue;
      }
      if (!chosen) chosen = group[Math.floor(Math.random() * group.length)];
      if (chosen) {
        setNativeChecked(chosen, true);
        dispatchFrameworkEvents(chosen, settings.triggerEvents);
        filledCount++;
      }
    }

    // Process ARIA radiogroups & checkboxes (e.g. Google Forms, MUI, Radix)
    if (settings.fillCheckboxesAndRadios) {
      const ariaRadioGroups = Array.from(container.querySelectorAll('[role="radiogroup"]'));
      for (const rg of ariaRadioGroups) {
        if (settings.ignoreHiddenFields && !isElementVisible(rg)) continue;
        const radios = Array.from(rg.querySelectorAll('[role="radio"]')).filter((r) => r.getAttribute('aria-disabled') !== 'true' && (!settings.ignoreHiddenFields || isElementVisible(r)));
        if (radios.length === 0) continue;
        const already = radios.some((r) => r.getAttribute('aria-checked') === 'true');
        if (!settings.overwriteExisting && already) continue;

        const rgMeta = extractFieldMetadata(rg);
        const desired = [];
        const rgRule = matcher.matchRule(rgMeta, rules);
        if (settings.useCustomProfile && settings.customProfile && rgRule?.type && settings.customProfile[rgRule.type]) {
          desired.push(settings.customProfile[rgRule.type]);
        }
        const savedAns = matcher.getSavedAnswer?.(rgMeta, settings, null);
        if (savedAns) desired.push(savedAns);

        let chosen = matchOptionByText(radios, (r) => r.getAttribute('aria-label') || r.textContent, desired);
        if (!chosen && settings.useCustomProfile) {
          if (settings.askForUnknownFields !== false) {
            const scope = getScopeContext(rg, pageCache);
            const lang = detector.detectLanguage(rgMeta, scope, effectiveMode);
            unknownItems.push({
              kind: 'aria-radio',
              el: rg,
              radios,
              meta: rgMeta,
              lang,
              choiceOptions: radios.map((r) => (r.getAttribute('aria-label') || r.textContent || '').trim()).filter(Boolean).slice(0, 12),
              index: `arg_${unknownItems.length}`
            });
          }
          continue;
        }
        if (!chosen) chosen = radios[Math.floor(Math.random() * radios.length)];
        if (chosen) {
          triggerOptionClick(chosen);
          filledCount++;
        }
      }

      const ariaCheckboxes = Array.from(container.querySelectorAll('[role="checkbox"]'));
      for (const cb of ariaCheckboxes) {
        if (cb.tagName === 'INPUT' || cb.getAttribute('aria-disabled') === 'true') continue;
        if (settings.ignoreHiddenFields && !isElementVisible(cb)) continue;
        if (!settings.overwriteExisting && cb.getAttribute('aria-checked') === 'true') continue;
        if (settings.useCustomProfile) {
          const cbMeta = extractFieldMetadata(cb);
          const cbText = `${cbMeta.label} ${cbMeta.nearbyText} ${cbMeta.ariaLabel} ${cb.textContent || ''}`;
          const isConsent = matcher.isConsentCheckboxText ? matcher.isConsentCheckboxText(cbText) : false;
          const savedAns = matcher.getSavedAnswer?.(cbMeta, settings, null);
          const shouldCheck = isConsent || (savedAns && /^(yes|true|1|checked|አዎ)$/i.test(savedAns));
          if (!shouldCheck) continue;
        }
        if (cb.getAttribute('aria-checked') !== 'true') {
          triggerOptionClick(cb);
          filledCount++;
        }
      }
    }

    // Process native checkbox groups & standalone checkboxes
    for (const group of checkboxGroups.values()) {
      if (group.length === 1) {
        const cb = group[0];
        if (!settings.overwriteExisting && cb.checked) continue;
        if (settings.useCustomProfile) {
          const meta = extractFieldMetadata(cb);
          const cbText = `${meta.label} ${meta.nearbyText} ${meta.name} ${meta.id}`;
          const isConsent = matcher.isConsentCheckboxText ? matcher.isConsentCheckboxText(cbText) : false;
          const savedAns = matcher.getSavedAnswer?.(meta, settings, null);
          const shouldCheck = isConsent || (savedAns && /^(yes|true|1|checked|አዎ)$/i.test(savedAns));
          if (!shouldCheck) continue;
        }
        setNativeChecked(cb, true);
        dispatchFrameworkEvents(cb, settings.triggerEvents);
        filledCount++;
      } else {
        const alreadyChecked = group.some((c) => c.checked);
        if (!settings.overwriteExisting && alreadyChecked) continue;
        const firstMeta = extractFieldMetadata(group[0]);
        const questionTitle = firstMeta.nearbyText || firstMeta.ariaLabel || firstMeta.name || firstMeta.label;
        const groupMeta = { ...firstMeta, label: questionTitle };

        if (settings.useCustomProfile) {
          const savedAns = matcher.getSavedAnswer?.(groupMeta, settings, null);
          const desired = savedAns || (matcher.matchRule(groupMeta, rules)?.type ? settings.customProfile?.[matcher.matchRule(groupMeta, rules).type] : null);
          const hits = desired && matcher.matchMultipleOptions
            ? matcher.matchMultipleOptions(group, (c) => getAssociatedLabelText(c) || c.value, desired)
            : [];
          if (hits.length > 0) {
            for (const c of hits) {
              setNativeChecked(c, true);
              dispatchFrameworkEvents(c, settings.triggerEvents);
              filledCount++;
            }
          } else if (settings.askForUnknownFields !== false) {
            const scope = getScopeContext(group[0], pageCache);
            const lang = detector.detectLanguage(groupMeta, scope, effectiveMode);
            unknownItems.push({
              kind: 'checkbox-group',
              el: group[0],
              group,
              meta: groupMeta,
              lang,
              choiceOptions: group.map((c) => getAssociatedLabelText(c) || c.value).filter(Boolean).slice(0, 12),
              index: `cbg_${unknownItems.length}`
            });
          }
        } else {
          const chosen = group[Math.floor(Math.random() * group.length)];
          if (chosen) {
            setNativeChecked(chosen, true);
            dispatchFrameworkEvents(chosen, settings.triggerEvents);
            filledCount++;
          }
        }
      }
    }

    if (unknownItems.length > 0) {
      const { answers, remember } = await promptUnknownFieldsModal(unknownItems);
      const newSavedAnswers = { ...(settings.savedAnswers || {}) };
      const newSavedQuestionMeta = { ...(settings.savedQuestionMeta || {}) };
      const newCustomProfile = { ...(settings.customProfile || {}) };
      let savedAny = false;
      let savedProfileAny = false;

      for (const item of unknownItems) {
        const userAns = answers.get(String(item.index));
        if (typeof userAns === 'string' && userAns.trim() !== '') {
          const val = userAns.trim();
          if (item.kind === 'select') {
            const chosen = matchOptionByText(item.pool, (o) => o.textContent, [val]);
            if (chosen) {
              setNativeValue(item.el, chosen.value);
              chosen.selected = true;
              dispatchFrameworkEvents(item.el, settings.triggerEvents);
              filledCount++;
            }
          } else if (item.kind === 'radio') {
            const chosen = matchOptionByText(item.group, (r) => getAssociatedLabelText(r) || r.value, [val]);
            if (chosen) {
              setNativeChecked(chosen, true);
              dispatchFrameworkEvents(chosen, settings.triggerEvents);
              filledCount++;
            }
          } else if (item.kind === 'aria-radio') {
            const chosen = matchOptionByText(item.radios, (r) => r.getAttribute('aria-label') || r.textContent, [val]);
            if (chosen) {
              chosen.click();
              filledCount++;
            }
          } else if (item.kind === 'combobox') {
            const cbRes = await fillCustomCombobox(item.el, { ...settings, useCustomProfile: true, customProfile: { ...settings.customProfile }, savedAnswers: { ...(settings.savedAnswers || {}), [matcher.getQuestionKey(item.meta)]: val } }, item.meta, rules);
            if (cbRes?.status === 'filled') filledCount++;
          } else if (item.kind === 'checkbox-group') {
            const hits = matcher.matchMultipleOptions
              ? matcher.matchMultipleOptions(item.group, (c) => getAssociatedLabelText(c) || c.value, val)
              : [];
            for (const c of hits) {
              setNativeChecked(c, true);
              dispatchFrameworkEvents(c, settings.triggerEvents);
              filledCount++;
            }
          } else {
            if (item.meta.isContentEditable) {
              item.el.focus();
              item.el.textContent = val;
              dispatchFrameworkEvents(item.el, settings.triggerEvents);
            } else {
              applyTextValue(item.el, val, settings);
            }
            langCounts[item.lang]++;
            filledCount++;
          }

          if (remember) {
            if (matcher.getQuestionKey) {
              const qKey = matcher.getQuestionKey(item.meta);
              if (qKey) {
                newSavedAnswers[qKey] = val;
                const rawQ = item.meta.label || item.meta.nearbyText || item.meta.placeholder || item.meta.ariaLabel || item.meta.name || item.meta.id || qKey;
                newSavedQuestionMeta[qKey] = rawQ;
                savedAny = true;
              }
            }
            const inferredType = item.matchedRule?.type || (item.aiHint?.fieldType && item.aiHint.fieldType !== 'unknown' ? item.aiHint.fieldType : null);
            if (inferredType && Object.prototype.hasOwnProperty.call(newCustomProfile, inferredType)) {
              newCustomProfile[inferredType] = val;
              savedProfileAny = true;
            }
          }
        }
      }

      if ((savedAny || savedProfileAny) && storage?.saveSettings) {
        const patch = {};
        if (savedAny) {
          patch.savedAnswers = newSavedAnswers;
          patch.savedQuestionMeta = newSavedQuestionMeta;
        }
        if (savedProfileAny) patch.customProfile = newCustomProfile;
        storage.saveSettings(patch).catch(() => {});
      }
    }

    if (filledCount > 0 && storage?.recordFillStats) {
      storage.recordFillStats(filledCount).catch(() => {});
    }

    if (settings.showToast && window === window.top) {
      let langTag = 'Auto';
      if (langCounts.am > 0 && langCounts.en > 0) {
        langTag = `${langCounts.am} Amharic, ${langCounts.en} English`;
      } else if (langCounts.am > 0) {
        langTag = 'Amharic';
      } else if (langCounts.en > 0) {
        langTag = 'English';
      }
      showToast(
        filledCount > 0 ? `Filled ${filledCount} field${filledCount === 1 ? '' : 's'} (${langTag})` : 'No fillable fields found',
        filledCount > 0 ? 'success' : 'info'
      );
    }

    return { filledCount, langCounts };
  }

  async function fillSingleElement(el, overrideLang = null) {
    if (!el) return { filledCount: 0 };
    const { settings, rules } = await getStoredConfig();
    const effectiveMode = overrideLang || settings.languageMode || 'auto';
    const meta = extractFieldMetadata(el);
    if (matcher.isIgnoredField(meta, settings)) return { filledCount: 0 };

    if (meta.tagName === 'select') {
      const selRes = fillSelectElement(el, settings, meta, rules);
      return { filledCount: selRes?.status === 'filled' ? 1 : 0 };
    }
    if (meta.tagName === 'input' && (meta.type === 'checkbox' || meta.type === 'radio')) {
      setNativeChecked(el, true);
      dispatchFrameworkEvents(el, settings.triggerEvents);
      return { filledCount: 1 };
    }

    const pageCache = buildPageCache();
    const scope = getScopeContext(el, pageCache);
    const lang = detector.detectLanguage(meta, scope, effectiveMode);
    let val = matcher.generateValueForField(meta, lang, { ...settings, noGuessUnknown: true }, rules, {});

    if (val === null || val === undefined || val === '') {
      if (settings.askForUnknownFields === false) return { filledCount: 0 };
      const { answers, remember } = await promptUnknownFieldsModal([{ el, meta, lang, index: 0 }]);
      const userAns = answers.get('0');
      if (!userAns || !userAns.trim()) return { filledCount: 0 };
      val = userAns.trim();
      if (remember && matcher.getQuestionKey && storage?.saveSettings) {
        const qKey = matcher.getQuestionKey(meta);
        if (qKey) {
          const rawQ = meta.label || meta.nearbyText || meta.placeholder || meta.ariaLabel || meta.name || meta.id || qKey;
          storage.saveSettings({
            savedAnswers: { ...(settings.savedAnswers || {}), [qKey]: val },
            savedQuestionMeta: { ...(settings.savedQuestionMeta || {}), [qKey]: rawQ }
          }).catch(() => {});
        }
      }
    }

    if (meta.isContentEditable) {
      el.textContent = val;
    } else {
      setNativeValue(el, val);
    }
    dispatchFrameworkEvents(el, settings.triggerEvents);
    return { filledCount: 1 };
  }

  async function clearContainer(container) {
    const { settings } = await getStoredConfig();
    const elements = collectElements(container);
    let clearedCount = 0;

    for (const el of elements) {
      const meta = extractFieldMetadata(el);
      if (['hidden', 'submit', 'reset', 'button', 'image', 'file'].includes(meta.type)) continue;
      if (meta.disabled || meta.readOnly) continue;

      if (meta.tagName === 'input' && (meta.type === 'checkbox' || meta.type === 'radio')) {
        if (el.checked) {
          setNativeChecked(el, false);
          dispatchFrameworkEvents(el, settings.triggerEvents);
          clearedCount++;
        }
      } else if (meta.tagName === 'select') {
        if (el.selectedIndex !== 0) {
          el.selectedIndex = 0;
          dispatchFrameworkEvents(el, settings.triggerEvents);
          clearedCount++;
        }
      } else if (meta.isContentEditable) {
        if (el.textContent !== '') {
          el.textContent = '';
          dispatchFrameworkEvents(el, settings.triggerEvents);
          clearedCount++;
        }
      } else if (el.value !== '') {
        setNativeValue(el, '');
        dispatchFrameworkEvents(el, settings.triggerEvents);
        clearedCount++;
      }
    }

    if (filledCount > 0 && storage?.recordFillStats) {
      storage.recordFillStats(filledCount).catch(() => {});
    }

    if (settings.showToast && window === window.top) {
      showToast(`Cleared ${clearedCount} field${clearedCount === 1 ? '' : 's'}`, 'info');
    }
    return { clearedCount };
  }

  function promptUnknownFieldsModal(unknownItems) {
    return new Promise((resolve) => {
      try {
        const existing = document.getElementById('ff-unknown-prompt-host');
        if (existing) existing.remove();

        const host = document.createElement('div');
        host.id = 'ff-unknown-prompt-host';
        const shadow = host.attachShadow({ mode: 'closed' });

        const rowsHtml = unknownItems
          .map((item) => {
            const qText = item.meta.label || item.meta.nearbyText || item.meta.placeholder || item.meta.name || 'Unknown Field';
            const baseChoices = Array.isArray(item.choiceOptions) && item.choiceOptions.length
              ? item.choiceOptions
              : (matcher.extractQuickChoices ? matcher.extractQuickChoices(qText, item.lang) : []);
            const aiSug = item.aiHint?.suggestedAnswer || '';
            const chips = [...baseChoices];
            if (aiSug && !chips.includes(aiSug)) chips.push(aiSug);

            const chipsHtml = chips.length
              ? `<div class="chips">${chips
                  .map((c) => `<button type="button" class="chip" data-idx="${item.index}" data-val="${escapeAttr(c)}">${escapeHtml(c)}</button>`)
                  .join('')}</div>`
              : '';

            return `
              <div class="q-row">
                <label class="q-label">${escapeHtml(qText)}</label>
                ${chipsHtml}
                <input type="text" class="q-input" data-idx="${item.index}" placeholder="Type your answer (or click a choice above)..." />
              </div>
            `;
          })
          .join('');

        shadow.innerHTML = `
          <style>
            .backdrop {
              position: fixed; inset: 0; z-index: 2147483647;
              background: rgba(0, 0, 0, 0.45);
              display: flex; align-items: center; justify-content: center;
              font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
            }
            .modal {
              width: 440px; max-width: 92vw; max-height: 82vh;
              background: #ffffff; color: #111111;
              border: 1px solid #d4d4d8; border-radius: 10px;
              box-shadow: 0 12px 32px rgba(0, 0, 0, 0.22);
              display: flex; flex-direction: column; overflow: hidden;
            }
            .head {
              padding: 14px 16px; border-bottom: 1px solid #e4e4e7;
              display: flex; align-items: center; justify-content: space-between;
            }
            .head h3 { margin: 0; font-size: 15px; font-weight: 700; }
            .head p { margin: 2px 0 0; font-size: 12px; color: #52525b; }
            .close-btn {
              background: none; border: none; font-size: 20px; line-height: 1;
              cursor: pointer; color: #52525b; padding: 2px 6px;
            }
            .body {
              padding: 14px 16px; overflow-y: auto;
              display: flex; flex-direction: column; gap: 12px;
            }
            .q-row { display: flex; flex-direction: column; gap: 6px; }
            .q-label { font-size: 13px; font-weight: 600; color: #111111; }
            .chips { display: flex; flex-wrap: wrap; gap: 6px; }
            .chip {
              background: #f4f4f5; border: 1px solid #d4d4d8; color: #111111;
              border-radius: 999px; padding: 4px 10px; font-size: 12px; font-weight: 600;
              cursor: pointer;
            }
            .chip:hover { background: #e4e4e7; }
            .chip.active { background: #111111; color: #ffffff; border-color: #111111; }
            .q-input {
              width: 100%; box-sizing: border-box;
              border: 1px solid #d4d4d8; border-radius: 6px;
              padding: 8px 10px; font-size: 13px; outline: none;
            }
            .q-input:focus { border-color: #111111; }
            .foot {
              padding: 12px 16px; border-top: 1px solid #e4e4e7;
              background: #fafafa; display: flex; align-items: center; justify-content: space-between; gap: 10px;
            }
            .remember { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #52525b; cursor: pointer; }
            .remember input { accent-color: #111111; }
            .btns { display: flex; gap: 8px; }
            .btn {
              border: 1px solid #d4d4d8; border-radius: 6px; padding: 7px 12px;
              font-size: 12.5px; font-weight: 600; cursor: pointer; background: #ffffff; color: #111111;
            }
            .btn-primary { background: #111111; border-color: #111111; color: #ffffff; }
          </style>
          <div class="backdrop">
            <div class="modal" role="dialog" aria-modal="true">
              <div class="head">
                <div>
                  <h3>Quick Question</h3>
                  <p>I didn't recognize ${unknownItems.length === 1 ? 'this field' : `these ${unknownItems.length} fields`}. Tell me once and I'll remember it.</p>
                </div>
                <button type="button" class="close-btn" id="ffClose">&times;</button>
              </div>
              <form id="ffPromptForm">
                <div class="body">${rowsHtml}</div>
                <div class="foot">
                  <label class="remember"><input type="checkbox" id="ffRemember" checked /> Remember for next time</label>
                  <div class="btns">
                    <button type="button" class="btn" id="ffSkip">Skip</button>
                    <button type="submit" class="btn btn-primary">Fill Answers</button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        `;

        document.documentElement.appendChild(host);

        const inputs = Array.from(shadow.querySelectorAll('.q-input'));
        const chips = Array.from(shadow.querySelectorAll('.chip'));

        for (const chip of chips) {
          chip.addEventListener('click', () => {
            const idx = chip.dataset.idx;
            const targetInput = inputs.find((inp) => inp.dataset.idx === idx);
            if (targetInput) {
              targetInput.value = chip.dataset.val || '';
              chips.filter((c) => c.dataset.idx === idx).forEach((c) => c.classList.remove('active'));
              chip.classList.add('active');
            }
          });
        }

        const finish = (submit) => {
          const answers = new Map();
          if (submit) {
            for (const inp of inputs) {
              if (inp.value.trim()) {
                answers.set(String(inp.dataset.idx), inp.value.trim());
              }
            }
          }
          const remember = Boolean(shadow.getElementById('ffRemember')?.checked);
          host.remove();
          resolve({ answers, remember });
        };

        shadow.getElementById('ffPromptForm').addEventListener('submit', (e) => {
          e.preventDefault();
          finish(true);
        });
        shadow.getElementById('ffSkip').addEventListener('click', () => finish(false));
        shadow.getElementById('ffClose').addEventListener('click', () => finish(false));
        if (inputs[0]) inputs[0].focus();
      } catch (_) {
        resolve({ answers: new Map(), remember: false });
      }
    });
  }

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/"/g, '&quot;');
  }

  function showToast(message, variant = 'success') {
    try {
      const existing = document.getElementById('ff-bilingual-toast-host');
      if (existing) existing.remove();

      const host = document.createElement('div');
      host.id = 'ff-bilingual-toast-host';
      const shadow = host.attachShadow({ mode: 'closed' });

      const bg = '#ffffff';
      const border = '#d4d4d8';

      shadow.innerHTML = `
        <style>
          .toast {
            position: fixed;
            right: 18px;
            bottom: 18px;
            z-index: 2147483647;
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 9px 14px;
            border-radius: 6px;
            background: ${bg};
            color: #111111;
            font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
            font-size: 13px;
            font-weight: 600;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
            border: 1px solid ${border};
            border-left: 3px solid #111111;
            opacity: 0;
            transform: translateY(8px);
            transition: opacity 0.18s ease, transform 0.18s ease;
          }
          .toast.show {
            opacity: 1;
            transform: translateY(0);
          }
        </style>
        <div class="toast">${message}</div>
      `;

      document.documentElement.appendChild(host);
      const toastEl = shadow.querySelector('.toast');
      requestAnimationFrame(() => toastEl.classList.add('show'));

      setTimeout(() => {
        toastEl.classList.remove('show');
        setTimeout(() => host.remove(), 220);
      }, 2400);
    } catch (_) {}
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || !msg.action) return false;

      if (msg.action === 'FILL_ALL') {
        fillContainer(document, msg.lang || null)
          .then((res) => sendResponse({ ok: true, ...res }))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.action === 'FILL_ALL_EMPTY') {
        fillContainer(document, msg.lang || null, { onlyEmpty: true })
          .then((res) => sendResponse({ ok: true, ...res }))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.action === 'FILL_TARGET_FORM') {
        const target = lastContextElement?.closest('form') || document.activeElement?.closest('form') || document;
        fillContainer(target, msg.lang || null)
          .then((res) => sendResponse({ ok: true, ...res }))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.action === 'FILL_TARGET_INPUT') {
        const el = lastContextElement || document.activeElement;
        fillSingleElement(el, msg.lang || null)
          .then((res) => sendResponse({ ok: true, ...res }))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.action === 'CLEAR_ALL') {
        clearContainer(document)
          .then((res) => sendResponse({ ok: true, ...res }))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.action === 'UNDO_FILL') {
        undoLastFill()
          .then((res) => sendResponse({ ok: true, ...res }))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      return false;
    });
  }
})();
