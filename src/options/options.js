(function () {
  'use strict';

  const { storage } = globalThis.FFEngine;
  let state = { settings: {}, rules: [] };

  const navBtns = Array.from(document.querySelectorAll('.nav-btn'));
  const panels = Array.from(document.querySelectorAll('.tab-panel'));
  const rulesListEl = document.getElementById('rulesList');
  const ruleSearchEl = document.getElementById('ruleSearch');
  const ruleModal = document.getElementById('ruleModal');
  const ruleForm = document.getElementById('ruleForm');
  const ruleTypeEl = document.getElementById('ruleType');
  const customValueWrap = document.getElementById('customValueWrap');
  const regexPatternWrap = document.getElementById('regexPatternWrap');

  function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 2200);
  }

  const PROFILE_FIELDS = [
    ['profFirstName', 'firstName'],
    ['profMiddleName', 'middleName'],
    ['profLastName', 'lastName'],
    ['profEmail', 'email'],
    ['profPhone', 'phone'],
    ['profBirthDate', 'birthDate'],
    ['profNationalId', 'nationalId'],
    ['profCountry', 'country'],
    ['profRegion', 'region'],
    ['profCity', 'city'],
    ['profSubcity', 'subcity'],
    ['profWoreda', 'woreda'],
    ['profKebele', 'kebele'],
    ['profStreetAddress', 'streetAddress'],
    ['profZipCode', 'zipCode'],
    ['profCompany', 'company'],
    ['profJobTitle', 'jobTitle'],
    ['profUsername', 'username'],
    ['profUrl', 'url'],
    ['profBio', 'bio']
  ];

  function activateTab(tabName) {
    const targetBtn = navBtns.find((b) => b.dataset.tab === tabName);
    if (!targetBtn) return;
    navBtns.forEach((b) => b.classList.toggle('active', b === targetBtn));
    panels.forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
  }

  for (const btn of navBtns) {
    btn.addEventListener('click', () => {
      activateTab(btn.dataset.tab);
    });
  }

  function populateGeneralForm(s) {
    document.getElementById('languageMode').value = s.languageMode || 'auto';
    document.getElementById('ethiopianPhoneFormat').value = s.ethiopianPhoneFormat || 'local';
    document.getElementById('emailDomain').value = s.emailDomain || 'example.com';
    document.getElementById('defaultPassword').value = s.defaultPassword || '';
    document.getElementById('passwordLength').value = s.passwordLength || 12;
    document.getElementById('ignoreFieldsRegex').value = s.ignoreFieldsRegex || '';
    document.getElementById('ignoredDomains').value = (s.ignoredDomains || []).join(', ');
    document.getElementById('overwriteExisting').checked = Boolean(s.overwriteExisting);
    document.getElementById('ignoreHiddenFields').checked = Boolean(s.ignoreHiddenFields);
    document.getElementById('fillSelects').checked = Boolean(s.fillSelects);
    document.getElementById('fillCustomComboboxes').checked = s.fillCustomComboboxes !== false;
    document.getElementById('fillCheckboxesAndRadios').checked = Boolean(s.fillCheckboxesAndRadios);
    document.getElementById('triggerEvents').checked = Boolean(s.triggerEvents);
    document.getElementById('showToast').checked = Boolean(s.showToast);
    document.getElementById('askForUnknownFields').checked = s.askForUnknownFields !== false;

    renderProfileSelector(s);
    const activeProf = getActiveProfile(s);
    const prof = activeProf?.data || s.customProfile || {};
    document.getElementById('useCustomProfile').checked = Boolean(s.useCustomProfile);
    for (const [elId, key] of PROFILE_FIELDS) {
      const el = document.getElementById(elId);
      if (el) el.value = prof[key] || '';
    }

    document.getElementById('aiMode').value = s.aiMode || 'hybrid';
    document.getElementById('aiProvider').value = s.aiProvider || 'gemini';
    document.getElementById('geminiApiKey').value = s.geminiApiKey || '';
    document.getElementById('geminiModel').value = s.geminiModel || 'gemini-2.5-flash';
    document.getElementById('openaiApiKey').value = s.openaiApiKey || '';
    document.getElementById('openaiModel').value = s.openaiModel || 'gpt-4o-mini';
    document.getElementById('localOnlyDomains').value = (s.localOnlyDomains || []).join(', ');
  }

  function getActiveProfile(s) {
    const profiles = Array.isArray(s.profiles) ? s.profiles : [];
    return profiles.find((p) => p.id === s.activeProfileId) || profiles[0] || null;
  }

  function renderProfileSelector(s) {
    const select = document.getElementById('profileSelect');
    if (!select) return;
    const profiles = Array.isArray(s.profiles) ? s.profiles : [];
    select.innerHTML = '';
    for (const p of profiles) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === s.activeProfileId) opt.selected = true;
      select.appendChild(opt);
    }
    const delBtn = document.getElementById('btnDeleteProfile');
    if (delBtn) delBtn.disabled = profiles.length <= 1;
  }

  function readProfileFromForm() {
    const customProfile = {};
    for (const [elId, key] of PROFILE_FIELDS) {
      const el = document.getElementById(elId);
      customProfile[key] = el ? el.value.trim() : '';
    }
    return customProfile;
  }

  document.getElementById('profileSelect').addEventListener('change', async (e) => {
    const activeProfileId = e.target.value;
    state.settings = await storage.saveSettings({ activeProfileId });
    populateGeneralForm(state.settings);
    showToast(`Switched to ${getActiveProfile(state.settings)?.name || 'profile'}`);
  });

  document.getElementById('btnNewProfile').addEventListener('click', async () => {
    const name = window.prompt('New profile name (e.g., School, Freelance):');
    if (!name || !name.trim()) return;
    const id = `prof-${Date.now()}`;
    const profiles = [...(state.settings.profiles || []), { id, name: name.trim(), data: {} }];
    state.settings = await storage.saveSettings({ profiles, activeProfileId: id, useCustomProfile: true });
    populateGeneralForm(state.settings);
    showToast(`Created "${name.trim()}"`);
  });

  document.getElementById('btnRenameProfile').addEventListener('click', async () => {
    const active = getActiveProfile(state.settings);
    if (!active) return;
    const nextName = window.prompt('Rename profile:', active.name);
    if (!nextName || !nextName.trim()) return;
    const profiles = (state.settings.profiles || []).map((p) =>
      p.id === active.id ? { ...p, name: nextName.trim() } : p
    );
    state.settings = await storage.saveSettings({ profiles });
    renderProfileSelector(state.settings);
    showToast(`Renamed to "${nextName.trim()}"`);
  });

  document.getElementById('btnDeleteProfile').addEventListener('click', async () => {
    const profiles = state.settings.profiles || [];
    if (profiles.length <= 1) {
      showToast('At least one profile is required');
      return;
    }
    const active = getActiveProfile(state.settings);
    const remaining = profiles.filter((p) => p.id !== active?.id);
    state.settings = await storage.saveSettings({
      profiles: remaining,
      activeProfileId: remaining[0].id
    });
    populateGeneralForm(state.settings);
    showToast('Profile deleted');
  });

  document.getElementById('btnSaveProfile').addEventListener('click', async () => {
    const profileData = readProfileFromForm();
    const hasAnyValue = Object.values(profileData).some(Boolean);
    const useCustomCheckbox = document.getElementById('useCustomProfile');
    if (!state.settings.useCustomProfile && hasAnyValue) {
      useCustomCheckbox.checked = true;
    }

    const activeId = state.settings.activeProfileId;
    const profiles = (state.settings.profiles || []).map((p) =>
      p.id === activeId ? { ...p, data: profileData } : p
    );

    const updated = {
      profileOnboarded: true,
      useCustomProfile: useCustomCheckbox.checked,
      profiles,
      activeProfileId: activeId,
      customProfile: profileData
    };
    state.settings = await storage.saveSettings(updated);
    document.getElementById('onboardingBanner')?.classList.add('hidden');
    showToast(updated.useCustomProfile ? 'Profile saved & enabled' : 'Profile saved');
  });

  document.getElementById('btnClearProfile').addEventListener('click', async () => {
    const emptyProfile = {};
    for (const [elId, key] of PROFILE_FIELDS) {
      const el = document.getElementById(elId);
      if (el) el.value = '';
      emptyProfile[key] = '';
    }
    const activeId = state.settings.activeProfileId;
    const profiles = (state.settings.profiles || []).map((p) =>
      p.id === activeId ? { ...p, data: emptyProfile } : p
    );
    state.settings = await storage.saveSettings({
      profiles,
      customProfile: emptyProfile
    });
    showToast('Active profile cleared');
  });

  document.getElementById('btnSkipOnboarding').addEventListener('click', async () => {
    state.settings = await storage.saveSettings({ profileOnboarded: true });
    document.getElementById('onboardingBanner')?.classList.add('hidden');
    showToast('You can add or edit your profile anytime');
  });

  document.getElementById('btnSaveAI').addEventListener('click', async () => {
    const updated = {
      aiMode: document.getElementById('aiMode').value,
      aiProvider: document.getElementById('aiProvider').value,
      geminiApiKey: document.getElementById('geminiApiKey').value.trim(),
      geminiModel: document.getElementById('geminiModel').value.trim() || 'gemini-2.5-flash',
      openaiApiKey: document.getElementById('openaiApiKey').value.trim(),
      openaiModel: document.getElementById('openaiModel').value.trim() || 'gpt-4o-mini',
      localOnlyDomains: document
        .getElementById('localOnlyDomains')
        .value.split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean)
    };
    state.settings = await storage.saveSettings(updated);
    showToast('AI & Privacy settings saved');
  });

  document.getElementById('btnSaveGeneral').addEventListener('click', async () => {
    const updated = {
      languageMode: document.getElementById('languageMode').value,
      ethiopianPhoneFormat: document.getElementById('ethiopianPhoneFormat').value,
      emailDomain: document.getElementById('emailDomain').value.trim() || 'example.com',
      defaultPassword: document.getElementById('defaultPassword').value,
      passwordLength: Number(document.getElementById('passwordLength').value) || 12,
      ignoreFieldsRegex: document.getElementById('ignoreFieldsRegex').value.trim(),
      ignoredDomains: document
        .getElementById('ignoredDomains')
        .value.split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean),
      overwriteExisting: document.getElementById('overwriteExisting').checked,
      ignoreHiddenFields: document.getElementById('ignoreHiddenFields').checked,
      fillSelects: document.getElementById('fillSelects').checked,
      fillCustomComboboxes: document.getElementById('fillCustomComboboxes').checked,
      fillCheckboxesAndRadios: document.getElementById('fillCheckboxesAndRadios').checked,
      triggerEvents: document.getElementById('triggerEvents').checked,
      showToast: document.getElementById('showToast').checked,
      askForUnknownFields: document.getElementById('askForUnknownFields').checked
    };
    state.settings = await storage.saveSettings(updated);
    showToast('Settings saved');
  });

  function renderRules() {
    const query = (ruleSearchEl.value || '').trim().toLowerCase();
    rulesListEl.innerHTML = '';

    state.rules.forEach((rule, index) => {
      const haystack = `${rule.name} ${rule.type} ${(rule.matchers || []).join(' ')}`.toLowerCase();
      if (query && !haystack.includes(query)) return;

      const row = document.createElement('div');
      row.className = `rule-item ${rule.enabled === false ? 'disabled' : ''}`;

      const info = document.createElement('div');
      info.className = 'rule-info';

      const title = document.createElement('div');
      title.className = 'rule-title';
      title.innerHTML = `
        <strong>${escapeHtml(rule.name)}</strong>
        <span class="pill">${escapeHtml(rule.type)}</span>
        <span class="pill lang">${escapeHtml(rule.language || 'auto')}</span>
      `;

      const matchers = document.createElement('div');
      matchers.className = 'rule-matchers';
      matchers.textContent = `Matchers: ${(rule.matchers || []).join(', ')}`;

      info.appendChild(title);
      info.appendChild(matchers);

      const actions = document.createElement('div');
      actions.className = 'rule-actions';

      const toggleBtn = makeBtn(rule.enabled === false ? 'Enable' : 'Disable', async () => {
        rule.enabled = rule.enabled === false;
        await storage.saveRules(state.rules);
        renderRules();
      });

      const upBtn = makeBtn('↑', async () => {
        if (index === 0) return;
        [state.rules[index - 1], state.rules[index]] = [state.rules[index], state.rules[index - 1]];
        await storage.saveRules(state.rules);
        renderRules();
      });

      const downBtn = makeBtn('↓', async () => {
        if (index === state.rules.length - 1) return;
        [state.rules[index + 1], state.rules[index]] = [state.rules[index], state.rules[index + 1]];
        await storage.saveRules(state.rules);
        renderRules();
      });

      const editBtn = makeBtn('Edit', () => openRuleModal(rule));
      const delBtn = makeBtn('Delete', async () => {
        state.rules.splice(index, 1);
        await storage.saveRules(state.rules);
        renderRules();
        showToast('Rule deleted');
      });

      actions.append(toggleBtn, upBtn, downBtn, editBtn, delBtn);
      row.append(info, actions);
      rulesListEl.appendChild(row);
    });
  }

  function makeBtn(label, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn';
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function syncModalExtraFields() {
    const t = ruleTypeEl.value;
    customValueWrap.classList.toggle('hidden', t !== 'customText');
    regexPatternWrap.classList.toggle('hidden', t !== 'regex');
  }

  function openRuleModal(rule = null) {
    document.getElementById('modalTitle').textContent = rule ? 'Edit Custom Rule' : 'Add Custom Rule';
    document.getElementById('ruleId').value = rule?.id || '';
    document.getElementById('ruleName').value = rule?.name || '';
    document.getElementById('ruleType').value = rule?.type || 'firstName';
    document.getElementById('ruleLang').value = rule?.language || 'auto';
    document.getElementById('ruleMatchers').value = (rule?.matchers || []).join(', ');
    document.getElementById('ruleCustomValue').value = rule?.customValue || '';
    document.getElementById('ruleRegexPattern').value = rule?.regexPattern || '';
    syncModalExtraFields();
    ruleModal.classList.remove('hidden');
  }

  function closeRuleModal() {
    ruleModal.classList.add('hidden');
  }

  ruleTypeEl.addEventListener('change', syncModalExtraFields);
  ruleSearchEl.addEventListener('input', renderRules);
  document.getElementById('btnAddRule').addEventListener('click', () => openRuleModal(null));
  document.getElementById('btnCloseModal').addEventListener('click', closeRuleModal);
  document.getElementById('btnCancelModal').addEventListener('click', closeRuleModal);

  ruleForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('ruleId').value;
    const newRule = {
      id: id || `rule-${Date.now()}`,
      name: document.getElementById('ruleName').value.trim(),
      type: document.getElementById('ruleType').value,
      language: document.getElementById('ruleLang').value,
      matchers: document
        .getElementById('ruleMatchers')
        .value.split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      customValue: document.getElementById('ruleCustomValue').value,
      regexPattern: document.getElementById('ruleRegexPattern').value,
      enabled: true
    };

    if (id) {
      const idx = state.rules.findIndex((r) => r.id === id);
      if (idx >= 0) {
        newRule.enabled = state.rules[idx].enabled !== false;
        state.rules[idx] = newRule;
      }
    } else {
      state.rules.unshift(newRule); // New rules take highest priority at the top
    }

    await storage.saveRules(state.rules);
    closeRuleModal();
    renderRules();
    showToast('Rule saved');
  });

  document.getElementById('btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bilingual-form-filler-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('importFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed.settings) state.settings = await storage.saveSettings(parsed.settings);
      if (Array.isArray(parsed.rules)) state.rules = await storage.saveRules(parsed.rules);
      populateGeneralForm(state.settings);
      renderRules();
      renderSavedAnswers();
      showToast('Backup imported');
    } catch (_) {
      showToast('Invalid JSON backup file');
    }
    e.target.value = '';
  });

  document.getElementById('btnResetStats')?.addEventListener('click', async () => {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      const area = chrome.storage.local || chrome.storage.sync;
      await new Promise((res) => area.set({ [storage.STORAGE_KEYS.STATS]: { totalFills: 0, totalFields: 0 } }, res));
    }
    showToast('Fill stats reset');
  });

  document.getElementById('btnReset').addEventListener('click', async () => {
    state = await storage.resetAll();
    populateGeneralForm(state.settings);
    renderRules();
    renderSavedAnswers();
    showToast('Reset to defaults');
  });

  function renderSavedAnswers() {
    const container = document.getElementById('savedAnswersList');
    if (!container) return;
    const saved = state.settings.savedAnswers || {};
    const entries = Object.entries(saved);
    container.innerHTML = '';

    if (entries.length === 0) {
      const empty = document.createElement('p');
      empty.style.fontSize = '12.5px';
      empty.style.color = '#52525b';
      empty.textContent = 'No saved question answers yet. When you answer an unknown field popup, it appears here so you can edit or remove it anytime.';
      container.appendChild(empty);
      return;
    }

    const metaMap = state.settings.savedQuestionMeta || {};

    for (const [key, val] of entries) {
      const displayQ = metaMap[key] || key;
      const row = document.createElement('div');
      row.className = 'rule-item';

      const info = document.createElement('div');
      info.className = 'rule-info';
      info.innerHTML = `<strong>${escapeHtml(displayQ)}</strong><span class="rule-matchers">${escapeHtml(val)}</span>`;

      const actions = document.createElement('div');
      actions.className = 'rule-actions';

      const editBtn = makeBtn('Edit', async () => {
        const next = window.prompt(`Edit saved answer for "${displayQ}":`, val);
        if (next === null) return;
        const updatedMap = { ...(state.settings.savedAnswers || {}) };
        const updatedMeta = { ...(state.settings.savedQuestionMeta || {}) };
        if (next.trim()) updatedMap[key] = next.trim();
        else {
          delete updatedMap[key];
          delete updatedMeta[key];
        }
        state.settings = await storage.saveSettings({ savedAnswers: updatedMap, savedQuestionMeta: updatedMeta });
        renderSavedAnswers();
        showToast('Saved answer updated');
      });

      const delBtn = makeBtn('Delete', async () => {
        const updatedMap = { ...(state.settings.savedAnswers || {}) };
        const updatedMeta = { ...(state.settings.savedQuestionMeta || {}) };
        delete updatedMap[key];
        delete updatedMeta[key];
        state.settings = await storage.saveSettings({ savedAnswers: updatedMap, savedQuestionMeta: updatedMeta });
        renderSavedAnswers();
        showToast('Saved answer deleted');
      });

      actions.append(editBtn, delBtn);
      row.append(info, actions);
      container.appendChild(row);
    }
  }

  async function init() {
    state = await storage.loadConfig();
    populateGeneralForm(state.settings);
    renderRules();
    renderSavedAnswers();

    const params = new URLSearchParams(window.location.search);
    const hashTab = window.location.hash.replace(/^#/, '');
    if (hashTab) {
      activateTab(hashTab);
    }
    if (params.get('onboarding') === '1' || !state.settings.profileOnboarded) {
      document.getElementById('onboardingBanner')?.classList.remove('hidden');
    }
  }

  init();
})();
