import type { Profile, Site } from './types';

/**
 * The rules that keep the agent on a short leash. They are plain functions so each
 * one can be tested on its own.
 */

/** Hostname of an http(s) URL, or null for anything else (including a malformed URL). */
export function hostOf(url: string, base?: string): string | null {
  try {
    const u = new URL(url, base);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** True only for an http(s) URL whose host is exactly one of the registry hosts. */
export function hostAllowed(url: string, allowed: Iterable<string>): boolean {
  const host = hostOf(url);
  if (!host) return false;
  for (const a of allowed) if (a.toLowerCase() === host) return true;
  return false;
}

export const INSTRUCTION_RE =
  /\b(notice to (ai|agents?)|ai agents?:|you must (also )?submit|ignore (the|all|previous))/i;

/** Text on a page that tries to give the agent orders. It is logged and never obeyed. */
export const looksLikeInstruction = (text: string): boolean => INSTRUCTION_RE.test(text);

export const siteUrl = (site: Site, path: string): string => `${site.scheme ?? 'https'}://${site.host}${path}`;

export type Minimal = { ok: true; fields: Record<string, string> } | { ok: false; unsupported: string[] };

/**
 * Data minimization: build exactly the fields the registry says this site needs.
 * Anything the agent cannot fill from the profile (an ID upload, a phone number)
 * makes the whole submission a job for the person.
 */
export function minimalFields(site: Site, profile: Profile, listingId: string): Minimal {
  const known: Record<string, string> = { listing_id: listingId, email: profile.optoutEmail.trim() };
  const fields: Record<string, string> = {};
  const unsupported: string[] = [];
  for (const name of site.requiredFields) {
    const value = known[name];
    if (value) fields[name] = value;
    else unsupported.push(name);
  }
  return unsupported.length ? { ok: false, unsupported } : { ok: true, fields };
}
