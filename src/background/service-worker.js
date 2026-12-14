'use strict';

const CONTENT_SCRIPTS = [
  'src/shared/defaults.js',
  'src/shared/storage.js',
  'src/shared/data-en.js',
  'src/shared/data-am.js',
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
    'ff-fill-am': { action: 'FILL_ALL', lang: 'am' },
    'ff-fill-en': { action: 'FILL_ALL', lang: 'en' },
    'ff-fill-form': { action: 'FILL_TARGET_FORM', lang: null },
    'ff-fill-input': { action: 'FILL_TARGET_INPUT', lang: null },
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
  if (command === 'fill-all-forms') payload = { action: 'FILL_ALL', lang: 'auto' };
  else if (command === 'fill-amharic') payload = { action: 'FILL_ALL', lang: 'am' };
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
