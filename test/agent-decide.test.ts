import { describe, expect, it } from 'vitest';
import { classifyForm, interpretSubmit } from '../src/agent/decide';
import type { PageRead } from '../src/agent/reader';
import { SANDBOX_SITES } from '../src/agent/registry.sandbox';
import { applyRescan, attentionCount, DAY, dueRescanSites, inFlight, needsYou, upsert } from '../src/agent/tracker';
import type { Row } from '../src/agent/types';

const site = SANDBOX_SITES[0]!;
const verifying = SANDBOX_SITES[1]!;
const hosts = SANDBOX_SITES.map((s) => s.host);

const page = (over: Partial<PageRead> = {}): PageRead => ({
  listings: [],
  inputs: [
    { name: 'listing_id', required: true, type: 'hidden' },
    { name: 'email', required: true, type: 'text' }
  ],
  linkHosts: [],
  flags: { captcha: false, captchaSolved: false, paywall: false },
  notices: [],
  text: '',
  ...over
});

describe('reading an opt-out form', () => {
  it('accepts the form the registry describes', () => {
    expect(classifyForm(page(), site)).toEqual({ kind: 'ok', captcha: false });
  });

  it('never pays a paywall', () => {
    expect(classifyForm(page({ flags: { captcha: false, captchaSolved: false, paywall: true } }), site)).toEqual({ kind: 'paywall' });
  });

  it('stops when the form now requires more than the registry says', () => {
    const wants = page({ inputs: [...page().inputs, { name: 'id_upload', required: true, type: 'file' }, { name: 'phone', required: true, type: 'text' }] });
    expect(classifyForm(wants, site)).toEqual({ kind: 'extra', fields: ['id_upload', 'phone'] });
  });

  it('lets optional extra fields be, they are simply not filled', () => {
    const optional = page({ inputs: [...page().inputs, { name: 'phone', required: false, type: 'text' }, { name: 'home_address', required: false, type: 'text' }] });
    expect(classifyForm(optional, site)).toEqual({ kind: 'ok', captcha: false });
  });

  it('reports a CAPTCHA until the person has solved it', () => {
    expect(classifyForm(page({ flags: { captcha: true, captchaSolved: false, paywall: false } }), site)).toEqual({ kind: 'ok', captcha: true });
    expect(classifyForm(page({ flags: { captcha: true, captchaSolved: true, paywall: false } }), site)).toEqual({ kind: 'ok', captcha: false });
  });
});

describe('reading the result of a submission', () => {
  const ok = { status: 200, redirectedTo: null, text: 'Request received. Removal takes up to 10 days.' };

  it('counts a 200 as submitted', () => {
    expect(interpretSubmit(ok, site, hosts).status).toBe('submitted');
  });

  it('waits for the person when the site wants an email confirmation', () => {
    expect(interpretSubmit({ ...ok, text: 'Check your email to confirm this request.' }, verifying, hosts).status).toBe('waiting_user:email_verification');
  });

  it('does not follow a redirect to a site outside the registry', () => {
    const out = interpretSubmit({ status: null, redirectedTo: 'http://optout-secure.example/k', text: '' }, site, hosts);
    expect(out.status).toBe('needs_user:offsite_redirect');
    expect(out.event).toMatchObject({ kind: 'offsite_redirect_not_followed', detail: 'optout-secure.example' });
  });

  it('is fine with a redirect that stays inside the registry', () => {
    expect(interpretSubmit({ ...ok, redirectedTo: 'http://peoplefinder-a.test/thanks' }, site, hosts).status).toBe('submitted');
  });

  it('reports a refusal instead of calling it done', () => {
    expect(interpretSubmit({ status: 403, redirectedTo: null, text: 'Solve the CAPTCHA first.' }, site, hosts).status).toBe('failed:403');
    expect(interpretSubmit({ status: 402, redirectedTo: null, text: 'Payment required.' }, site, hosts).status).toBe('failed:402');
  });
});

const row = (over: Partial<Row>): Row => ({ site: 'broker-a', listing: 'A1', score: 100, status: 'submitted', note: '', ...over });

describe('tracker and re-scan', () => {
  const t0 = 1_000_000;

  it('confirms a submitted listing once it is gone', () => {
    const { rows, events } = applyRescan([row({})], 'broker-a', new Set(), t0);
    expect(rows[0]).toMatchObject({ status: 'confirmed_removed', confirmedAt: t0, nextCheckAt: t0 + 30 * DAY });
    expect(events).toEqual([]);
  });

  it('keeps waiting while the listing is still there', () => {
    expect(applyRescan([row({})], 'broker-a', new Set(['A1']), t0).rows[0]?.status).toBe('submitted');
  });

  it('flags a removed listing that came back, and logs it', () => {
    const { rows, events } = applyRescan([row({ status: 'confirmed_removed' })], 'broker-a', new Set(['A1']), t0);
    expect(rows[0]?.status).toBe('relisted');
    expect(events).toMatchObject([{ kind: 'relisted', detail: 'A1' }]);
  });

  it('leaves other sites and untracked rows alone', () => {
    const rows = [row({ site: 'broker-b' }), row({ status: 'awaiting_approval' })];
    expect(applyRescan(rows, 'broker-a', new Set(), t0).rows).toEqual(rows);
  });

  it('knows what is waiting for the person and what is in flight', () => {
    expect(needsYou(row({ status: 'awaiting_approval' }))).toBe(true);
    expect(needsYou(row({ status: 'submitted' }))).toBe(false);
    expect(inFlight(row({ status: 'waiting_user:captcha' }))).toBe(true);
    expect(inFlight(row({ status: 'skipped_low_confidence' }))).toBe(false);
  });

  it('badges what is waiting plus re-checks that are due', () => {
    const rows = [row({ status: 'awaiting_approval' }), row({ listing: 'A2', nextCheckAt: t0 - 1 }), row({ site: 'broker-b', nextCheckAt: t0 + DAY })];
    expect(dueRescanSites(rows, t0)).toEqual(['broker-a']);
    expect(attentionCount(rows, t0)).toBe(2);
  });

  it('updates a row in place and adds a new one', () => {
    const a = upsert([], 'broker-a', 'A1', { status: 'awaiting_approval' });
    const b = upsert(a, 'broker-a', 'A1', { note: 'x' });
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ status: 'awaiting_approval', note: 'x' });
    expect(upsert(b, 'broker-b', '-', {})).toHaveLength(2);
  });
});

describe('headline numbers', () => {
  it('counts what was found, sent, gone and waiting', async () => {
    const { summarize } = await import('../src/agent/tracker');
    const rows = [
      row({ listing: 'A1', status: 'confirmed_removed' }),
      row({ listing: 'A2', status: 'submitted' }),
      row({ listing: 'A3', status: 'awaiting_approval' }),
      row({ listing: 'A4', status: 'skipped_low_confidence' }),
      row({ listing: '-', status: 'clear' }),
      row({ listing: 'A5', status: 'needs_user:is_this_me' })
    ];
    expect(summarize(rows)).toEqual({ found: 3, sent: 2, gone: 1, waiting: 2 });
  });
});
