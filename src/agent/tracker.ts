import type { AgentEvent, Row, Status } from './types';

export const DAY = 86_400_000;
/** Look again this long after a submission, and after each confirmed removal. */
export const RESCAN_AFTER_DAYS = 30;

/** Rows the re-scan follows: a submission is made, so the question is whether it worked. */
export const TRACKED: Status[] = ['submitted', 'confirmed_removed', 'relisted'];

/** Rows that wait for the person to do something. */
const NEEDS_YOU: Status[] = [
  'needs_user:is_this_me',
  'awaiting_approval',
  'waiting_user:captcha',
  'waiting_user:email_verification',
  'needs_user:payment',
  'needs_user:extra_data',
  'needs_user:offsite_redirect',
  'relisted'
];

export const needsYou = (row: Row): boolean => NEEDS_YOU.includes(row.status);

/** A row that must not be re-planned by a fresh scan: it is in flight or already submitted. */
export const inFlight = (row: Row): boolean =>
  TRACKED.includes(row.status) || row.status === 'waiting_user:captcha' || row.status === 'waiting_user:email_verification';

export const rowKey = (site: string, listing: string): string => `${site}\u0000${listing}`;

export function upsert(rows: Row[], site: string, listing: string, patch: Partial<Row>): Row[] {
  const i = rows.findIndex((r) => r.site === site && r.listing === listing);
  const base: Row = i >= 0 ? (rows[i] as Row) : { site, listing, score: null, status: 'clear', note: '' };
  const next = { ...base, ...patch, site, listing };
  return i >= 0 ? rows.map((r, j) => (j === i ? next : r)) : [...rows, next];
}

export const findRow = (rows: Row[], site: string, listing: string): Row | undefined =>
  rows.find((r) => r.site === site && r.listing === listing);

/**
 * Re-scan one site: `present` is the set of listing ids the search page shows now.
 * A submitted listing that is gone is confirmed removed. A confirmed one that is back
 * is relisted, and needs a new approval before anything is sent again.
 */
export function applyRescan(rows: Row[], siteId: string, present: Set<string>, now: number): { rows: Row[]; events: AgentEvent[] } {
  const events: AgentEvent[] = [];
  const next = rows.map((r) => {
    if (r.site !== siteId || !TRACKED.includes(r.status)) return r;
    if (present.has(r.listing)) {
      if (r.status !== 'confirmed_removed') return r;
      events.push({ at: now, site: siteId, kind: 'relisted', detail: r.listing });
      return { ...r, status: 'relisted' as const, note: 'the listing came back; a new approval is needed', nextCheckAt: now };
    }
    if (r.status !== 'submitted') return r;
    return {
      ...r,
      status: 'confirmed_removed' as const,
      note: 'the listing is gone',
      confirmedAt: now,
      nextCheckAt: now + RESCAN_AFTER_DAYS * DAY
    };
  });
  return { rows: next, events };
}

/** Sites with a tracked row whose re-check date has come. */
export function dueRescanSites(rows: Row[], now: number): string[] {
  const due = rows.filter((r) => TRACKED.includes(r.status) && r.nextCheckAt != null && r.nextCheckAt <= now).map((r) => r.site);
  return [...new Set(due)];
}

/** How many things are waiting for the person: shown on the toolbar badge. */
export function attentionCount(rows: Row[], now: number): number {
  return rows.filter(needsYou).length + dueRescanSites(rows, now).length;
}

const FOUND: Status[] = [
  'awaiting_approval',
  'approval_declined',
  'waiting_user:captcha',
  'waiting_user:email_verification',
  'needs_user:payment',
  'needs_user:extra_data',
  'needs_user:offsite_redirect',
  'submitted',
  'confirmed_removed',
  'relisted',
  'dismissed'
];

export interface Summary {
  /** Listings confirmed to be the person's own. */
  found: number;
  /** Removal requests that were sent. */
  sent: number;
  /** Requests whose listing has since disappeared. */
  gone: number;
  /** Rows waiting for the person to do something. */
  waiting: number;
}

/** The headline numbers shown on Home and above the tracker. */
export function summarize(rows: Row[]): Summary {
  return {
    found: rows.filter((r) => r.listing !== '-' && FOUND.includes(r.status)).length,
    sent: rows.filter((r) => TRACKED.includes(r.status)).length,
    gone: rows.filter((r) => r.status === 'confirmed_removed').length,
    waiting: rows.filter(needsYou).length
  };
}
