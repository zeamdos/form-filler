(function () {
  'use strict';

  if (globalThis.__FF_CONTENT_INITIALIZED__) return;
  globalThis.__FF_CONTENT_INITIALIZED__ = true;

  const { DEFAULT_SETTINGS, DEFAULT_RULES, storage, detector, matcher } = globalThis.FFEngine || {};
  let lastContextElement = null;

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

    return [...new Set(parts)].join(' ').trim();
  }

  function getNearbyQuestionText(el) {
    const questionContainer = el.closest('[role="listitem"], fieldset, .form-group, .field, tr');
    if (questionContainer) {
      const heading = questionContainer.querySelector('[role="heading"], legend, h1, h2, h3, h4, label, .question-title');
      if (heading?.textContent) {
        return heading.textContent.trim().slice(0, 160);
      }
      const txt = (questionContainer.innerText || questionContainer.textContent || '').trim();
      if (txt && txt.length <= 240) return txt;
    }

    // Walk up up to 4 levels (stopping before <form> or <body>) to find nearest label/heading text
    let cur = el.parentElement;
    for (let depth = 0; depth < 4 && cur && cur.tagName !== 'FORM' && cur.tagName !== 'BODY'; depth++) {
      const candidate = cur.querySelector('label, legend, [role="heading"], h1, h2, h3, h4, p, span');
      if (candidate && candidate !== el && !candidate.contains(el) && candidate.textContent) {
        const txt = candidate.textContent.trim();
        if (txt && txt.length <= 160) return txt;
      }
      cur = cur.parentElement;
    }
    return '';
  }

  function extractFieldMetadata(el) {
    const closestLangEl = el.closest('[lang]:not(html):not(body)');
    const label = getAssociatedLabelText(el);
    const nearbyText = getNearbyQuestionText(el);
    return {
      tagName: el.tagName.toLowerCase(),
      type: el.tagName === 'INPUT' ? (el.type || 'text').toLowerCase() : el.tagName.toLowerCase(),
      name: el.getAttribute('name') || '',
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className : '',
      placeholder: el.getAttribute('placeholder') || '',
      ariaLabel: el.getAttribute('aria-label') || '',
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
  }

  async function fillCustomCombobox(el) {
    if (el.getAttribute('aria-disabled') === 'true') return false;
    try {
      el.click();
      await new Promise((r) => setTimeout(r, 60));

      const controlsId = el.getAttribute('aria-controls') || el.getAttribute('aria-owns');
      const listbox = controlsId ? document.getElementById(controlsId) : document.querySelector('[role="listbox"]');
      if (!listbox) return false;

      const options = Array.from(listbox.querySelectorAll('[role="option"]')).filter(
        (opt) => opt.getAttribute('aria-disabled') !== 'true' && isElementVisible(opt)
      );
      if (options.length === 0) return false;

      const valid = options.filter((opt) => !/^(select|choose|--|ምረጥ|ይምረጡ)/i.test((opt.textContent || '').trim()));
      const pool = valid.length > 0 ? valid : options;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      chosen.click();
      return true;
    } catch (_) {
      return false;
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

  function fillSelectElement(selectEl, settings) {
    const options = Array.from(selectEl.options || []);
    const valid = options.filter((o) => !isPlaceholderOption(o));
    const pool = valid.length > 0 ? valid : options.filter((o) => !o.disabled);
    if (pool.length === 0) return false;

    if (!settings.overwriteExisting && selectEl.selectedIndex > 0) {
      const current = options[selectEl.selectedIndex];
      if (current && !isPlaceholderOption(current)) return false;
    }

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    setNativeValue(selectEl, chosen.value);
    chosen.selected = true;
    dispatchFrameworkEvents(selectEl, settings.triggerEvents);
    return true;
  }

  function getScopeContext(el, pageCache) {
    const form = el.closest('form');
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

  async function fillContainer(container, overrideLang = null) {
    const { settings, rules } = await getStoredConfig();
    if (matcher.isDomainIgnored?.(window.location.hostname, settings.ignoredDomains)) {
      if (settings.showToast && window === window.top) {
        showToast('Skipped: domain is on your ignore list', 'info');
      }
      return { filledCount: 0, ignoredDomain: true, langCounts: { am: 0, en: 0 } };
    }

    const effectiveMode = overrideLang || settings.languageMode || 'auto';
    const elements = collectElements(container);
    const pageCache = buildPageCache();
    const contextState = matcher.createFillContext ? matcher.createFillContext(settings) : { lastPassword: '', lastEmail: '' };
    const radioGroups = new Map();

    let filledCount = 0;
    const langCounts = { am: 0, en: 0 };

    for (const el of elements) {
      const meta = extractFieldMetadata(el);
      if (matcher.isIgnoredField(meta, settings)) continue;
      if (settings.ignoreHiddenFields && !isElementVisible(el)) continue;

      const role = el.getAttribute('role');
      const hasPopup = el.getAttribute('aria-haspopup');
      if ((role === 'combobox' || hasPopup === 'listbox') && meta.tagName !== 'select' && meta.tagName !== 'input') {
        if (settings.fillCustomComboboxes !== false && (await fillCustomCombobox(el))) {
          filledCount++;
        }
        continue;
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
        if (!settings.overwriteExisting && el.checked) continue;
        setNativeChecked(el, true);
        dispatchFrameworkEvents(el, settings.triggerEvents);
        filledCount++;
        continue;
      }

      if (meta.tagName === 'select') {
        if (!settings.fillSelects) continue;
        if (fillSelectElement(el, settings)) {
          filledCount++;
        }
        continue;
      }

      if (meta.isContentEditable) {
        if (!settings.overwriteExisting && el.textContent.trim() !== '') continue;
        const scope = getScopeContext(el, pageCache);
        const lang = detector.detectLanguage(meta, scope, effectiveMode);
        const val = matcher.generateValueForField(meta, lang, settings, rules, contextState);
        el.focus();
        el.textContent = val;
        dispatchFrameworkEvents(el, settings.triggerEvents);
        langCounts[lang]++;
        filledCount++;
        continue;
      }

      // Standard input / textarea
      if (!settings.overwriteExisting && el.value && el.value.trim() !== '') continue;

      const scope = getScopeContext(el, pageCache);
      const lang = detector.detectLanguage(meta, scope, effectiveMode);
      const value = matcher.generateValueForField(meta, lang, settings, rules, contextState);

      applyTextValue(el, value, settings);
      langCounts[lang]++;
      filledCount++;
    }

    // Process radio groups
    for (const group of radioGroups.values()) {
      const alreadyChecked = group.some((r) => r.checked);
      if (!settings.overwriteExisting && alreadyChecked) continue;
      const chosen = group[Math.floor(Math.random() * group.length)];
      if (chosen) {
        setNativeChecked(chosen, true);
        dispatchFrameworkEvents(chosen, settings.triggerEvents);
        filledCount++;
      }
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
      const ok = fillSelectElement(el, settings);
      return { filledCount: ok ? 1 : 0 };
    }
    if (meta.tagName === 'input' && (meta.type === 'checkbox' || meta.type === 'radio')) {
      setNativeChecked(el, true);
      dispatchFrameworkEvents(el, settings.triggerEvents);
      return { filledCount: 1 };
    }

    const pageCache = buildPageCache();
    const scope = getScopeContext(el, pageCache);
    const lang = detector.detectLanguage(meta, scope, effectiveMode);
    const val = matcher.generateValueForField(meta, lang, settings, rules, {});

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

    if (settings.showToast && window === window.top) {
      showToast(`Cleared ${clearedCount} field${clearedCount === 1 ? '' : 's'}`, 'info');
    }
    return { clearedCount };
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

      return false;
    });
  }
})();
