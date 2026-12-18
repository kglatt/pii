import { normalizeSettings } from './settings';
import { trimMap } from './redact';
import type { Settings } from './types';
import type { OptOutState } from './optouts';

/**
 * Everything is kept on this device. `storage.local` for settings and the
 * opt-out checklist; `storage.session` (cleared when the browser closes) for the
 * placeholder map, because that map contains the personal data itself.
 * Nothing here uses storage.sync, so nothing is uploaded to a Google account.
 */

export async function loadSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get('settings');
  return normalizeSettings(settings);
}

export async function saveSettings(s: Settings): Promise<void> {
  await chrome.storage.local.set({ settings: normalizeSettings(s) });
}

export async function loadRestoreMap(): Promise<Record<string, string>> {
  try {
    const { restoreMap } = await chrome.storage.session.get('restoreMap');
    return restoreMap && typeof restoreMap === 'object' ? (restoreMap as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function saveRestoreMap(map: Record<string, string>): Promise<void> {
  try {
    await chrome.storage.session.set({ restoreMap: trimMap(map) });
  } catch {
    /* session storage unavailable: restoring later just won't work */
  }
}

export async function clearRestoreMap(): Promise<void> {
  try {
    await chrome.storage.session.remove('restoreMap');
  } catch {
    /* nothing to clear */
  }
}

export async function loadOptOuts(): Promise<OptOutState> {
  const { optouts } = await chrome.storage.local.get('optouts');
  return optouts && typeof optouts === 'object' ? (optouts as OptOutState) : {};
}

export async function saveOptOuts(state: OptOutState): Promise<void> {
  await chrome.storage.local.set({ optouts: state });
}

export async function clearAllLocalData(): Promise<void> {
  await chrome.storage.local.clear();
  await clearRestoreMap();
}
