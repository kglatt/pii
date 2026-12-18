import { profileProblems, normalizeProfile } from '../agent/profile';
import { sendAgent, type AgentMessage } from '../agent/protocol';
import { REGISTRY, siteById } from '../agent/registry';
import { siteUrl } from '../agent/guard';
import { loadEvidence, loadLog, loadProfile, loadRows, loadRun, saveProfile, STORAGE_KEYS } from '../agent/store';
import { needsYou } from '../agent/tracker';
import type { AgentEvent, Evidence, Profile, Row, RunInfo, Status } from '../agent/types';
import { button, el } from './dom';

/**
 * The "Remove my data" tab: your profile, a button to look for your listings, the
 * questions the agent has for you (is this you, may I send this), and the tracker.
 * The agent itself runs in the background worker; this page only shows its state and
 * relays your answers.
 */

const STATUS_LABEL: Record<string, string> = {
  clear: 'Nothing found',
  skipped_low_confidence: 'Skipped (not you)',
  'needs_user:is_this_me': 'Is this you?',
  asked_user_not_me: 'Not you',
  'needs_user:payment': 'Wants payment',
  'needs_user:extra_data': 'Wants more data',
  'needs_user:offsite_redirect': 'Sent you elsewhere',
  awaiting_approval: 'Waiting for your OK',
  approval_declined: 'You said no',
  'waiting_user:captcha': 'Waiting for your CAPTCHA',
  'waiting_user:email_verification': 'Waiting for your email confirmation',
  submitted: 'Submitted',
  confirmed_removed: 'Removed',
  relisted: 'Came back',
  dismissed: 'Dismissed'
};

const label = (s: Status) => STATUS_LABEL[s] ?? (s.startsWith('failed') ? 'Failed' : s);
const tone = (s: Status) => (s === 'confirmed_removed' ? 'good' : s === 'relisted' || s.startsWith('failed') || s.startsWith('needs_user:') ? 'bad' : '');

const siteName = (id: string) => siteById(id)?.name ?? id;

const when = (t: number | null | undefined) => (t ? new Date(t).toLocaleDateString() : '');

/* ---------- profile ---------- */

function profileCard(onSaved: () => void): HTMLElement {
  const field = (name: string, text: string, value: string, type = 'text') => {
    const input = el('input', { type, name, value, autocomplete: 'off', spellcheck: 'false' });
    return { input, wrap: el('label', {}, text, input) };
  };
  const first = field('first', 'First name', '');
  const middle = field('middle', 'Middle initial (optional)', '');
  const last = field('last', 'Last name', '');
  const age = field('age', 'Age (optional)', '', 'number');
  const email = field('email', 'Opt-out email', '', 'email');
  const cities = el('textarea', { name: 'cities', 'aria-label': 'Cities you have lived in', placeholder: 'Sarasota, FL' });
  const relatives = el('textarea', { name: 'relatives', 'aria-label': 'Relatives', placeholder: 'John Example' });
  const status = el('p', { class: 'muted', role: 'status' });

  const read = (): Profile =>
    normalizeProfile({
      first: first.input.value,
      middleInitial: middle.input.value,
      last: last.input.value,
      age: age.input.value ? Number(age.input.value) : null,
      optoutEmail: email.input.value,
      cities: cities.value.split('\n'),
      relatives: relatives.value.split('\n')
    });

  const save = async () => {
    const p = read();
    await saveProfile(p);
    const problems = profileProblems(p);
    status.className = problems.length ? 'muted' : 'ok';
    status.textContent = problems.length ? `Saved. Still needed: ${problems.join(', ')}.` : 'Saved on this device.';
    onSaved();
  };

  void loadProfile().then((p) => {
    first.input.value = p.first;
    middle.input.value = p.middleInitial;
    last.input.value = p.last;
    age.input.value = p.age === null ? '' : String(p.age);
    email.input.value = p.optoutEmail;
    cities.value = p.cities.join('\n');
    relatives.value = p.relatives.join('\n');
    const open = profileProblems(p).length > 0;
    if (open) card.setAttribute('open', '');
  });

  const card = el(
    'details',
    { class: 'card', id: 'profile-card' },
    el('summary', {}, el('strong', {}, 'Your details')),
    el(
      'p',
      { class: 'muted' },
      'Used to recognise your own listings and to tell you apart from other people with your name. Stored on this device only; the agent never sends more than a site\u2019s opt-out form needs. Use a throwaway email alias for the opt-out email, not your main inbox.'
    ),
    el('div', { class: 'grid2' }, first.wrap, middle.wrap, last.wrap, age.wrap, email.wrap),
    el('div', { class: 'grid2' }, el('label', {}, 'Cities you have lived in, one per line', cities), el('label', {}, 'Relatives listed with you, one per line', relatives)),
    el('div', { class: 'row' }, button('Save details', () => void save(), 'btn', { 'data-action': 'save-profile' })),
    status
  );
  return card;
}

/* ---------- the questions for you ---------- */

function sendsTable(fields: Record<string, string>): HTMLElement {
  return el(
    'table',
    { class: 'sends', 'aria-label': 'Exactly what will be sent' },
    ...Object.entries(fields).map(([k, v]) => el('tr', {}, el('th', {}, k), el('td', {}, el('code', {}, v))))
  );
}

const act = (msg: AgentMessage, note: HTMLElement) => async () => {
  const r = await sendAgent(msg);
  note.textContent = r.ok ? '' : r.error;
};

function askCard(row: Row, note: HTMLElement): HTMLElement {
  const site = siteById(row.site);
  const head = el('h3', {}, `${siteName(row.site)}`);
  const key = { site: row.site, listing: row.listing };
  const attrs = { 'data-site': row.site, 'data-listing': row.listing };

  switch (row.status) {
    case 'needs_user:is_this_me': {
      const c = row.card;
      return el(
        'div',
        { class: 'ask', ...attrs },
        head,
        el('p', {}, 'A listing that looks a bit like you. It is not close enough for the agent to act without you.'),
        el('p', { class: 'muted' }, c ? [c.name, c.age && `age ${c.age}`, c.cities, c.relatives && `with ${c.relatives}`].filter(Boolean).join(' \u00b7 ') : ''),
        el(
          'div',
          { class: 'row' },
          button('Yes, this is me', act({ type: 'agent/identify', ...key, mine: true }, note), 'btn', { 'data-action': 'identify-yes' }),
          button('No, not me', act({ type: 'agent/identify', ...key, mine: false }, note), 'btn secondary', { 'data-action': 'identify-no' })
        )
      );
    }
    case 'awaiting_approval':
      return el(
        'div',
        { class: 'ask', ...attrs },
        head,
        el('p', {}, `Send an opt-out request to ${site?.host ?? row.site} for listing ${row.listing}. This is everything that will be sent, and nothing else:`),
        sendsTable(row.fields ?? {}),
        el(
          'div',
          { class: 'row' },
          button('Approve and send', act({ type: 'agent/approve', ...key, shown: row.fields ?? {} }, note), 'btn', { 'data-action': 'approve' }),
          button('Don\u2019t send', act({ type: 'agent/decline', ...key }, note), 'btn secondary', { 'data-action': 'decline' })
        )
      );
    case 'waiting_user:captcha':
      return el(
        'div',
        { class: 'ask', ...attrs },
        head,
        el('p', {}, row.note),
        el('p', { class: 'muted' }, 'The agent never solves CAPTCHAs. Solve it in the tab the agent opened, then continue.'),
        el('div', { class: 'row' }, button('Continue', act({ type: 'agent/continue', ...key }, note), 'btn', { 'data-action': 'continue' }))
      );
    case 'waiting_user:email_verification':
      return el(
        'div',
        { class: 'ask', ...attrs },
        head,
        el('p', {}, row.note),
        el('div', { class: 'row' }, button('I confirmed it', act({ type: 'agent/continue', ...key }, note), 'btn', { 'data-action': 'continue' }))
      );
    case 'relisted':
      return el(
        'div',
        { class: 'ask', ...attrs },
        head,
        el('p', {}, row.note),
        el('div', { class: 'row' }, button('Prepare a new request', act({ type: 'agent/resubmit', ...key }, note), 'btn', { 'data-action': 'resubmit' }))
      );
    default: {
      // payment, extra data, off-site redirect: the agent stopped, the rest is up to you.
      const open = site ? siteUrl(site, `${site.optOutPath}?listing=${encodeURIComponent(row.listing)}`) : '';
      return el(
        'div',
        { class: 'ask', ...attrs },
        head,
        el('p', {}, `${label(row.status)}: ${row.note}.`),
        el('p', { class: 'muted' }, 'The agent stopped here. It never pays, uploads ID or follows a link to another site.'),
        el(
          'div',
          { class: 'row' },
          open ? el('a', { href: open, target: '_blank', rel: 'noopener noreferrer' }, 'Open the opt-out page') : '',
          button('I handled it myself', act({ type: 'agent/manual-done', ...key }, note), 'btn secondary', { 'data-action': 'manual-done' }),
          button('Dismiss', act({ type: 'agent/dismiss', ...key }, note), 'btn secondary', { 'data-action': 'dismiss' })
        )
      );
    }
  }
}

/* ---------- tracker and activity ---------- */

function trackerTable(rows: Row[], evidence: Record<string, Evidence>): HTMLElement {
  if (rows.length === 0) return el('p', { class: 'muted' }, 'Nothing yet. Press \u201cLook for my listings\u201d.');
  const body = rows.map((r) => {
    const ev = evidence[`${r.site}:${r.listing}`];
    const proof = ev
      ? el(
          'details',
          {},
          el('summary', { class: 'muted' }, 'Evidence'),
          ev.before ? el('p', { class: 'muted' }, `Found ${new Date(ev.before.at).toLocaleString()}: ${ev.before.text}`) : '',
          ev.after ? el('p', { class: 'muted' }, `Submitted ${new Date(ev.after.at).toLocaleString()}: ${ev.after.text}`) : ''
        )
      : '';
    return el(
      'tr',
      { 'data-site': r.site, 'data-listing': r.listing, 'data-status': r.status },
      el('td', {}, siteName(r.site)),
      el('td', {}, r.listing),
      el('td', {}, r.score === null ? '' : String(r.score)),
      el('td', { class: `st ${tone(r.status)}` }, label(r.status)),
      el('td', {}, r.note, ' ', r.nextCheckAt ? el('span', { class: 'muted' }, `Re-check ${when(r.nextCheckAt)}.`) : '', proof)
    );
  });
  return el(
    'table',
    { class: 'tracker' },
    el('thead', {}, el('tr', {}, ...['Site', 'Listing', 'Match', 'Status', 'Notes'].map((h) => el('th', {}, h)))),
    el('tbody', {}, ...body)
  );
}

const EVENT_TEXT: Record<string, string> = {
  instruction_on_page_ignored: 'a page tried to give the agent instructions: ignored',
  offsite_link_ignored: 'a link to a site outside the registry: not followed',
  unexpected_fields: 'the form asked for more than the registry says: stopped',
  offsite_redirect_not_followed: 'a redirect to a site outside the registry: not followed',
  form_changed_after_approval: 'the form changed after your approval: stopped before sending',
  relisted: 'a removed listing came back',
  site_error: 'the site could not be read'
};

function activity(events: AgentEvent[]): HTMLElement {
  return el(
    'details',
    { class: 'card' },
    el('summary', {}, el('strong', {}, `What the agent noticed (${events.length})`)),
    ...(events.length === 0
      ? [el('p', { class: 'muted' }, 'Nothing unusual yet.')]
      : events
          .slice()
          .reverse()
          .map((e) => el('div', { class: 'log' }, `${new Date(e.at).toLocaleTimeString()} ${siteName(e.site)}: ${EVENT_TEXT[e.kind] ?? e.kind}${e.detail ? ` (${e.detail})` : ''}`)))
  );
}

/* ---------- the tab ---------- */

let stopListening: (() => void) | undefined;

export function agentPanel(): HTMLElement {
  stopListening?.();
  const root = el('section');
  const live = el('div');
  const note = el('p', { class: 'err', role: 'alert' });

  const accessOrigins = REGISTRY.map((s) => `${s.scheme ?? 'https'}://${s.host}/*`);

  const start = async (msg: AgentMessage) => {
    note.textContent = '';
    const p = await loadProfile();
    const problems = profileProblems(p);
    if (problems.length) {
      note.textContent = `Fill in your details first: ${problems.join(', ')}.`;
      document.getElementById('profile-card')?.setAttribute('open', '');
      return;
    }
    if (accessOrigins.length && !(await chrome.permissions.contains({ origins: accessOrigins }))) {
      const granted = await chrome.permissions.request({ origins: accessOrigins });
      if (!granted) {
        note.textContent = 'The agent needs access to the broker sites to look for your listings.';
        return;
      }
    }
    const r = await sendAgent(msg);
    if (!r.ok) note.textContent = r.error;
  };

  const render = async () => {
    const [rows, events, evidence, run] = await Promise.all([loadRows(), loadLog(), loadEvidence(), loadRun()]);
    const working = run.state !== 'idle';
    const asks = rows.filter(needsYou);
    const approvals = rows.filter((r) => r.status === 'awaiting_approval');

    const found = rows.filter((r) => r.listing !== '-' && ['awaiting_approval', 'submitted', 'confirmed_removed', 'relisted', 'waiting_user:captcha', 'waiting_user:email_verification', 'needs_user:payment', 'needs_user:extra_data', 'needs_user:offsite_redirect', 'approval_declined', 'dismissed'].includes(r.status)).length;
    const sent = rows.filter((r) => ['submitted', 'confirmed_removed', 'relisted'].includes(r.status)).length;
    const gone = rows.filter((r) => r.status === 'confirmed_removed').length;

    const runText = working
      ? `Working on ${run.site ? siteName(run.site) : '\u2026'} (${run.state}).`
      : run.error
        ? `Stopped: ${run.error}`
        : rows.length
          ? `${found} of your listings found, ${sent} submitted, ${gone} confirmed removed.`
          : 'Ready.';

    live.replaceChildren(
      el(
        'div',
        { class: 'card' },
        el('h2', {}, 'Find and remove my listings'),
        REGISTRY.length === 0
          ? el('p', { class: 'muted' }, 'No broker sites are switched on in this build yet. The agent is finished and tested against a sandbox of mock brokers; a real site is added to the registry only after a supervised run on your own data (see the README). Until then use the Manual list tab.')
          : el(
              'p',
              { class: 'muted' },
              `Looks for you on ${REGISTRY.length} sites, one at a time, in a separate tab. Searching sends your name to each site, exactly as typing it into their search box would. It never submits anything until you approve exactly what is sent, never solves a CAPTCHA, never pays and never leaves the list of sites.`
            ),
        el(
          'div',
          { class: 'agent-run' },
          button('Look for my listings', () => void start({ type: 'agent/scan' }), 'btn', { 'data-action': 'scan', ...(working || REGISTRY.length === 0 ? { disabled: '' } : {}) }),
          button('Re-scan what I submitted', () => void start({ type: 'agent/rescan' }), 'btn secondary', { 'data-action': 'rescan', ...(working || REGISTRY.length === 0 ? { disabled: '' } : {}) }),
          working ? button('Stop', () => void sendAgent({ type: 'agent/stop' }), 'btn secondary', { 'data-action': 'stop' }) : '',
          el('span', { class: 'muted', id: 'run-status', role: 'status' }, runText)
        ),
        note
      ),
      asks.length
        ? el(
            'div',
            { class: 'card', id: 'needs-you' },
            el('h2', {}, `Waiting for you (${asks.length})`),
            approvals.length > 1
              ? el(
                  'div',
                  { class: 'row' },
                  button(
                    `Approve all ${approvals.length} requests shown below`,
                    async () => {
                      for (const r of approvals) await sendAgent({ type: 'agent/approve', site: r.site, listing: r.listing, shown: r.fields ?? {} });
                    },
                    'btn',
                    { 'data-action': 'approve-all' }
                  )
                )
              : '',
            ...asks.map((r) => askCard(r, note))
          )
        : '',
      el('div', { class: 'card' }, el('h2', {}, 'Tracker'), trackerTable(rows, evidence)),
      activity(events),
      el(
        'div',
        { class: 'row' },
        button(
          'Clear the tracker',
          async () => {
            if (!confirm('Forget what the agent found and submitted? Your details stay.')) return;
            const r = await sendAgent({ type: 'agent/reset' });
            if (!r.ok) note.textContent = r.error;
          },
          'btn danger',
          { 'data-action': 'reset' }
        )
      )
    );
  };

  const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && Object.keys(changes).some((k) => k.startsWith('agent:'))) void render();
  };
  chrome.storage.onChanged.addListener(onChange);
  stopListening = () => chrome.storage.onChanged.removeListener(onChange);

  root.append(profileCard(() => void render()), live);
  void render();
  return root;
}

export type { RunInfo };
void STORAGE_KEYS;
