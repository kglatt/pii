/** Helpers for putting text into whatever box the person is typing in. */

export function isTextField(el: unknown): el is HTMLInputElement | HTMLTextAreaElement {
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(?:text|search|email|url|tel|)$/i.test(el.type));
}

export function isEditable(el: unknown): el is HTMLElement {
  return isTextField(el) || (el instanceof HTMLElement && el.isContentEditable);
}

/** The editable element that currently has focus, looking through open shadow roots. */
export function activeEditable(): HTMLElement | null {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return isEditable(el) ? el : null;
}

/**
 * Replaces the current selection with `text`, the way typing would, so the page's
 * own editor (React, ProseMirror, ...) sees a normal input and the undo stack works.
 */
export function insertText(target: EventTarget | null, text: string): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (el && isTextField(el) && document.activeElement !== el) el.focus();

  if (typeof document.execCommand === 'function') {
    try {
      if (document.execCommand('insertText', false, text)) return true;
    } catch {
      /* fall through to the manual path */
    }
  }
  if (el && isTextField(el)) {
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    el.setRangeText(text, start, end, 'end');
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    return true;
  }
  return false;
}

/** The whole text of an editable element. */
export function fieldText(el: HTMLElement): string {
  return isTextField(el) ? el.value : el.innerText;
}

/** Selects everything in an editable element so the next insert replaces it all. */
export function selectAllIn(el: HTMLElement): void {
  if (isTextField(el)) {
    el.focus();
    el.select();
    return;
  }
  el.focus();
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.removeAllRanges();
  sel.addRange(range);
}
