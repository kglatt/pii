export type OptOutStatus = 'todo' | 'submitted' | 'confirmed' | 'not-listed';

export interface OptOutEntry {
  status: OptOutStatus;
  /** When the person last changed this row (ms since epoch). */
  updatedAt: number;
  /** When to look again. Listings tend to come back, so every finished row gets a re-check date. */
  nextCheck: number | null;
}

export type OptOutState = Record<string, OptOutEntry>;

/** Brokers re-list people as new data arrives; every few months is the usual advice. */
export const RECHECK_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export const STATUS_LABELS: Record<OptOutStatus, string> = {
  todo: 'Not started',
  submitted: 'Request sent',
  confirmed: 'Removed (confirmed)',
  'not-listed': "I'm not listed"
};

export function setStatus(
  state: OptOutState,
  id: string,
  status: OptOutStatus,
  now: number = Date.now()
): OptOutState {
  const next: OptOutState = { ...state };
  if (status === 'todo') {
    delete next[id];
    return next;
  }
  next[id] = { status, updatedAt: now, nextCheck: now + RECHECK_DAYS * DAY_MS };
  return next;
}

export function statusOf(state: OptOutState, id: string): OptOutStatus {
  return state[id]?.status ?? 'todo';
}

/** Rows whose re-check date has passed. */
export function dueIds(state: OptOutState, now: number = Date.now()): string[] {
  return Object.entries(state)
    .filter(([, e]) => e.nextCheck !== null && e.nextCheck <= now)
    .map(([id]) => id);
}

/** How many of the given rows are no longer "not started". */
export function progress(state: OptOutState, ids: string[]): { done: number; total: number } {
  return { done: ids.filter((id) => statusOf(state, id) !== 'todo').length, total: ids.length };
}

export function daysUntil(ts: number, now: number = Date.now()): number {
  return Math.ceil((ts - now) / DAY_MS);
}
