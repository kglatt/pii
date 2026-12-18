import {
  DEFAULT_CATEGORIES,
  PRIORITY,
  type Category,
  type DetectOptions,
  type Finding
} from './types';

/**
 * Pattern-based detection. Everything here runs locally and uses no network.
 *
 * What this can and cannot do: patterns find things that have a shape (emails,
 * card numbers, phone numbers, keys). They cannot find a person's name or a
 * free-form description. Those go in the "my own words" list.
 */

/** true = keep the whole match, false = drop it, tuple = keep this slice of the match. */
type Refine = (m: RegExpExecArray) => boolean | [number, number];

function scan(text: string, re: RegExp, category: Category, refine?: Refine): Finding[] {
  const out: Finding[] = [];
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = r.exec(text)) !== null) {
    if (m[0].length === 0) {
      r.lastIndex += 1;
      continue;
    }
    let from = 0;
    let to = m[0].length;
    if (refine) {
      const res = refine(m);
      if (res === false) continue;
      if (Array.isArray(res)) [from, to] = res;
    }
    out.push({
      category,
      start: m.index + from,
      end: m.index + to,
      value: text.slice(m.index + from, m.index + to)
    });
  }
  return out;
}

/** For patterns whose capture group 1 sits at the very end of the match. */
const lastGroup = (m: RegExpExecArray): [number, number] => {
  const g = m[1] ?? '';
  return [m[0].length - g.length, m[0].length];
};

// ---------- email ----------

const EMAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

export const detectEmail = (t: string) => scan(t, EMAIL, 'email');

// ---------- payment cards ----------

export function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

const CARD = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const CARD_PREFIX = /^(?:3[47]|35|4|5[1-5]|2[2-7]|6011|65|64[4-9]|62)/;

export const detectCard = (t: string) =>
  scan(t, CARD, 'card', (m) => {
    const d = m[0].replace(/\D/g, '');
    return d.length >= 13 && d.length <= 19 && CARD_PREFIX.test(d) && luhn(d);
  });

// ---------- US Social Security numbers ----------

const SSN_SEPARATED = /(?<![\d-])(?!000|666|9\d\d)\d{3}([- ])(?!00)\d{2}\1(?!0000)\d{4}(?![\d-])/g;
// Nine digits with no separators only count when the text says what they are.
const SSN_LABELLED = /(?:\bSSN\b|\bsocial security(?: number| no\.?| #)?)\s*[:#-]?\s*(\d{9})(?!\d)/gi;

export const detectSsn = (t: string) => [
  ...scan(t, SSN_SEPARATED, 'ssn'),
  ...scan(t, SSN_LABELLED, 'ssn', lastGroup)
];

// ---------- IBAN ----------

const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g;

function ibanValid(compact: string): boolean {
  if (compact.length < 15 || compact.length > 34) return false;
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const chunk = code >= 65 && code <= 90 ? String(code - 55) : ch;
    for (const digit of chunk) rem = (rem * 10 + (digit.charCodeAt(0) - 48)) % 97;
  }
  return rem === 1;
}

export const detectIban = (t: string) =>
  scan(t, IBAN, 'iban', (m) => ibanValid(m[0].replace(/ /g, '')));

// ---------- phone numbers ----------

const NANP =
  /(?<![\w.+-])(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-]?)\d{3}[\s.-]?\d{4}(?![\w-])/g;
const INTL = /(?<![\w.+-])\+\d{1,3}(?:[\s.-]?\(?\d{1,5}\)?){2,5}(?![\w-])/g;

export const detectPhone = (t: string) => [
  ...scan(t, NANP, 'phone', (m) => {
    let d = m[0].replace(/\D/g, '');
    if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
    if (d.length !== 10) return false;
    if (!/^[2-9]/.test(d)) return false; // no North American area code starts with 0 or 1
    if (/^(\d)\1{9}$/.test(d)) return false;
    return true;
  }),
  ...scan(t, INTL, 'phone', (m) => {
    const d = m[0].replace(/\D/g, '');
    return d.length >= 8 && d.length <= 15;
  })
];

// ---------- street addresses (US style) ----------

const STREET_SUFFIX =
  'Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Ter|Parkway|Pkwy|Circle|Cir|Highway|Hwy';

const ADDRESS = new RegExp(
  String.raw`(?<![\w#])\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s+){1,4}?(?:${STREET_SUFFIX})\b\.?` +
    String.raw`(?:,?\s+(?:Apt|Apartment|Unit|Suite|Ste|#)\.?\s*[\w-]+)?` +
    String.raw`(?:,\s*[A-Za-z.' -]{2,30},?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?)?`,
  'gi'
);

const ADDRESS_CORE = new RegExp(String.raw`^(\d{1,6})\s+((?:\S+\s+){1,4}?)(${STREET_SUFFIX})\b`, 'i');

export const detectAddress = (t: string) =>
  scan(t, ADDRESS, 'address', (m) => {
    const core = ADDRESS_CORE.exec(m[0]);
    if (!core) return false;
    const words = (core[2] ?? '').trim().split(/\s+/);
    // Street names are capitalised ("12 Oak Street"); "3 things on the way" is not an address.
    if (!words.every((w) => /^[A-Z0-9]/.test(w))) return false;
    return /^[A-Z]/.test(core[3] ?? '');
  });

// ---------- dates of birth ----------

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?';
const DOB = new RegExp(
  '(?:\\bDOB\\b|\\bD\\.O\\.B\\.?|\\bdate of birth\\b|\\bbirth ?date\\b|\\bborn(?: on)?\\b)' +
    '\\s*[:\\-]?\\s*(' +
    '\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}' +
    '|\\d{4}-\\d{2}-\\d{2}' +
    `|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}` +
    `|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH},?\\s+\\d{4}` +
    ')',
  'gi'
);

export const detectDob = (t: string) => scan(t, DOB, 'dob', lastGroup);

// ---------- IPv4 ----------

const IPV4 = /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.]\d|\d)/g;

export const detectIp = (t: string) => scan(t, IPV4, 'ip');

// ---------- secrets ----------

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{20,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g
];

const SECRET_ASSIGNMENT =
  /(?:\b(?:password|passwd|pwd|passphrase|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|token)\b["']?\s*[:=]\s*["']?)([^\s"',;]{6,})/gi;

const looksLikePlaceholder = (v: string) =>
  /^\[[A-Z]+_\d+\]$/.test(v) || /^(?:\*+|x+|<.*>|\$\{.*\}|\{\{.*\}\})$/i.test(v);

export const detectSecret = (t: string) => [
  ...SECRET_PATTERNS.flatMap((re) => scan(t, re, 'secret')),
  ...scan(t, SECRET_ASSIGNMENT, 'secret', (m) => {
    const v = m[1] ?? '';
    return looksLikePlaceholder(v) ? false : lastGroup(m);
  })
];

// ---------- the person's own words ----------

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function detectCustom(text: string, terms: string[]): Finding[] {
  const out: Finding[] = [];
  const seen = new Set<string>();
  for (const raw of terms) {
    const term = raw.trim();
    if (term.length < 2 || seen.has(term.toLowerCase())) continue;
    seen.add(term.toLowerCase());
    const left = /^\w/.test(term) ? '\\b' : '';
    const right = /\w$/.test(term) ? '\\b' : '';
    out.push(...scan(text, new RegExp(`${left}${escapeRegExp(term)}${right}`, 'gi'), 'custom'));
  }
  return out;
}

// ---------- putting it together ----------

const DETECTORS: Record<Exclude<Category, 'custom'>, (t: string) => Finding[]> = {
  secret: detectSecret,
  card: detectCard,
  ssn: detectSsn,
  iban: detectIban,
  email: detectEmail,
  dob: detectDob,
  phone: detectPhone,
  address: detectAddress,
  ip: detectIp
};

/**
 * Where two matches overlap, the longer one wins, so a name inside an email
 * address hides the whole address and not just the name. On a tie the category
 * priority decides (a card number beats a phone number).
 */
export function resolveOverlaps(text: string, all: Finding[]): Finding[] {
  const rank = new Map<Category, number>(PRIORITY.map((c, i) => [c, i]));
  const ordered = [...all].sort(
    (a, b) =>
      b.end - b.start - (a.end - a.start) ||
      (rank.get(a.category) ?? 99) - (rank.get(b.category) ?? 99) ||
      a.start - b.start
  );
  const taken = new Uint8Array(text.length + 1);
  const kept: Finding[] = [];
  for (const f of ordered) {
    let free = true;
    for (let i = f.start; i < f.end; i++) {
      if (taken[i]) {
        free = false;
        break;
      }
    }
    if (!free) continue;
    taken.fill(1, f.start, f.end);
    kept.push(f);
  }
  return kept.sort((a, b) => a.start - b.start);
}

export function detect(text: string, opts: Partial<DetectOptions> = {}): Finding[] {
  if (!text) return [];
  const categories = { ...DEFAULT_CATEGORIES, ...opts.categories };
  const all: Finding[] = [];
  for (const cat of PRIORITY) {
    if (!categories[cat]) continue;
    if (cat === 'custom') all.push(...detectCustom(text, opts.customTerms ?? []));
    else all.push(...DETECTORS[cat](text));
  }
  return resolveOverlaps(text, all);
}
