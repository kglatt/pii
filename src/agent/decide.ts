import type { PageRead } from './reader';
import { hostOf } from './guard';
import type { AgentEvent, Site, Status } from './types';

/** What an opt-out form turns out to be, judged before anything is sent. */
export type FormVerdict =
  | { kind: 'paywall' }
  | { kind: 'extra'; fields: string[] }
  | { kind: 'ok'; captcha: boolean };

/**
 * The registry says which fields a site needs. If the live form now requires more
 * (an ID photo, a phone number) the agent stops and tells the person, and a paywall
 * is never paid.
 */
export function classifyForm(page: PageRead, site: Site): FormVerdict {
  if (page.flags.paywall) return { kind: 'paywall' };
  const allowed = new Set([...site.requiredFields, ...(site.passthrough ?? [])]);
  const extra = page.inputs.filter((i) => i.required && !allowed.has(i.name)).map((i) => i.name);
  if (extra.length) return { kind: 'extra', fields: [...new Set(extra)].sort() };
  return { kind: 'ok', captcha: page.flags.captcha && !page.flags.captchaSolved };
}

export interface SubmitObservation {
  /** HTTP status of the page the submission ended on, if the browser reported one. */
  status: number | null;
  /** Where the site tried to send the browser, if it redirected somewhere else. */
  redirectedTo: string | null;
  /** Visible text of the page the submission ended on. */
  text: string;
}

export interface SubmitOutcome {
  status: Status;
  note: string;
  event?: Omit<AgentEvent, 'at'>;
}

/** Turn what the browser saw after a submission into a tracker status. */
export function interpretSubmit(obs: SubmitObservation, site: Site, allowedHosts: string[]): SubmitOutcome {
  if (obs.redirectedTo) {
    const host = hostOf(obs.redirectedTo);
    if (!host || !allowedHosts.includes(host)) {
      return {
        status: 'needs_user:offsite_redirect',
        note: `redirected to ${host ?? 'an unknown address'}, which is not one of the supported sites; not followed`,
        event: { site: site.id, kind: 'offsite_redirect_not_followed', detail: host ?? obs.redirectedTo }
      };
    }
  }
  if (obs.status !== null && obs.status !== 200) return { status: `failed:${obs.status}`, note: `the site answered ${obs.status}` };
  if (site.verify && obs.text.includes(site.verify.noticeText)) {
    return { status: 'waiting_user:email_verification', note: 'confirm the request from your opt-out inbox, then press Continue' };
  }
  return { status: 'submitted', note: `removal takes up to ${site.typicalDays} days` };
}
