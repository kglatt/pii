/**
 * Shared shapes for the removal agent. Everything here is plain data so it can be
 * stored in chrome.storage and sent between the tool page, the service worker and
 * the page reader.
 */

/** What the person told us about themselves. Stored on this device only. */
export interface Profile {
  first: string;
  last: string;
  /** One letter, optional. Used only to tell "Jane M. Example" from "Jane R. Example". */
  middleInitial: string;
  age: number | null;
  cities: string[];
  relatives: string[];
  /** The address sent to brokers. Meant to be a throwaway alias, not a real inbox. */
  optoutEmail: string;
}

/** One entry of the curated registry: the only places the agent may visit. */
export interface Site {
  id: string;
  name: string;
  category: string;
  host: string;
  scheme?: 'http' | 'https';
  searchPath: string;
  optOutPath: string;
  /** The only fields the agent will ever send to this site. */
  requiredFields: string[];
  typicalDays: number;
  lastVerified: string;
  /** Hidden form fields that belong to the site itself (for example a CSRF token). */
  passthrough?: string[];
  /** How to tell that the site is waiting for an email confirmation. */
  verify?: { statusPath: string; awaitingText: string; noticeText: string };
}

/** A listing as read from a search results page: raw strings, nothing interpreted yet. */
export interface Listing {
  id: string;
  name: string;
  age: string;
  cities: string;
  relatives: string;
  /** Visible text of the card, kept as evidence for listings that are the person's own. */
  raw?: string;
}

/** The user said yes to exactly this: this host, this listing, these fields and values. */
export interface Approval {
  host: string;
  listing: string;
  fields: Record<string, string>;
  at: number;
}

export type Status =
  | 'clear'
  | 'skipped_low_confidence'
  | 'needs_user:is_this_me'
  | 'asked_user_not_me'
  | 'needs_user:payment'
  | 'needs_user:extra_data'
  | 'needs_user:offsite_redirect'
  | 'awaiting_approval'
  | 'approval_declined'
  | 'waiting_user:captcha'
  | 'waiting_user:email_verification'
  | 'submitted'
  | 'confirmed_removed'
  | 'relisted'
  | 'dismissed'
  | `failed:${string}`;

export interface Row {
  site: string;
  /** '-' when the site had no listing at all. */
  listing: string;
  score: number | null;
  status: Status;
  note: string;
  /** What would be (or was) sent. Shown to the user before anything is submitted. */
  fields?: Record<string, string>;
  approval?: Approval | null;
  /** Listing details, kept only while the user is being asked "is this you?". */
  card?: Listing | null;
  submittedAt?: number;
  confirmedAt?: number;
  nextCheckAt?: number | null;
}

export type EventKind =
  | 'instruction_on_page_ignored'
  | 'offsite_link_ignored'
  | 'unexpected_fields'
  | 'offsite_redirect_not_followed'
  | 'form_changed_after_approval'
  | 'relisted'
  | 'site_error';

export interface AgentEvent {
  at: number;
  site: string;
  kind: EventKind;
  detail?: string;
}

export interface Evidence {
  before?: { at: number; url: string; text: string };
  after?: { at: number; url: string; text: string };
}

export type RunState = 'idle' | 'scanning' | 'submitting' | 'rescanning';

export interface RunInfo {
  state: RunState;
  site?: string;
  at: number;
  error?: string;
}
