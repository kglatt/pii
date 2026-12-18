import {
  CATEGORIES,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  type CategoryToggles,
  type PasteMode,
  type Settings
} from './types';

const MODES: PasteMode[] = ['auto', 'ask', 'off'];

/** Turns whatever is in storage into a valid Settings object. */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const categories: CategoryToggles = { ...DEFAULT_CATEGORIES };
  if (r.categories && typeof r.categories === 'object') {
    for (const c of CATEGORIES) {
      const v = (r.categories as Record<string, unknown>)[c];
      if (typeof v === 'boolean') categories[c] = v;
    }
  }

  const customTerms = Array.isArray(r.customTerms)
    ? r.customTerms
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && t.length <= 200)
        .slice(0, 500)
    : [];

  const pasteMode = MODES.includes(r.pasteMode as PasteMode)
    ? (r.pasteMode as PasteMode)
    : DEFAULT_SETTINGS.pasteMode;

  return { pasteMode, categories, customTerms };
}
