import { describe, expect, it, vi } from 'vitest';
import { handlePaste, type PasteDeps, type PasteEventLike } from '../src/content/paste';
import { DEFAULT_SETTINGS, type Settings } from '../src/core/types';

function setup(overrides: Partial<Settings> = {}, deps: Partial<PasteDeps> = {}) {
  const inserted: string[] = [];
  const notices: string[] = [];
  const prompts: { onRedact: () => void; onOriginal: () => void }[] = [];
  let map: Record<string, string> = {};
  const full: PasteDeps = {
    bypass: () => false,
    insert: (_t, text) => {
      inserted.push(text);
      return true;
    },
    getMap: () => map,
    saveMap: (m) => {
      map = m;
    },
    notify: (m) => notices.push(m),
    prompt: (_i, onRedact, onOriginal) => prompts.push({ onRedact, onOriginal }),
    ...deps
  };
  const event = (text: string): PasteEventLike & { prevented: boolean; stopped: boolean } => {
    const e = {
      prevented: false,
      stopped: false,
      clipboardData: { getData: (t: string) => (t === 'text/plain' ? text : '') },
      target: null,
      preventDefault() {
        e.prevented = true;
      },
      stopImmediatePropagation() {
        e.stopped = true;
      }
    };
    return e;
  };
  const settings: Settings = { ...DEFAULT_SETTINGS, ...overrides };
  return { inserted, notices, prompts, event, settings, deps: full, getMap: () => map };
}

describe('paste guard', () => {
  it('replaces personal data in auto mode and keeps the page from seeing the original', () => {
    const t = setup();
    const e = t.event('Mail jane@example.com or call (415) 555-0132');
    expect(handlePaste(e, t.settings, t.deps)).toBe('redacted');
    expect(e.prevented && e.stopped).toBe(true);
    expect(t.inserted).toEqual(['Mail [EMAIL_1] or call [PHONE_1]']);
    expect(t.getMap()['[EMAIL_1]']).toBe('jane@example.com');
    expect(t.notices[0]).toMatch(/2 items|1 email, 1 phone number/);
  });

  it('does nothing when there is nothing to hide, so normal pasting is untouched', () => {
    const t = setup();
    const e = t.event('just an ordinary sentence');
    expect(handlePaste(e, t.settings, t.deps)).toBe('ignored');
    expect(e.prevented).toBe(false);
    expect(t.inserted).toEqual([]);
  });

  it('does nothing when switched off or when the bypass shortcut is held', () => {
    const off = setup({ pasteMode: 'off' });
    expect(handlePaste(off.event('a@x.com'), off.settings, off.deps)).toBe('ignored');

    const held = setup({}, { bypass: () => true });
    const e = held.event('a@x.com');
    expect(handlePaste(e, held.settings, held.deps)).toBe('ignored');
    expect(e.prevented).toBe(false);
  });

  it('ignores pastes with no text (images, files)', () => {
    const t = setup();
    expect(handlePaste(t.event(''), t.settings, t.deps)).toBe('ignored');
  });

  it('never falls back to the original if the cleaned text cannot be inserted', () => {
    const insert = vi.fn(() => false);
    const t = setup({}, { insert });
    expect(handlePaste(t.event('a@x.com'), t.settings, t.deps)).toBe('blocked');
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(null, '[EMAIL_1]');
  });

  it('asks first in "ask" mode and inserts nothing until the person chooses', () => {
    const t = setup({ pasteMode: 'ask' });
    const e = t.event('a@x.com');
    expect(handlePaste(e, t.settings, t.deps)).toBe('prompted');
    expect(e.prevented).toBe(true);
    expect(t.inserted).toEqual([]);
    t.prompts[0]?.onRedact();
    expect(t.inserted).toEqual(['[EMAIL_1]']);
  });

  it('can paste the original when the person chooses that in "ask" mode', () => {
    const t = setup({ pasteMode: 'ask' });
    handlePaste(t.event('a@x.com'), t.settings, t.deps);
    t.prompts[0]?.onOriginal();
    expect(t.inserted).toEqual(['a@x.com']);
  });

  it('keeps numbering consistent across several pastes', () => {
    const t = setup();
    handlePaste(t.event('a@x.com'), t.settings, t.deps);
    handlePaste(t.event('b@y.com then a@x.com'), t.settings, t.deps);
    expect(t.inserted).toEqual(['[EMAIL_1]', '[EMAIL_2] then [EMAIL_1]']);
  });
});
