/** Opens the OnePII page, reusing the tab if it is already open. */
export type Where = 'home' | 'remove' | 'clean' | 'settings';

export async function openApp(where: Where = 'home'): Promise<void> {
  const base = chrome.runtime.getURL('app.html');
  const [existing] = await chrome.tabs.query({ url: `${base}*` });
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true, url: `${base}#${where}` });
    if (existing.windowId !== undefined) await chrome.windows.update(existing.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: `${base}#${where}` });
  }
}
