import { dueIds } from '../core/optouts';
import { loadOptOuts } from '../core/storage';

/**
 * The service worker does three small jobs: open the tool page, run the
 * right-click action, and show a badge when an opt-out is due for a re-check.
 * It makes no network requests.
 */

const MENU_ID = 'pii-scrub-redact-selection';
const ALARM = 'pii-scrub-recheck';

// Lets the content scripts read and write the session-only placeholder map.
void chrome.storage.session
  .setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' })
  .catch(() => undefined);

async function updateBadge(): Promise<void> {
  const due = dueIds(await loadOptOuts()).length;
  await chrome.action.setBadgeText({ text: due ? String(due) : '' });
  if (due) await chrome.action.setBadgeBackgroundColor({ color: '#c1121f' });
}

function setUp(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Hide personal data in selection',
      contexts: ['selection', 'editable']
    });
  });
  void chrome.alarms.create(ALARM, { periodInMinutes: 24 * 60, delayInMinutes: 1 });
  void updateBadge();
}

chrome.runtime.onInstalled.addListener(setUp);
chrome.runtime.onStartup.addListener(() => void updateBadge());

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) void updateBadge();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.optouts) void updateBadge();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || tab?.id === undefined) return;
  void chrome.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [info.frameId ?? 0] },
    files: ['oneshot.js']
  });
});

chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('app.html');
  const [existing] = await chrome.tabs.query({ url });
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) await chrome.windows.update(existing.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
});
