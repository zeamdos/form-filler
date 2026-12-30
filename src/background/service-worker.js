'use strict';

importScripts('../shared/defaults.js', '../shared/storage.js');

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

function createContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'ff-root',
      title: 'Bilingual Form Filler',
      contexts: ['page', 'editable', 'selection']
    });
    chrome.contextMenus.create({
      id: 'ff-fill-auto',
      parentId: 'ff-root',
      title: 'Fill All Forms (Auto EN / አማርኛ)',
      contexts: ['page', 'editable', 'selection']
    });
    chrome.contextMenus.create({
      id: 'ff-fill-empty',
      parentId: 'ff-root',
      title: 'Fill Empty Fields Only',
      contexts: ['page', 'editable', 'selection']
    });
    chrome.contextMenus.create({
      id: 'ff-fill-am',
      parentId: 'ff-root',
      title: 'Fill All Forms in Amharic (በአማርኛ ሙላ)',
      contexts: ['page', 'editable', 'selection']
    });
    chrome.contextMenus.create({
      id: 'ff-fill-en',
      parentId: 'ff-root',
      title: 'Fill All Forms in English',
      contexts: ['page', 'editable', 'selection']
    });
    chrome.contextMenus.create({
      id: 'ff-sep-1',
      parentId: 'ff-root',
      type: 'separator',
      contexts: ['editable']
    });
    chrome.contextMenus.create({
      id: 'ff-fill-form',
      parentId: 'ff-root',
      title: 'Fill This Form',
      contexts: ['editable']
    });
    chrome.contextMenus.create({
      id: 'ff-fill-input',
      parentId: 'ff-root',
      title: 'Fill This Input',
      contexts: ['editable']
    });
    chrome.contextMenus.create({
      id: 'ff-sep-2',
      parentId: 'ff-root',
      type: 'separator',
      contexts: ['page', 'editable']
    });
    chrome.contextMenus.create({
      id: 'ff-undo-fill',
      parentId: 'ff-root',
      title: 'Undo Last Fill',
      contexts: ['page', 'editable']
    });
    chrome.contextMenus.create({
      id: 'ff-clear-all',
      parentId: 'ff-root',
      title: 'Clear All Forms',
      contexts: ['page', 'editable']
    });
  });
}

chrome.runtime.onInstalled.addListener((details) => {
  createContextMenus();
  if (details?.reason === 'install') {
    chrome.tabs.create({
      url: chrome.runtime.getURL('src/options/options.html?onboarding=1#profile')
    });
  }
});

chrome.runtime.onStartup.addListener(() => {
  createContextMenus();
});

async function sendToTabWithFallback(tabId, message, frameId = undefined) {
  const sendOpts = typeof frameId === 'number' ? { frameId } : undefined;
  try {
    return await chrome.tabs.sendMessage(tabId, message, sendOpts);
  } catch (_) {
    // Content script wasn't injected yet (e.g. tab open prior to install)
    await chrome.scripting.executeScript({
      target: typeof frameId === 'number' ? { tabId, frameIds: [frameId] } : { tabId, allFrames: true },
      files: CONTENT_SCRIPTS
    });
    return await chrome.tabs.sendMessage(tabId, message, sendOpts);
  }
}

function flashBadge(tabId, count) {
  if (!tabId) return;
  const text = count > 0 ? String(count) : '0';
  chrome.action.setBadgeText({ tabId, text });
  chrome.action.setBadgeBackgroundColor({ tabId, color: count > 0 ? '#10B981' : '#64748B' });
  setTimeout(() => {
    chrome.action.setBadgeText({ tabId, text: '' });
  }, 2000);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;

  const map = {
    'ff-fill-auto': { action: 'FILL_ALL', lang: null },
    'ff-fill-empty': { action: 'FILL_ALL_EMPTY', lang: null },
    'ff-fill-am': { action: 'FILL_ALL', lang: 'am' },
    'ff-fill-en': { action: 'FILL_ALL', lang: 'en' },
    'ff-fill-form': { action: 'FILL_TARGET_FORM', lang: null },
    'ff-fill-input': { action: 'FILL_TARGET_INPUT', lang: null },
    'ff-undo-fill': { action: 'UNDO_FILL' },
    'ff-clear-all': { action: 'CLEAR_ALL' }
  };

  const payload = map[info.menuItemId];
  if (!payload) return;

  try {
    const res = await sendToTabWithFallback(tab.id, payload, info.frameId);
    if (typeof res?.filledCount === 'number') {
      flashBadge(tab.id, res.filledCount);
    }
  } catch (err) {
    console.warn('FormFiller context action failed:', err);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  let payload = null;
  if (command === 'fill-all-forms') payload = { action: 'FILL_ALL', lang: null };
  else if (command === 'fill-amharic') payload = { action: 'FILL_ALL', lang: 'am' };
  else if (command === 'undo-last-fill') payload = { action: 'UNDO_FILL' };
  else if (command === 'clear-all-forms') payload = { action: 'CLEAR_ALL' };

  if (!payload) return;

  try {
    const res = await sendToTabWithFallback(tab.id, payload);
    if (typeof res?.filledCount === 'number') {
      flashBadge(tab.id, res.filledCount);
    }
  } catch (err) {
    console.warn('FormFiller command failed:', err);
  }
});

const KNOWN_AI_TYPES = [
  'firstName', 'middleName', 'lastName', 'fullName', 'email', 'confirmEmail',
  'phone', 'username', 'url', 'city', 'subcity', 'woreda', 'kebele', 'region',
  'country', 'zipCode', 'streetAddress', 'address', 'company', 'jobTitle',
  'nationalId', 'birthDate', 'ethiopianDate', 'age', 'subject', 'sentence',
  'paragraph', 'unknown'
];

function buildClassificationPrompt(fields) {
  return [
    'You are a form-field classifier for an English & Amharic (አማርኛ) form filler.',
    'For each input field below, determine:',
    '1. "lang": "am" (if Amharic, Ethiopic script, or Romanized Amharic) or "en" (English/default).',
    `2. "fieldType": one of [${KNOWN_AI_TYPES.join(', ')}]. Use "unknown" for unusual/open-ended questions.`,
    '3. "suggestedAnswer": if fieldType is "unknown", provide a short realistic sample answer in the detected language (Ethiopic script if "am", English if "en"). Otherwise "".',
    'Return ONLY valid JSON: {"results":[{"index":0,"lang":"en","fieldType":"firstName","suggestedAnswer":""}]}',
    '',
    'Fields:',
    JSON.stringify(fields)
  ].join('\n');
}

function parseJsonResponse(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  const list = Array.isArray(parsed) ? parsed : parsed?.results;
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item.index === 'number')
    .map((item) => ({
      index: item.index,
      lang: item.lang === 'am' ? 'am' : 'en',
      fieldType: KNOWN_AI_TYPES.includes(item.fieldType) ? item.fieldType : 'unknown',
      suggestedAnswer: typeof item.suggestedAnswer === 'string' ? item.suggestedAnswer.trim() : ''
    }));
}

async function classifyWithGemini(fields, apiKey, model) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const modelName = model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildClassificationPrompt(fields) }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return parseJsonResponse(text);
  } finally {
    clearTimeout(timer);
  }
}

async function classifyWithOpenAI(fields, apiKey, model) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You classify form fields and return strict JSON.' },
          { role: 'user', content: buildClassificationPrompt(fields) }
        ]
      })
    });
    if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || '';
    return parseJsonResponse(text);
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.action !== 'AI_CLASSIFY_FIELDS') return false;

  (async () => {
    const { settings } = await globalThis.FFEngine.storage.loadConfig();
    if (settings.aiMode !== 'hybrid') {
      return { ok: false, reason: 'local-only-mode' };
    }

    const fields = Array.isArray(msg.fields) ? msg.fields.slice(0, 25) : [];
    if (fields.length === 0) {
      return { ok: true, results: [] };
    }

    const provider = settings.aiProvider === 'openai' ? 'openai' : 'gemini';
    if (provider === 'gemini') {
      if (!settings.geminiApiKey) return { ok: false, reason: 'missing-api-key' };
      const results = await classifyWithGemini(fields, settings.geminiApiKey, settings.geminiModel);
      return { ok: true, provider, results };
    } else {
      if (!settings.openaiApiKey) return { ok: false, reason: 'missing-api-key' };
      const results = await classifyWithOpenAI(fields, settings.openaiApiKey, settings.openaiModel);
      return { ok: true, provider, results };
    }
  })()
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ ok: false, error: err?.message || 'ai-error' }));

  return true;
});
