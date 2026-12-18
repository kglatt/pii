import type { Approval } from './types';

/**
 * The approval gate. Nothing is submitted unless the person approved exactly what is
 * about to be sent: this host, this listing, these fields with these values. An
 * approval is used once; the next submission (a relisting, say) needs a new one.
 */

export function sameFields(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

export function grant(host: string, listing: string, fields: Record<string, string>, now: number): Approval {
  return { host, listing, fields: { ...fields }, at: now };
}

/** Does this approval cover a POST of `data` to `host`? Extra, missing or changed fields: no. */
export function covers(approval: Approval | null | undefined, host: string, data: Record<string, string>): boolean {
  return !!approval && approval.host === host && sameFields(approval.fields, data);
}
