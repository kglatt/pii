import { detect } from './detectors';
import {
  PLACEHOLDER_LABELS,
  PRIORITY,
  type Category,
  type DetectOptions,
  type Finding
} from './types';

export interface Span {
  start: number;
  end: number;
  category: Category;
  placeholder: string;
}

export type Counts = Partial<Record<Category, number>>;

export interface RedactResult {
  text: string;
  spans: Span[];
}

const LABEL_TO_CATEGORY = new Map<string, Category>(
  PRIORITY.map((c) => [PLACEHOLDER_LABELS[c], c])
);

const PLACEHOLDER = /^\[([A-Z]+)_(\d+)\]$/;

/** Two values that mean the same thing share a placeholder. */
function normalize(category: Category, value: string): string {
  switch (category) {
    case 'email':
    case 'custom':
      return value.trim().toLowerCase();
    case 'phone':
    case 'card':
    case 'ssn':
      return value.replace(/\D/g, '');
    case 'iban':
      return value.replace(/ /g, '').toUpperCase();
    default:
      return value.trim();
  }
}

/**
 * A redactor hands out placeholders such as [EMAIL_1]. The same email always gets
 * the same placeholder, so the AI can still tell "the same person" apart.
 *
 * `seed` is an earlier placeholder map (from this browser session), so numbering
 * never collides across several pastes and answers can be restored later.
 */
export function createRedactor(opts: Partial<DetectOptions> = {}, seed: Record<string, string> = {}) {
  const map: Record<string, string> = { ...seed };
  const byValue = new Map<string, string>();
  const counters = new Map<Category, number>();
  const counts: Counts = {};

  for (const [placeholder, value] of Object.entries(seed)) {
    const m = PLACEHOLDER.exec(placeholder);
    const category = m ? LABEL_TO_CATEGORY.get(m[1] ?? '') : undefined;
    if (!m || !category) continue;
    counters.set(category, Math.max(counters.get(category) ?? 0, Number(m[2])));
    byValue.set(`${category}\u0000${normalize(category, value)}`, placeholder);
  }

  function placeholderFor(f: Finding): string {
    const key = `${f.category}\u0000${normalize(f.category, f.value)}`;
    let p = byValue.get(key);
    if (!p) {
      const n = (counters.get(f.category) ?? 0) + 1;
      counters.set(f.category, n);
      p = `[${PLACEHOLDER_LABELS[f.category]}_${n}]`;
      byValue.set(key, p);
      map[p] = f.value;
    }
    counts[f.category] = (counts[f.category] ?? 0) + 1;
    return p;
  }

  function spans(text: string): Span[] {
    return detect(text, opts).map((f) => ({
      start: f.start,
      end: f.end,
      category: f.category,
      placeholder: placeholderFor(f)
    }));
  }

  function redact(text: string): RedactResult {
    const found = spans(text);
    let out = '';
    let pos = 0;
    for (const s of found) {
      out += text.slice(pos, s.start) + s.placeholder;
      pos = s.end;
    }
    return { text: out + text.slice(pos), spans: found };
  }

  return {
    spans,
    redact,
    /** placeholder -> original. Keep it in memory only; it is the personal data. */
    map,
    counts,
    total: () => Object.values(counts).reduce((a, b) => a + (b ?? 0), 0)
  };
}

export type Redactor = ReturnType<typeof createRedactor>;

/** Puts originals back into text that still contains our placeholders. */
export function restore(text: string, map: Record<string, string>): string {
  return text.replace(/\[[A-Z]+_\d+\]/g, (p) => map[p] ?? p);
}

const NOUNS: Record<Category, [string, string]> = {
  custom: ['private term', 'private terms'],
  secret: ['secret', 'secrets'],
  card: ['card number', 'card numbers'],
  ssn: ['SSN', 'SSNs'],
  iban: ['bank account', 'bank accounts'],
  email: ['email', 'emails'],
  dob: ['birth date', 'birth dates'],
  phone: ['phone number', 'phone numbers'],
  address: ['address', 'addresses'],
  ip: ['IP address', 'IP addresses']
};

/** "2 emails, 1 phone number" */
export function describeCounts(counts: Counts): string {
  const parts: string[] = [];
  for (const c of PRIORITY) {
    const n = counts[c];
    if (n) parts.push(`${n} ${NOUNS[c][n === 1 ? 0 : 1]}`);
  }
  return parts.join(', ');
}

/** Cap how many entries we keep so the session map cannot grow without limit. */
export function trimMap(map: Record<string, string>, max = 1000): Record<string, string> {
  const keys = Object.keys(map);
  if (keys.length <= max) return map;
  const out: Record<string, string> = {};
  for (const k of keys.slice(keys.length - max)) out[k] = map[k] as string;
  return out;
}
