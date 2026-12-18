import { createRedactor, describeCounts } from '../core/redact';
import { loadRestoreMap, loadSettings, saveRestoreMap } from '../core/storage';
import { normalizeSettings } from '../core/settings';
import { DEFAULT_SETTINGS, type Settings } from '../core/types';
import { activeEditable, fieldText, insertText, selectAllIn } from './editable';
import { handlePaste, type PasteEventLike } from './paste';
import { showToast } from './toast';

/**
 * Runs on the AI chat sites listed in the manifest. It only reads text that is
 * pasted into the page (or the box you ask it to scan) and never sends anything
 * anywhere.
 */

let settings: Settings = DEFAULT_SETTINGS;
let restoreMap: Record<string, string> = {};
let bypassUntil = 0;

void loadSettings().then((s) => (settings = s));
void loadRestoreMap().then((m) => (restoreMap = m));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) settings = normalizeSettings(changes.settings.newValue);
  if (area === 'session' && changes.restoreMap) {
    restoreMap = (changes.restoreMap.newValue as Record<string, string> | undefined) ?? {};
  }
});

/** "Paste original" applies to the very next paste only, then switches itself off. */
const consumeBypass = (): boolean => {
  if (Date.now() >= bypassUntil) return false;
  bypassUntil = 0;
  return true;
};

const remember = (map: Record<string, string>) => {
  restoreMap = map;
  void saveRestoreMap(map);
};

/** Redacts everything in the box the person is typing in. Shortcut: Alt+Shift+R. */
function redactActiveField(): void {
  const el = activeEditable();
  if (!el) {
    showToast({ message: 'Click into a text box first', detail: 'Then press Alt+Shift+R again.' });
    return;
  }
  const text = fieldText(el);
  const redactor = createRedactor(
    { categories: settings.categories, customTerms: settings.customTerms },
    restoreMap
  );
  const out = redactor.redact(text);
  if (out.spans.length === 0) {
    showToast({ message: 'Nothing to hide in this box' });
    return;
  }
  selectAllIn(el);
  if (insertText(el, out.text)) {
    remember(redactor.map);
    showToast({ message: `Hid ${describeCounts(redactor.counts)}` });
  } else {
    showToast({ message: 'Could not change this box', detail: 'Use the PII Scrub page to clean the text instead.' });
  }
}

document.addEventListener(
  'keydown',
  (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'v') {
      bypassUntil = Date.now() + 1500;
    }
    if (e.altKey && e.shiftKey && e.code === 'KeyR') {
      e.preventDefault();
      redactActiveField();
    }
  },
  true
);

document.addEventListener(
  'paste',
  (e) => {
    handlePaste(e as unknown as PasteEventLike, settings, {
      bypass: consumeBypass,
      insert: insertText,
      getMap: () => restoreMap,
      saveMap: remember,
      notify: (message, detail) => showToast({ message, detail }),
      prompt: (info, onRedact, onOriginal) =>
        showToast({
          message: info.message,
          detail: info.detail,
          actions: [
            { label: 'Hide it', onClick: onRedact },
            { label: 'Paste original', onClick: onOriginal }
          ]
        })
    });
  },
  true
);
