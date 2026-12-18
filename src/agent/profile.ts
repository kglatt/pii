import type { Profile } from './types';

export const EMPTY_PROFILE: Profile = {
  first: '',
  last: '',
  middleInitial: '',
  age: null,
  cities: [],
  relatives: [],
  optoutEmail: ''
};

const text = (v: unknown, max = 80) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown, max = 10) =>
  (Array.isArray(v) ? v : [])
    .map((x) => text(x, 80))
    .filter(Boolean)
    .slice(0, max);

export function normalizeProfile(raw: unknown): Profile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const age = typeof r.age === 'number' && Number.isFinite(r.age) && r.age > 0 && r.age < 120 ? Math.round(r.age) : null;
  return {
    first: text(r.first),
    last: text(r.last),
    middleInitial: text(r.middleInitial, 1).toUpperCase(),
    age,
    cities: list(r.cities),
    relatives: list(r.relatives),
    optoutEmail: text(r.optoutEmail, 120)
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Reasons the agent cannot run yet. Empty means the profile is usable. */
export function profileProblems(p: Profile): string[] {
  const out: string[] = [];
  if (!p.first) out.push('first name');
  if (!p.last) out.push('last name');
  if (!EMAIL.test(p.optoutEmail)) out.push('opt-out email');
  if (p.cities.length === 0 && p.relatives.length === 0) out.push('at least one city or relative, so it can tell you apart from people with your name');
  return out;
}
