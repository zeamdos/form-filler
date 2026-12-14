(function (root) {
  'use strict';

  const ns = (root.FFEngine = root.FFEngine || {});
  const STORAGE_KEYS = {
    SETTINGS: 'ff_settings_v1',
    RULES: 'ff_rules_v1'
  };

  function getDefaults() {
    return {
      settings: { ...(ns.DEFAULT_SETTINGS || {}) },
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
      storageGet(chrome.storage.local, [STORAGE_KEYS.RULES])
    ]);

    const savedSettings = syncRes[STORAGE_KEYS.SETTINGS] || {};
    const settings = {
      ...defaults.settings,
      ...savedSettings,
      customProfile: {
        ...(defaults.settings.customProfile || {}),
        ...(savedSettings.customProfile || {})
      }
    };

    let rules = defaults.rules;
    if (Array.isArray(localRes[STORAGE_KEYS.RULES]) && localRes[STORAGE_KEYS.RULES].length > 0) {
      rules = localRes[STORAGE_KEYS.RULES];
    } else if (Array.isArray(syncRes[STORAGE_KEYS.RULES]) && syncRes[STORAGE_KEYS.RULES].length > 0) {
      // One-time migration from sync to local to avoid 8KB sync item quota
      rules = syncRes[STORAGE_KEYS.RULES];
      storageSet(chrome.storage.local, { [STORAGE_KEYS.RULES]: rules }).catch(() => {});
    }

    return { settings, rules };
  }

  async function saveSettings(partialSettings) {
    const current = await loadConfig();
    const updated = {
      ...current.settings,
      ...partialSettings,
      customProfile: partialSettings.customProfile
        ? {
            ...(current.settings.customProfile || {}),
            ...partialSettings.customProfile
          }
        : current.settings.customProfile
    };
    if (typeof chrome === 'undefined' || !chrome.storage) return updated;

    await storageSet(chrome.storage.sync, { [STORAGE_KEYS.SETTINGS]: updated });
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
    if (typeof chrome === 'undefined' || !chrome.storage) return defaults;
    await Promise.all([
      storageSet(chrome.storage.sync, { [STORAGE_KEYS.SETTINGS]: defaults.settings }),
      storageSet(chrome.storage.local || chrome.storage.sync, { [STORAGE_KEYS.RULES]: defaults.rules })
    ]);
    return defaults;
  }

  ns.storage = {
    STORAGE_KEYS,
    loadConfig,
    saveSettings,
    saveRules,
    resetAll
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.storage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
