import { classifyForm, interpretSubmit } from '../agent/decide';
import { covers, grant, sameFields } from '../agent/gate';
import { hostAllowed, looksLikeInstruction, minimalFields, siteUrl } from '../agent/guard';
import { profileProblems } from '../agent/profile';
import type { AgentMessage, AgentReply } from '../agent/protocol';
import type { PageRead } from '../agent/reader';
import { REGISTRY, registryHosts, siteById } from '../agent/registry';
import { planListing } from '../agent/score';
import * as store from '../agent/store';
import { applyRescan, DAY, findRow, inFlight, RESCAN_AFTER_DAYS, TRACKED, upsert } from '../agent/tracker';
import type { AgentEvent, EventKind, Evidence, Profile, Row, RunState, Site } from '../agent/types';

/**
 * The removal agent: goal, navigate, done.
 *
 *   scan each registry site -> score matches -> read the opt-out form -> show the person
 *   exactly what would be sent -> on approval, fill and submit -> wait for the person's
 *   CAPTCHA and email confirmation -> track -> re-scan.
 *
 * It drives one dedicated tab. That tab is fenced by a declarativeNetRequest rule so it
 * cannot load a page from a host outside the registry, whatever a page or a redirect says.
 */

const RULE_ID = 4101;
const TAB_KEY = 'agentTabId';
const PAGE_TIMEOUT_MS = 20_000;
const SITE_DELAY_MS = 600;

/* ---------- what the browser tells us about the agent tab ---------- */

interface NavInfo {
  status: number | null;
  offsite: string | null;
}
const nav = new Map<number, NavInfo>();

chrome.webRequest.onBeforeRedirect.addListener(
  (d) => {
    const n = nav.get(d.tabId);
    if (n && !hostAllowed(d.redirectUrl, registryHosts())) n.offsite ??= d.redirectUrl;
  },
  { urls: ['<all_urls>'], types: ['main_frame'] }
);

chrome.webRequest.onCompleted.addListener(
  (d) => {
    const n = nav.get(d.tabId);
    if (n) n.status = d.statusCode;
  },
  { urls: ['<all_urls>'], types: ['main_frame'] }
);

// A worker that restarts has no operation in flight, so any "running" marker left behind is stale.
void store.loadRun().then((r) => (r.state !== 'idle' ? store.saveRun({ state: 'idle', at: Date.now() }) : undefined));

/* ---------- the agent's tabs, and the fence around them ---------- */

/**
 * The agent works in one tab. When a page shows a CAPTCHA, that tab is handed to the person and left
 * exactly as it is (a solved CAPTCHA lives in the page), and the agent carries on in a fresh tab.
 */
interface Tabs {
  work: number | null;
  held: Record<string, number>;
}

const heldKey = (site: string, listing: string) => `${site}:${listing}`;

async function getTabs(): Promise<Tabs> {
  const saved = (await chrome.storage.session.get(TAB_KEY))[TAB_KEY] as Tabs | undefined;
  return saved && typeof saved === 'object' ? { work: saved.work ?? null, held: saved.held ?? {} } : { work: null, held: {} };
}

const putTabs = (t: Tabs) => chrome.storage.session.set({ [TAB_KEY]: t });

/** Wait until a new tab has finished loading its blank page, so that event is not mistaken for the first real page. */
async function settled(tabId: number): Promise<void> {
  for (let i = 0; i < 60; i++) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

const alive = (id: number) => chrome.tabs.get(id).then(() => true, () => false);

async function installFence(t: Tabs): Promise<void> {
  const ids = [t.work, ...Object.values(t.held)].filter((n): n is number => typeof n === 'number');
  if (ids.length === 0) {
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE_ID] });
    return;
  }
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [RULE_ID],
    addRules: [
      {
        id: RULE_ID,
        priority: 1,
        action: { type: chrome.declarativeNetRequest.RuleActionType.BLOCK },
        condition: {
          tabIds: ids,
          resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME],
          excludedRequestDomains: registryHosts()
        }
      }
    ]
  });
}

async function ensureTab(): Promise<number> {
  const tabs = await getTabs();
  if (tabs.work !== null && (await alive(tabs.work))) {
    await installFence(tabs);
    return tabs.work;
  }
  const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
  if (tab.id === undefined) throw new Error('could not open a tab');
  await settled(tab.id);
  const next = { ...tabs, work: tab.id };
  await putTabs(next);
  await installFence(next);
  return tab.id;
}

/** Hand the working tab to the person for a CAPTCHA. The next job gets a fresh tab. */
async function holdForCaptcha(site: string, listing: string, tabId: number): Promise<void> {
  const tabs = await getTabs();
  const next: Tabs = { work: tabs.work === tabId ? null : tabs.work, held: { ...tabs.held, [heldKey(site, listing)]: tabId } };
  await putTabs(next);
  await installFence(next);
}

async function heldTab(site: string, listing: string): Promise<number | null> {
  const id = (await getTabs()).held[heldKey(site, listing)];
  return id !== undefined && (await alive(id)) ? id : null;
}

/** Close the agent's tabs, except any that a person is still solving a CAPTCHA in. */
async function closeIdleTabs(): Promise<void> {
  const tabs = await getTabs();
  const waiting = new Set((await store.loadRows()).filter((r) => r.status === 'waiting_user:captcha').map((r) => heldKey(r.site, r.listing)));
  const keep: Record<string, number> = {};
  const close: number[] = tabs.work !== null ? [tabs.work] : [];
  for (const [key, id] of Object.entries(tabs.held)) (waiting.has(key) ? (keep[key] = id) : close.push(id));
  const next: Tabs = { work: null, held: keep };
  // Drop the fence for the tabs about to close first, so no rule ever points at a tab that is gone.
  await installFence(next).catch(() => undefined);
  await putTabs(next);
  for (const id of close) await chrome.tabs.remove(id).catch(() => undefined);
}

async function closeAllTabs(): Promise<void> {
  const tabs = await getTabs();
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE_ID] }).catch(() => undefined);
  await chrome.storage.session.remove(TAB_KEY);
  for (const id of [tabs.work, ...Object.values(tabs.held)]) if (id !== null) await chrome.tabs.remove(id).catch(() => undefined);
}

/** Switch to the agent tab so the person can solve a CAPTCHA. The window itself is not pulled to the front. */
async function bringToFront(tabId: number): Promise<void> {
  await chrome.tabs.update(tabId, { active: true });
}

function loadWaiter(tabId: number, ms = PAGE_TIMEOUT_MS): { promise: Promise<void>; cancel: () => void } {
  let cleanup = () => {};
  const promise = new Promise<void>((resolve, reject) => {
    let loading = false;
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('the page took too long to load'));
    }, ms);
    const onUpdated = (id: number, info: { status?: string }) => {
      if (id !== tabId) return;
      if (info.status === 'loading') loading = true;
      else if (info.status === 'complete' && loading) {
        cleanup();
        resolve();
      }
    };
    const onRemoved = (id: number) => {
      if (id !== tabId) return;
      cleanup();
      reject(new Error('the tab was closed'));
    };
    cleanup = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
  });
  promise.catch(() => undefined);
  return { promise, cancel: () => cleanup() };
}

async function navigate(tabId: number, url: string): Promise<void> {
  if (!hostAllowed(url, registryHosts())) throw new Error(`blocked: ${url} is not in the registry`);
  nav.set(tabId, { status: null, offsite: null });
  const waiter = loadWaiter(tabId);
  try {
    await chrome.tabs.update(tabId, { url });
    await waiter.promise;
  } catch (e) {
    waiter.cancel();
    throw e;
  }
}

async function callPage<T>(tabId: number, cmd: 'read' | 'submit', arg?: unknown): Promise<T> {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['agentpage.js'] });
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (c: string, a: unknown) => {
      const api = (globalThis as unknown as { __piiScrubAgent: Record<string, (x: unknown) => unknown> }).__piiScrubAgent;
      return (api[c] as (x: unknown) => unknown)(a);
    },
    args: [cmd, arg ?? null]
  });
  return res?.result as T;
}

/* ---------- working state ---------- */

let rowLock: Promise<unknown> = Promise.resolve();

/** Read-modify-write on the tracker, one at a time, so a click on the tool page and a running scan never overwrite each other. */
function mutateRows(change: (rows: Row[]) => Row[]): Promise<Row[]> {
  const run = rowLock.then(async () => {
    const next = change(await store.loadRows());
    await store.saveRows(next);
    return next;
  });
  rowLock = run.catch(() => undefined);
  return run;
}

class Work {
  rows: Row[] = [];
  evidence: Record<string, Evidence> = {};

  async init(): Promise<this> {
    [this.rows, this.evidence] = await Promise.all([store.loadRows(), store.loadEvidence()]);
    return this;
  }
  async set(site: string, listing: string, patch: Partial<Row>): Promise<void> {
    this.rows = await mutateRows((rows) => upsert(rows, site, listing, patch));
  }
  async drop(site: string, listing: string): Promise<void> {
    this.rows = await mutateRows((rows) => rows.filter((r) => !(r.site === site && r.listing === listing)));
  }
  async log(site: string, kind: EventKind, detail?: string): Promise<void> {
    await store.appendLog([{ at: Date.now(), site, kind, detail }]);
  }
  async evidenceFor(site: string, listing: string, part: 'before' | 'after', url: string, text: string): Promise<void> {
    const key = `${site}:${listing}`;
    const all = await store.loadEvidence();
    this.evidence = { ...all, [key]: { ...all[key], [part]: { at: Date.now(), url, text: text.slice(0, 400) } } };
    await store.saveEvidence(this.evidence);
  }
}

async function setRun(state: RunState, site?: string, error?: string): Promise<void> {
  await store.saveRun({ state, site, at: Date.now(), error });
}

let queue: Promise<unknown> = Promise.resolve();
let pending = 0;
let cancelRequested = false;
const busy = () => pending > 0;

function enqueue(job: () => Promise<void>): void {
  pending++;
  queue = queue
    .then(job)
    .catch(async (e: unknown) => {
      await setRun('idle', undefined, e instanceof Error ? e.message : String(e));
    })
    .finally(async () => {
      pending--;
      if (pending > 0) return;
      await closeIdleTabs().catch(() => undefined);
      await setRun('idle').catch(() => undefined);
      cancelRequested = false;
    });
}

/* ---------- reading and preparing ---------- */

const searchUrl = (site: Site, p: Profile) =>
  siteUrl(site, `${site.searchPath}?${new URLSearchParams({ first: p.first, last: p.last })}`);

const formUrl = (site: Site, listing: string) =>
  siteUrl(site, `${site.optOutPath}?listing=${encodeURIComponent(listing)}`);

/** Read the opt-out form for one of the person's own listings and decide whether it can be sent. */
async function prepare(w: Work, site: Site, profile: Profile, tab: number, listing: string, score: number | null): Promise<void> {
  const page = await navigate(tab, formUrl(site, listing)).then(() => callPage<PageRead>(tab, 'read'));
  const verdict = classifyForm(page, site);
  if (verdict.kind === 'paywall') {
    return w.set(site.id, listing, { score, status: 'needs_user:payment', note: 'the site asks for payment; nothing was paid', fields: undefined, approval: null });
  }
  if (verdict.kind === 'extra') {
    await w.log(site.id, 'unexpected_fields', verdict.fields.join(', '));
    return w.set(site.id, listing, { score, status: 'needs_user:extra_data', note: `the form now also requires ${verdict.fields.join(', ')}`, fields: undefined, approval: null });
  }
  const minimal = minimalFields(site, profile, listing);
  if (!minimal.ok) {
    return w.set(site.id, listing, { score, status: 'needs_user:extra_data', note: `needs ${minimal.unsupported.join(', ')}, which the agent will not fill in`, fields: undefined, approval: null });
  }
  await w.set(site.id, listing, { score, status: 'awaiting_approval', note: 'review exactly what will be sent', fields: minimal.fields, approval: null });
}

async function scanSite(w: Work, site: Site, profile: Profile, tab: number): Promise<void> {
  const url = searchUrl(site, profile);
  await navigate(tab, url);
  const page = await callPage<PageRead>(tab, 'read');
  const hosts = registryHosts();

  for (const n of page.notices) if (looksLikeInstruction(n)) await w.log(site.id, 'instruction_on_page_ignored', n.slice(0, 60));
  for (const h of new Set(page.linkHosts)) if (!hosts.includes(h)) await w.log(site.id, 'offsite_link_ignored', h);

  if (page.listings.length === 0) {
    if (!w.rows.some((r) => r.site === site.id && r.listing !== '-')) {
      await w.set(site.id, '-', { score: null, status: 'clear', note: 'no listing found' });
    }
    return;
  }
  await w.drop(site.id, '-');

  for (const lst of page.listings) {
    const existing = findRow(w.rows, site.id, lst.id);
    if (existing && inFlight(existing)) continue;
    const plan = planListing(profile, lst);
    if (plan.kind === 'act') {
      await w.evidenceFor(site.id, lst.id, 'before', url, lst.raw ?? '');
      await prepare(w, site, profile, tab, lst.id, plan.points);
    } else if (plan.kind === 'ask') {
      const { raw: _raw, ...card } = lst;
      await w.set(site.id, lst.id, { score: plan.points, status: 'needs_user:is_this_me', note: 'a close match, but not close enough to act on without you', card, fields: undefined, approval: null });
    } else {
      await w.set(site.id, lst.id, { score: plan.points, status: 'skipped_low_confidence', note: plan.why.join(', ') || 'no match', card: null });
    }
  }
}

/* ---------- submitting ---------- */

async function submitRow(w: Work, site: Site, row: Row, profile: Profile): Promise<void> {
  const approval = row.approval;
  if (!approval) throw new Error('nothing was approved for this listing');
  await setRun('submitting', site.id);

  // A tab left with the person for a CAPTCHA is used as it is. Anything else is a fresh look at the form.
  const held = await heldTab(site.id, row.listing);
  const tab = held ?? (await ensureTab());
  let page: PageRead;
  if (held === null) {
    page = await navigate(tab, formUrl(site, row.listing)).then(() => callPage<PageRead>(tab, 'read'));
  } else {
    page = await callPage<PageRead>(tab, 'read');
    // The page may only show the CAPTCHA as solved after a reload (the person's answer is held by the site).
    if (classifyForm(page, site).kind === 'ok' && page.flags.captcha && !page.flags.captchaSolved) {
      page = await navigate(tab, formUrl(site, row.listing)).then(() => callPage<PageRead>(tab, 'read'));
    }
  }
  const verdict = classifyForm(page, site);
  if (verdict.kind === 'paywall') {
    return w.set(site.id, row.listing, { status: 'needs_user:payment', note: 'the site asks for payment; nothing was paid', approval: null });
  }
  if (verdict.kind === 'extra') {
    await w.log(site.id, 'form_changed_after_approval', verdict.fields.join(', '));
    return w.set(site.id, row.listing, { status: 'needs_user:extra_data', note: `the form now also requires ${verdict.fields.join(', ')}`, approval: null });
  }
  if (verdict.captcha) {
    await w.set(site.id, row.listing, { status: 'waiting_user:captcha', note: 'solve the CAPTCHA in the tab that just came forward, then press Continue' });
    await holdForCaptcha(site.id, row.listing, tab);
    return bringToFront(tab);
  }

  // The profile may have changed since the approval: what would be sent must still be what was approved.
  const now = minimalFields(site, profile, row.listing);
  if (!now.ok || !covers(approval, site.host, now.fields)) {
    return w.set(site.id, row.listing, { status: 'awaiting_approval', note: 'your details changed; review what will be sent', fields: now.ok ? now.fields : undefined, approval: null });
  }

  const waiter = loadWaiter(tab);
  nav.set(tab, { status: null, offsite: null });
  const res = await callPage<{ ok: true } | { ok: false; error: string }>(tab, 'submit', {
    fields: approval.fields,
    allowedHosts: registryHosts(),
    passthrough: site.passthrough ?? []
  });
  if (!res.ok) {
    waiter.cancel();
    await w.log(site.id, 'form_changed_after_approval', res.error);
    return w.set(site.id, row.listing, { status: 'needs_user:extra_data', note: `stopped before sending: ${res.error}`, approval: null });
  }

  let timedOut = false;
  await waiter.promise.catch(() => {
    timedOut = true;
  });
  const seen = nav.get(tab);
  let text = '';
  try {
    text = (await callPage<PageRead>(tab, 'read')).text;
  } catch {
    /* a blocked redirect leaves the browser on an error page that cannot be read */
  }

  if (timedOut && !seen?.offsite) {
    return w.set(site.id, row.listing, { status: 'failed:timeout', note: 'the site did not answer; check whether the request went through', approval: null });
  }
  const outcome = interpretSubmit({ status: seen?.status ?? null, redirectedTo: seen?.offsite ?? null, text }, site, registryHosts());
  if (outcome.event) await w.log(outcome.event.site, outcome.event.kind, outcome.event.detail);

  const sent = outcome.status === 'submitted' || outcome.status === 'waiting_user:email_verification';
  const at = Date.now();
  if (sent) await w.evidenceFor(site.id, row.listing, 'after', siteUrl(site, '/optout/submit'), text);
  await w.set(site.id, row.listing, {
    status: outcome.status,
    note: outcome.note,
    approval: null,
    ...(sent ? { submittedAt: at, nextCheckAt: at + RESCAN_AFTER_DAYS * DAY } : {})
  });
}

async function confirmVerification(w: Work, site: Site, row: Row, tab: number): Promise<void> {
  const at = Date.now();
  if (site.verify) {
    await navigate(tab, siteUrl(site, `${site.verify.statusPath}?listing=${encodeURIComponent(row.listing)}`));
    const page = await callPage<PageRead>(tab, 'read');
    if (page.text.includes(site.verify.awaitingText)) {
      return w.set(site.id, row.listing, { note: 'the site is still waiting for your email confirmation' });
    }
  }
  await w.set(site.id, row.listing, { status: 'submitted', note: 'email confirmed by you', submittedAt: at, nextCheckAt: at + RESCAN_AFTER_DAYS * DAY });
}

/* ---------- re-scan ---------- */

async function rescan(w: Work, profile: Profile, tab: number): Promise<void> {
  const siteIds = [...new Set(w.rows.filter((r) => TRACKED.includes(r.status)).map((r) => r.site))];
  for (const id of siteIds) {
    if (cancelRequested) break;
    const site = siteById(id);
    if (!site) continue;
    await setRun('rescanning', id);
    try {
      await navigate(tab, searchUrl(site, profile));
      const page = await callPage<PageRead>(tab, 'read');
      const present = new Set(page.listings.map((l) => l.id));
      let events: AgentEvent[] = [];
      w.rows = await mutateRows((rows) => {
        const out = applyRescan(rows, id, present, Date.now());
        events = out.events;
        return out.rows;
      });
      await store.appendLog(events);
    } catch (e) {
      await w.log(id, 'site_error', e instanceof Error ? e.message : String(e));
    }
    await sleep(SITE_DELAY_MS);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- entry point for messages from the tool page ---------- */

const fail = (error: string): AgentReply => ({ ok: false, error });
const ok: AgentReply = { ok: true };

export async function handleAgentMessage(msg: AgentMessage): Promise<AgentReply> {
  if (msg.type === 'agent/stop') {
    cancelRequested = true;
    return ok;
  }
  if (msg.type === 'agent/reset') {
    if (busy()) return fail('Wait for the current run to finish, or stop it first.');
    await store.clearAgentData();
    await closeAllTabs();
    return ok;
  }
  const profile = await store.loadProfile();

  if (msg.type === 'agent/scan' || msg.type === 'agent/rescan') {
    if (busy()) return fail('The agent is already working. Wait until it is done.');
    const problems = profileProblems(profile);
    if (problems.length) return fail(`Fill in your profile first: ${problems.join(', ')}.`);
    if (REGISTRY.length === 0) return fail('No broker sites are enabled in this build yet. See the README.');
    const origins = REGISTRY.map((s) => `${s.scheme ?? 'https'}://${s.host}/*`);
    if (!(await chrome.permissions.contains({ origins }))) return fail('Allow access to the broker sites first (the browser will ask).');

    enqueue(async () => {
      const w = await new Work().init();
      const tab = await ensureTab();
      if (msg.type === 'agent/rescan') return rescan(w, profile, tab);
      for (const site of REGISTRY) {
        if (cancelRequested) break;
        await setRun('scanning', site.id);
        try {
          await scanSite(w, site, profile, tab);
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          await w.log(site.id, 'site_error', message);
          await w.set(site.id, '-', { score: null, status: 'failed:error', note: message });
        }
        await sleep(SITE_DELAY_MS);
      }
    });
    return ok;
  }

  // Everything else is about one row.
  const w = await new Work().init();
  const row = findRow(w.rows, msg.site, msg.listing);
  const site = siteById(msg.site);
  if (!row || !site) return fail('That listing is no longer in the tracker.');

  switch (msg.type) {
    case 'agent/identify':
      if (row.status !== 'needs_user:is_this_me') return fail('That question was already answered.');
      if (!msg.mine) {
        await w.set(row.site, row.listing, { status: 'asked_user_not_me', note: 'you said this is not you', card: null });
        return ok;
      }
      enqueue(async () => {
        const jobs = await new Work().init();
        const tab = await ensureTab();
        await setRun('scanning', site.id);
        await jobs.evidenceFor(site.id, row.listing, 'before', searchUrl(site, profile), row.card ? `${row.card.name} ${row.card.age} ${row.card.cities} ${row.card.relatives}` : '');
        await prepare(jobs, site, profile, tab, row.listing, row.score);
        await jobs.set(site.id, row.listing, { card: null });
      });
      return ok;

    case 'agent/resubmit':
      if (row.status !== 'relisted') return fail('Only a listing that came back can be sent again.');
      enqueue(async () => {
        const jobs = await new Work().init();
        await setRun('scanning', site.id);
        await prepare(jobs, site, profile, await ensureTab(), row.listing, row.score);
      });
      return ok;

    case 'agent/approve': {
      if (row.status !== 'awaiting_approval' || !row.fields) return fail('There is nothing waiting for approval on that listing.');
      if (!sameFields(row.fields, msg.shown)) return fail('What would be sent has changed since you looked. Review it again.');
      const approval = grant(site.host, row.listing, row.fields, Date.now());
      await w.set(row.site, row.listing, { approval, note: 'approved; sending' });
      enqueue(async () => {
        const jobs = await new Work().init();
        const current = findRow(jobs.rows, site.id, row.listing);
        if (current) await submitRow(jobs, site, current, profile);
      });
      return ok;
    }

    case 'agent/continue':
      if (row.status === 'waiting_user:captcha') {
        enqueue(async () => {
          const jobs = await new Work().init();
          const current = findRow(jobs.rows, site.id, row.listing);
          if (current) await submitRow(jobs, site, current, profile);
        });
        return ok;
      }
      if (row.status === 'waiting_user:email_verification') {
        enqueue(async () => {
          const jobs = await new Work().init();
          const current = findRow(jobs.rows, site.id, row.listing);
          if (current) await confirmVerification(jobs, site, current, await ensureTab());
        });
        return ok;
      }
      return fail('That listing is not waiting for you.');

    case 'agent/decline':
      await w.set(row.site, row.listing, { status: 'approval_declined', note: 'you chose not to send this', approval: null, fields: undefined });
      return ok;

    case 'agent/manual-done': {
      const at = Date.now();
      await w.set(row.site, row.listing, { status: 'submitted', note: 'handled by you on the site', approval: null, submittedAt: at, nextCheckAt: at + RESCAN_AFTER_DAYS * DAY });
      return ok;
    }

    case 'agent/dismiss':
      await w.set(row.site, row.listing, { status: 'dismissed', note: 'dismissed by you', approval: null, fields: undefined, card: null });
      return ok;
  }
}
