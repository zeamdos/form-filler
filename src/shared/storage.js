(function (root) {
  'use strict';

  const ns = (root.FFEngine = root.FFEngine || {});
  const STORAGE_KEYS = {
    SETTINGS: 'ff_settings_v1',
    RULES: 'ff_rules_v1',
    STATS: 'ff_stats_v1'
  };

  function normalizeProfiles(settings, defaults, hasExplicitProfiles = true) {
    const emptyData = defaults.settings.customProfile || {};
    let profiles = hasExplicitProfiles && Array.isArray(settings.profiles) && settings.profiles.length > 0
      ? settings.profiles.map((p) => ({
          id: p.id || `prof-${Date.now()}`,
          name: p.name || 'Profile',
          data: { ...emptyData, ...(p.data || {}) }
        }))
      : [
          { id: 'personal', name: 'Personal', data: { ...emptyData, ...(settings.customProfile || {}) } },
          { id: 'work', name: 'Work', data: { ...emptyData } }
        ];

    const activeId = profiles.some((p) => p.id === settings.activeProfileId)
      ? settings.activeProfileId
      : profiles[0].id;
    const active = profiles.find((p) => p.id === activeId) || profiles[0];

    return {
      ...settings,
      profiles,
      activeProfileId: active.id,
      customProfile: { ...emptyData, ...(active.data || {}) }
    };
  }

  function getDefaults() {
    return {
      settings: JSON.parse(JSON.stringify(ns.DEFAULT_SETTINGS || {})),
      rules: JSON.parse(JSON.stringify(ns.DEFAULT_RULES || []))
    };
  }

  function storageGet(area, keys) {
    return new Promise((resolve) => {
      if (!area) return resolve({});
      area.get(keys, (res) => {
        if (chrome.runtime?.lastError) resolve({});
        else resolve(res || {});
      });
    });
  }

  function storageSet(area, obj) {
    return new Promise((resolve, reject) => {
      if (!area) return resolve();
      area.set(obj, () => {
        if (chrome.runtime?.lastError) reject(chrome.runtime.lastError);
        else resolve();
      });
    });
  }

  async function loadConfig() {
    const defaults = getDefaults();
    if (typeof chrome === 'undefined' || !chrome.storage) {
      return defaults;
    }

    const [syncRes, localRes] = await Promise.all([
      storageGet(chrome.storage.sync, [STORAGE_KEYS.SETTINGS, STORAGE_KEYS.RULES]),
      storageGet(chrome.storage.local, [STORAGE_KEYS.SETTINGS, STORAGE_KEYS.RULES])
    ]);

    const syncSaved = syncRes[STORAGE_KEYS.SETTINGS];
    const localSaved = localRes[STORAGE_KEYS.SETTINGS];
    let savedSettings = {};
    if (syncSaved && localSaved) {
      savedSettings = (localSaved._updatedAt || 0) >= (syncSaved._updatedAt || 0) ? localSaved : syncSaved;
    } else {
      savedSettings = localSaved || syncSaved || {};
    }
    const settings = normalizeProfiles({
      ...defaults.settings,
      ...savedSettings,
      customProfile: {
        ...(defaults.settings.customProfile || {}),
        ...(savedSettings.customProfile || {})
      },
      savedAnswers: {
        ...(defaults.settings.savedAnswers || {}),
        ...(savedSettings.savedAnswers || {})
      },
      savedQuestionMeta: {
        ...(defaults.settings.savedQuestionMeta || {}),
        ...(savedSettings.savedQuestionMeta || {})
      }
    }, defaults, Array.isArray(savedSettings.profiles) && savedSettings.profiles.length > 0);

    let rules = defaults.rules;
    const storedRules = Array.isArray(localRes[STORAGE_KEYS.RULES]) && localRes[STORAGE_KEYS.RULES].length > 0
      ? localRes[STORAGE_KEYS.RULES]
      : Array.isArray(syncRes[STORAGE_KEYS.RULES]) && syncRes[STORAGE_KEYS.RULES].length > 0
        ? syncRes[STORAGE_KEYS.RULES]
        : null;

    if (storedRules) {
      // Keep user's rule order/enablement/custom rules while merging any newly added default matchers
      const defaultById = new Map(defaults.rules.map((r) => [r.id, r]));
      const seenIds = new Set();
      rules = storedRules.map((r) => {
        seenIds.add(r.id);
        const def = defaultById.get(r.id);
        if (!def) return r;
        const mergedMatchers = [...new Set([...(r.matchers || []), ...(def.matchers || [])])];
        return { ...r, matchers: mergedMatchers };
      });
      for (const def of defaults.rules) {
        if (!seenIds.has(def.id)) rules.push(def);
      }
      // Ensure generic name fallback stays below specific rules (company, city, etc.)
      const genIdx = rules.findIndex((r) => r.id === 'rule-generic-name');
      const compIdx = rules.findIndex((r) => r.id === 'rule-company');
      if (genIdx >= 0 && compIdx >= 0 && genIdx < compIdx) {
        const [genRule] = rules.splice(genIdx, 1);
        const subjIdx = rules.findIndex((r) => r.id === 'rule-subject');
        rules.splice(subjIdx >= 0 ? subjIdx + 1 : rules.length, 0, genRule);
      }
    }

    return { settings, rules };
  }

  async function saveSettings(partialSettings) {
    const defaults = getDefaults();
    const current = await loadConfig();
    const merged = {
      ...current.settings,
      ...partialSettings,
      _updatedAt: Date.now(),
      savedAnswers: partialSettings.savedAnswers !== undefined
        ? partialSettings.savedAnswers
        : current.settings.savedAnswers,
      savedQuestionMeta: partialSettings.savedQuestionMeta !== undefined
        ? partialSettings.savedQuestionMeta
        : current.settings.savedQuestionMeta
    };

    // Keep active profile's data and customProfile in sync
    let profiles = Array.isArray(partialSettings.profiles)
      ? partialSettings.profiles
      : current.settings.profiles;
    const activeId = partialSettings.activeProfileId || current.settings.activeProfileId || profiles[0]?.id;

    if (partialSettings.customProfile && !partialSettings.profiles) {
      profiles = (profiles || []).map((p) =>
        p.id === activeId
          ? { ...p, data: { ...(p.data || {}), ...partialSettings.customProfile } }
          : p
      );
    }
    merged.profiles = profiles;
    merged.activeProfileId = activeId;

    const updated = normalizeProfiles(merged, defaults);
    if (typeof chrome === 'undefined' || !chrome.storage) return updated;

    await Promise.all([
      storageSet(chrome.storage.local, { [STORAGE_KEYS.SETTINGS]: updated }).catch(() => {}),
      storageSet(chrome.storage.sync, { [STORAGE_KEYS.SETTINGS]: updated }).catch(() => {})
    ]);
    return updated;
  }

  async function saveRules(rules) {
    if (typeof chrome === 'undefined' || !chrome.storage) return rules;
    const area = chrome.storage.local || chrome.storage.sync;
    await storageSet(area, { [STORAGE_KEYS.RULES]: rules });
    return rules;
  }

  async function resetAll() {
    const defaults = getDefaults();
    defaults.settings._updatedAt = Date.now();
    if (typeof chrome === 'undefined' || !chrome.storage) return defaults;
    await Promise.all([
      storageSet(chrome.storage.local, { [STORAGE_KEYS.SETTINGS]: defaults.settings }).catch(() => {}),
      storageSet(chrome.storage.sync, { [STORAGE_KEYS.SETTINGS]: defaults.settings }).catch(() => {}),
      storageSet(chrome.storage.local || chrome.storage.sync, { [STORAGE_KEYS.RULES]: defaults.rules })
    ]);
    return defaults;
  }

  async function getStats() {
    const empty = { totalFills: 0, totalFields: 0 };
    if (typeof chrome === 'undefined' || !chrome.storage) return empty;
    const res = await storageGet(chrome.storage.local || chrome.storage.sync, [STORAGE_KEYS.STATS]);
    return { ...empty, ...(res[STORAGE_KEYS.STATS] || {}) };
  }

  async function recordFillStats(fieldsCount) {
    if (!fieldsCount || fieldsCount <= 0) return getStats();
    const cur = await getStats();
    const next = {
      totalFills: (cur.totalFills || 0) + 1,
      totalFields: (cur.totalFields || 0) + Number(fieldsCount)
    };
    if (typeof chrome !== 'undefined' && chrome.storage) {
      await storageSet(chrome.storage.local || chrome.storage.sync, { [STORAGE_KEYS.STATS]: next }).catch(() => {});
    }
    return next;
  }

  ns.storage = {
    STORAGE_KEYS,
    loadConfig,
    saveSettings,
    saveRules,
    getStats,
    recordFillStats,
    resetAll
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.storage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
