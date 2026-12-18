import type { AgentMessage } from '../agent/protocol';
import { loadRows } from '../agent/store';
import { attentionCount } from '../agent/tracker';
import { dueIds } from '../core/optouts';
import { loadOptOuts } from '../core/storage';
import { handleAgentMessage } from './agent';

/**
 * The service worker opens the tool page, runs the right-click action, shows a badge
 * when something is waiting for you, and runs the removal agent (see agent.ts).
 * It makes no network requests of its own; the agent only drives one fenced tab.
 */

const MENU_ID = 'pii-scrub-redact-selection';
const ALARM = 'pii-scrub-recheck';

// Lets the content scripts read and write the session-only placeholder map.
void chrome.storage.session
  .setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' })
  .catch(() => undefined);

async function updateBadge(): Promise<void> {
  const due = dueIds(await loadOptOuts()).length + attentionCount(await loadRows(), Date.now());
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
  if (area === 'local' && (changes.optouts || changes['agent:rows'])) void updateBadge();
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

// Only the extension's own pages may command the agent, never a web page or a content script.
chrome.runtime.onMessage.addListener((message: AgentMessage, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
  if (!message || typeof message.type !== 'string' || !message.type.startsWith('agent/')) return false;
  handleAgentMessage(message).then(sendResponse, (e: unknown) =>
    sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) })
  );
  return true;
});
