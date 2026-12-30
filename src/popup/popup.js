(function () {
  'use strict';

  const { storage } = globalThis.FFEngine;

  const langButtons = Array.from(document.querySelectorAll('.seg-btn'));
  const chkOverwrite = document.getElementById('chkOverwrite');
  const chkSelectsRadios = document.getElementById('chkSelectsRadios');
  const selProfile = document.getElementById('selProfile');
  const statusBar = document.getElementById('statusBar');
  const onboardingView = document.getElementById('onboardingView');
  const mainView = document.getElementById('mainView');
  const profileSummary = document.getElementById('profileSummary');

  const CONTENT_SCRIPTS = [
    'src/shared/defaults.js',
    'src/shared/storage.js',
    'src/shared/data-en.js',
    'src/shared/data-am.js',
    'src/shared/transliterate.js',
    'src/shared/local-ml.js',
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

  function renderProfileSummary(settings) {
    const profiles = Array.isArray(settings.profiles) ? settings.profiles : [];
    if (selProfile) {
      selProfile.innerHTML = '';
      for (const p of profiles) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        selProfile.appendChild(opt);
      }
      const randOpt = document.createElement('option');
      randOpt.value = '__random__';
      randOpt.textContent = 'Random (QA)';
      selProfile.appendChild(randOpt);
      selProfile.value = settings.useCustomProfile ? (settings.activeProfileId || profiles[0]?.id || '__random__') : '__random__';
    }

    const prof = settings.customProfile || {};
    const name = [prof.firstName, prof.middleName, prof.lastName].filter(Boolean).join(' ').trim();
    const label = name || prof.email || prof.phone || '';
    if (settings.useCustomProfile && label) {
      profileSummary.textContent = label;
    } else if (settings.useCustomProfile) {
      profileSummary.textContent = 'Empty (will ask you)';
    } else {
      profileSummary.textContent = 'Random test data';
    }
  }

  function showOnboarding(show) {
    onboardingView.classList.toggle('hidden', !show);
    mainView.classList.toggle('hidden', show);
  }

  function openProfileEditor(isOnboarding = false) {
    const suffix = isOnboarding ? '?onboarding=1#profile' : '#profile';
    chrome.tabs.create({ url: chrome.runtime.getURL(`src/options/options.html${suffix}`) });
  }

  function renderAIBadge(settings) {
    const badge = document.getElementById('aiBadge');
    if (!badge) return;
    const hasKey = settings.aiProvider === 'openai' ? Boolean(settings.openaiApiKey) : Boolean(settings.geminiApiKey);
    if (settings.aiMode === 'hybrid' && hasKey) {
      badge.textContent = settings.aiProvider === 'openai' ? 'Hybrid · OpenAI' : 'Hybrid · Gemini';
    } else {
      badge.textContent = 'Local ML';
    }
  }

  async function renderStats() {
    const el = document.getElementById('statsBadge');
    if (!el || !storage.getStats) return;
    const stats = await storage.getStats();
    el.textContent = `${stats.totalFields || 0} filled`;
  }

  async function init() {
    const { settings } = await storage.loadConfig();
    renderActiveLang(settings.languageMode || 'auto');
    chkOverwrite.checked = Boolean(settings.overwriteExisting);
    chkSelectsRadios.checked = Boolean(settings.fillSelects && settings.fillCheckboxesAndRadios);
    renderProfileSummary(settings);
    renderAIBadge(settings);
    showOnboarding(!settings.profileOnboarded);
    await renderStats();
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
      } else if (payload.action === 'UNDO_FILL') {
        const n = res?.restoredCount ?? 0;
        setStatus(n > 0 ? `Undid ${n} field${n === 1 ? '' : 's'}.` : 'Nothing to undo.');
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
        await renderStats();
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

  selProfile.addEventListener('change', async () => {
    const val = selProfile.value;
    if (val === '__random__') {
      const updated = await storage.saveSettings({ useCustomProfile: false });
      renderProfileSummary(updated);
      setStatus('Switched to Random (QA) mode');
    } else {
      const updated = await storage.saveSettings({ useCustomProfile: true, activeProfileId: val });
      renderProfileSummary(updated);
      const name = (updated.profiles || []).find((p) => p.id === val)?.name || 'Profile';
      setStatus(`Switched to ${name}`);
    }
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

  document.getElementById('btnUndo').addEventListener('click', () => {
    runOnActiveTab({ action: 'UNDO_FILL' });
  });

  document.getElementById('btnClear').addEventListener('click', () => {
    runOnActiveTab({ action: 'CLEAR_ALL' });
  });

  document.getElementById('onboardingForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const customProfile = {
      firstName: document.getElementById('obFirstName').value.trim(),
      lastName: document.getElementById('obLastName').value.trim(),
      email: document.getElementById('obEmail').value.trim(),
      phone: document.getElementById('obPhone').value.trim(),
      city: document.getElementById('obCity').value.trim()
    };
    const hasAnyValue = Object.values(customProfile).some(Boolean);
    const updated = await storage.saveSettings({
      profileOnboarded: true,
      useCustomProfile: hasAnyValue,
      customProfile
    });
    renderProfileSummary(updated);
    showOnboarding(false);
    setStatus(hasAnyValue ? 'Basic info saved! Ready to fill forms.' : 'Skipped — using random data.');
  });

  document.getElementById('btnObFullProfile').addEventListener('click', () => {
    openProfileEditor(true);
  });

  document.getElementById('btnObSkip').addEventListener('click', async () => {
    const updated = await storage.saveSettings({ profileOnboarded: true });
    renderProfileSummary(updated);
    showOnboarding(false);
    setStatus('Skipped — you can add your info anytime.');
  });

  document.getElementById('btnEditProfile').addEventListener('click', () => {
    openProfileEditor(false);
  });

  document.getElementById('btnOptions').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  document.getElementById('btnShortcuts').addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });

  init();
})();
