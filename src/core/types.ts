/**
 * Categories of personal data the extension can find.
 * The order is the priority used when two matches overlap: earlier wins.
 */
export const PRIORITY = [
  'custom',
  'secret',
  'card',
  'ssn',
  'iban',
  'email',
  'dob',
  'phone',
  'address',
  'ip'
] as const;

export type Category = (typeof PRIORITY)[number];

export const CATEGORIES: readonly Category[] = PRIORITY;

export interface Finding {
  category: Category;
  /** Offset of the first character, in UTF-16 code units. */
  start: number;
  /** Offset just past the last character. */
  end: number;
  value: string;
}

export type CategoryToggles = Record<Category, boolean>;

export interface DetectOptions {
  categories: CategoryToggles;
  /** Words or phrases the person wants hidden: their own name, street, employer. */
  customTerms: string[];
}

export const DEFAULT_CATEGORIES: CategoryToggles = {
  custom: true,
  secret: true,
  card: true,
  ssn: true,
  iban: true,
  email: true,
  dob: true,
  phone: true,
  address: true,
  // Off by default: developers paste IP addresses all the time.
  ip: false
};

export const CATEGORY_LABELS: Record<Category, string> = {
  custom: 'My own words',
  secret: 'Passwords, API keys and tokens',
  card: 'Payment card numbers',
  ssn: 'US Social Security numbers',
  iban: 'Bank account numbers (IBAN)',
  email: 'Email addresses',
  dob: 'Dates of birth',
  phone: 'Phone numbers',
  address: 'Street addresses (US style)',
  ip: 'IPv4 addresses'
};

/** The word shown inside a placeholder, e.g. [EMAIL_1]. */
export const PLACEHOLDER_LABELS: Record<Category, string> = {
  custom: 'PRIVATE',
  secret: 'SECRET',
  card: 'CARD',
  ssn: 'SSN',
  iban: 'IBAN',
  email: 'EMAIL',
  dob: 'DOB',
  phone: 'PHONE',
  address: 'ADDRESS',
  ip: 'IP'
};

export type PasteMode = 'auto' | 'ask' | 'off';

export interface Settings {
  pasteMode: PasteMode;
  categories: CategoryToggles;
  customTerms: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  pasteMode: 'auto',
  categories: { ...DEFAULT_CATEGORIES },
  customTerms: []
};
