/** Small bits of "where is this person in the app" state. Kept on this device like everything else. */

const KEY = 'ui';

export interface UiState {
  /** The first-run welcome has been dismissed. */
  welcomed: boolean;
}

export async function loadUi(): Promise<UiState> {
  const { [KEY]: raw } = await chrome.storage.local.get(KEY);
  return { welcomed: !!(raw && typeof raw === 'object' && (raw as Partial<UiState>).welcomed === true) };
}

export async function saveUi(state: UiState): Promise<void> {
  await chrome.storage.local.set({ [KEY]: { welcomed: state.welcomed === true } });
}
