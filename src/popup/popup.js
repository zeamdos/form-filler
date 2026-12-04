(function () {
  'use strict';

  const { storage } = globalThis.FFEngine;

  const langButtons = Array.from(document.querySelectorAll('.seg-btn'));
  const chkOverwrite = document.getElementById('chkOverwrite');
  const chkSelectsRadios = document.getElementById('chkSelectsRadios');
  const statusBar = document.getElementById('statusBar');

  const CONTENT_SCRIPTS = [
    'src/shared/defaults.js',
    'src/shared/storage.js',
    'src/shared/data-en.js',
    'src/shared/data-am.js',
    'src/shared/detector.js',
    'src/shared/matcher.js',
    'src/content/content.js'
  ];

  function setStatus(text, isError = false) {
    statusBar.textContent = text;
    statusBar.classList.toggle('error', isError);
  }

  function renderActiveLang(mode) {
    for (const btn of langButtons) {
      btn.classList.toggle('active', btn.dataset.lang === mode);
    }
  }

  async function init() {
    const { settings } = await storage.loadConfig();
    renderActiveLang(settings.languageMode || 'auto');
    chkOverwrite.checked = Boolean(settings.overwriteExisting);
    chkSelectsRadios.checked = Boolean(settings.fillSelects && settings.fillCheckboxesAndRadios);
  }

  async function runOnActiveTab(payload) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      setStatus('No active tab found.', true);
      return;
    }
    if (tab.url && /^(chrome|edge|about|chrome-extension):/i.test(tab.url)) {
      setStatus('Browser system pages cannot be filled.', true);
      return;
    }

    try {
      let res;
      try {
        res = await chrome.tabs.sendMessage(tab.id, payload);
      } catch (_) {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: CONTENT_SCRIPTS
        });
        res = await chrome.tabs.sendMessage(tab.id, payload);
      }

      if (payload.action === 'CLEAR_ALL') {
        setStatus(`Cleared ${res?.clearedCount ?? 0} fields.`);
      } else if (res?.ignoredDomain) {
        setStatus('Skipped: domain is on your ignore list.');
      } else {
        const count = res?.filledCount ?? 0;
        const am = res?.langCounts?.am || 0;
        const en = res?.langCounts?.en || 0;
        let tag = 'Auto';
        if (am > 0 && en > 0) tag = `${am} Amharic, ${en} English`;
        else if (am > 0) tag = 'Amharic';
        else if (en > 0) tag = 'English';
        setStatus(count > 0 ? `Filled ${count} field${count === 1 ? '' : 's'} (${tag})` : 'No fillable fields found.');
      }
    } catch (err) {
      setStatus('Could not access this page.', true);
    }
  }

  for (const btn of langButtons) {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.lang;
      renderActiveLang(mode);
      await storage.saveSettings({ languageMode: mode });
      setStatus(`Mode set to ${mode === 'am' ? 'አማርኛ' : mode === 'en' ? 'English' : 'Auto'}`);
    });
  }

  chkOverwrite.addEventListener('change', async () => {
    await storage.saveSettings({ overwriteExisting: chkOverwrite.checked });
  });

  chkSelectsRadios.addEventListener('change', async () => {
    const val = chkSelectsRadios.checked;
    await storage.saveSettings({ fillSelects: val, fillCheckboxesAndRadios: val });
  });

  document.getElementById('btnFillAll').addEventListener('click', () => {
    runOnActiveTab({ action: 'FILL_ALL', lang: null });
  });

  document.getElementById('btnFillAm').addEventListener('click', () => {
    runOnActiveTab({ action: 'FILL_ALL', lang: 'am' });
  });

  document.getElementById('btnFillEn').addEventListener('click', () => {
    runOnActiveTab({ action: 'FILL_ALL', lang: 'en' });
  });

  document.getElementById('btnClear').addEventListener('click', () => {
    runOnActiveTab({ action: 'CLEAR_ALL' });
  });

  document.getElementById('btnOptions').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  document.getElementById('btnShortcuts').addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });

  init();
})();
