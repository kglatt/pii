import { createRedactor } from '../core/redact';
import { describeCounts } from '../core/redact';
import type { Settings } from '../core/types';

/**
 * The paste guard. When text is pasted into a page that has this script, we look
 * for personal data and swap it for placeholders before the page sees it.
 *
 * This is protection against accidents, not a security boundary: a page can still
 * read what you type, or what is on the clipboard before our handler runs.
 */

export interface PasteEventLike {
  clipboardData: { getData(type: string): string } | null;
  target: EventTarget | null;
  preventDefault(): void;
  stopImmediatePropagation(): void;
}

export interface PasteDeps {
  /** True while the person is holding the "paste original" shortcut. */
  bypass(): boolean;
  insert(target: EventTarget | null, text: string): boolean;
  /** placeholder -> original, kept for this browser session. Must answer immediately. */
  getMap(): Record<string, string>;
  saveMap(map: Record<string, string>): void;
  notify(message: string, detail?: string): void;
  /** Asks the person; calls exactly one of the two callbacks, or neither if ignored. */
  prompt(info: { message: string; detail: string }, onRedact: () => void, onOriginal: () => void): void;
}

export type PasteOutcome = 'ignored' | 'redacted' | 'prompted' | 'blocked';

export function handlePaste(e: PasteEventLike, settings: Settings, deps: PasteDeps): PasteOutcome {
  if (settings.pasteMode === 'off' || deps.bypass()) return 'ignored';

  const original = e.clipboardData?.getData('text/plain') ?? '';
  if (!original) return 'ignored';

  const redactor = createRedactor(
    { categories: settings.categories, customTerms: settings.customTerms },
    deps.getMap()
  );
  const result = redactor.redact(original);
  if (result.spans.length === 0) return 'ignored';

  // The paste is ours from here on: the page must not receive the original.
  e.preventDefault();
  e.stopImmediatePropagation();

  const summary = describeCounts(redactor.counts);
  const target = e.target;

  const doRedact = () => {
    if (deps.insert(target, result.text)) {
      deps.saveMap(redactor.map);
      deps.notify(`Hid ${summary}`, 'Press Ctrl/Cmd+Shift+V next time to paste the original.');
    } else {
      deps.notify('Paste cancelled', 'Could not insert the cleaned text here, so nothing was pasted.');
    }
  };

  if (settings.pasteMode === 'auto') {
    const ok = deps.insert(target, result.text);
    if (ok) {
      deps.saveMap(redactor.map);
      deps.notify(`Hid ${summary}`, 'Press Ctrl/Cmd+Shift+V next time to paste the original.');
      return 'redacted';
    }
    // Failing safe: never fall back to pasting the original.
    deps.notify('Paste cancelled', 'Could not insert the cleaned text here, so nothing was pasted.');
    return 'blocked';
  }

  deps.prompt(
    { message: `Found ${summary}`, detail: 'Hide it before pasting?' },
    doRedact,
    () => {
      deps.insert(target, original);
    }
  );
  return 'prompted';
}
