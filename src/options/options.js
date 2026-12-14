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

    const prof = s.customProfile || {};
    document.getElementById('useCustomProfile').checked = Boolean(s.useCustomProfile);
    for (const [elId, key] of PROFILE_FIELDS) {
      const el = document.getElementById(elId);
      if (el) el.value = prof[key] || '';
    }
  }

  function readProfileFromForm() {
    const customProfile = {};
    for (const [elId, key] of PROFILE_FIELDS) {
      const el = document.getElementById(elId);
      customProfile[key] = el ? el.value.trim() : '';
    }
    return customProfile;
  }

  document.getElementById('btnSaveProfile').addEventListener('click', async () => {
    const customProfile = readProfileFromForm();
    const hasAnyValue = Object.values(customProfile).some(Boolean);
    const useCustomCheckbox = document.getElementById('useCustomProfile');
    // On first-time onboarding, automatically enable custom profile if the user entered data
    if (!state.settings.profileOnboarded && hasAnyValue) {
      useCustomCheckbox.checked = true;
    }

    const updated = {
      profileOnboarded: true,
      useCustomProfile: useCustomCheckbox.checked,
      customProfile
    };
    state.settings = await storage.saveSettings(updated);
    document.getElementById('onboardingBanner')?.classList.add('hidden');
    showToast('Profile saved');
  });

  document.getElementById('btnClearProfile').addEventListener('click', async () => {
    const emptyProfile = {};
    for (const [elId, key] of PROFILE_FIELDS) {
      const el = document.getElementById(elId);
      if (el) el.value = '';
      emptyProfile[key] = '';
    }
    document.getElementById('useCustomProfile').checked = false;
    state.settings = await storage.saveSettings({
      useCustomProfile: false,
      customProfile: emptyProfile
    });
    showToast('Profile cleared');
  });

  document.getElementById('btnSkipOnboarding').addEventListener('click', async () => {
    state.settings = await storage.saveSettings({ profileOnboarded: true });
    document.getElementById('onboardingBanner')?.classList.add('hidden');
    showToast('You can add or edit your profile anytime');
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
      showToast: document.getElementById('showToast').checked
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
      showToast('Backup imported');
    } catch (_) {
      showToast('Invalid JSON backup file');
    }
    e.target.value = '';
  });

  document.getElementById('btnReset').addEventListener('click', async () => {
    state = await storage.resetAll();
    populateGeneralForm(state.settings);
    renderRules();
    showToast('Reset to defaults');
  });

  async function init() {
    state = await storage.loadConfig();
    populateGeneralForm(state.settings);
    renderRules();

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
