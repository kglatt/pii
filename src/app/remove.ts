import { profileProblems, normalizeProfile } from '../agent/profile';
import { sendAgent, type AgentMessage } from '../agent/protocol';
import { REGISTRY, siteById } from '../agent/registry';
import { siteUrl } from '../agent/guard';
import { loadEvidence, loadLog, loadProfile, loadRows, loadRun, saveProfile, STORAGE_KEYS } from '../agent/store';
import { needsYou, summarize } from '../agent/tracker';
import type { AgentEvent, Evidence, Profile, Row, RunInfo, Status } from '../agent/types';
import { progress } from '../core/optouts';
import { loadOptOuts } from '../core/storage';
import { BROKERS } from '../data/brokers';
import { button, el } from './dom';
import { manualCard } from './manual';

/**
 * "Remove my data": one page that goes top to bottom. What is waiting for you, your details,
 * the automatic search (when it is switched on), the sites you handle yourself, and a
 * tracker of everything that was found and sent. The search itself runs in the background
 * worker; this page only shows its state and relays your answers.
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

function stepHead(n: number, text: string): HTMLElement {
  return el('span', { class: 'step' }, el('span', { class: 'n' }, String(n)), el('strong', {}, text));
}

const when = (t: number | null | undefined) => (t ? new Date(t).toLocaleDateString() : '');

/* ---------- profile ---------- */

function profileCard(onSaved: () => void, required: boolean): HTMLElement {
  const field = (name: string, text: string, value: string, type = 'text') => {
    const input = el('input', { type, name, value, autocomplete: 'off', spellcheck: 'false' });
    return { input, wrap: el('label', {}, text, input) };
  };
  const first = field('first', 'First name', '');
  const middle = field('middle', 'Middle initial (optional)', '');
  const last = field('last', 'Last name', '');
  const age = field('age', 'Age (optional)', '', 'number');
  const email = field('email', 'Email for removal requests', '', 'email');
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
    // Only push the form open when it is needed to go on; while it is optional it stays out of the way.
    if (required && profileProblems(p).length > 0) card.setAttribute('open', '');
  });

  const card = el(
    'details',
    { class: 'card', id: 'profile-card' },
    el('summary', {}, stepHead(1, required ? 'Your details' : 'Your details (optional for now)')),
    el(
      'p',
      { class: 'muted' },
      required
        ? 'OnePII uses these to recognise your own listings and to tell you apart from other people with your name. They stay on this device, and a site only ever gets what its removal form needs.'
        : 'For now these only fill in your name on the request email below. They stay on this device.',
      ' For the email, use an alias (a forwarding address that hides your real inbox) rather than your main one.'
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
        el('p', {}, 'This listing looks a bit like you, but not enough for OnePII to act on its own.'),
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
        el('p', {}, `OnePII will send a removal request to ${site?.host ?? row.site} for listing ${row.listing}. This is everything it will send, and nothing else:`),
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
        el('p', { class: 'muted' }, 'OnePII never solves a CAPTCHA for you. Solve it in the tab OnePII opened, then press Continue.'),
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
        el('p', { class: 'muted' }, 'OnePII stopped here on purpose. It never pays, uploads an ID or follows a link to another site.'),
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
  if (rows.length === 0) return el('p', { class: 'muted' }, 'Nothing yet. Press \u201cFind my listings\u201d above.');
  const body = rows.map((r) => {
    const ev = evidence[`${r.site}:${r.listing}`];
    const proof = ev
      ? el(
          'details',
          {},
          el('summary', { class: 'muted' }, 'What was seen'),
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
    el('thead', {}, el('tr', {}, ...['Site', 'Listing', 'Looks like you', 'Status', 'Notes'].map((h) => el('th', {}, h)))),
    el('tbody', {}, ...body)
  );
}

const EVENT_TEXT: Record<string, string> = {
  instruction_on_page_ignored: 'a page tried to give instructions to OnePII: ignored',
  offsite_link_ignored: 'a link to a site that is not on the supported list: not followed',
  unexpected_fields: 'the form asked for more than expected: stopped',
  offsite_redirect_not_followed: 'a redirect to a site that is not on the supported list: not followed',
  form_changed_after_approval: 'the form changed after your approval: stopped before sending',
  relisted: 'a removed listing came back',
  site_error: 'the site could not be read'
};

function activity(events: AgentEvent[]): HTMLElement {
  return el(
    'details',
    { class: 'card' },
    el('summary', {}, el('strong', {}, `Things OnePII noticed (${events.length})`)),
    ...(events.length === 0
      ? [el('p', { class: 'muted' }, 'Nothing unusual yet.')]
      : events
          .slice()
          .reverse()
          .map((e) => el('div', { class: 'log' }, `${new Date(e.at).toLocaleTimeString()} ${siteName(e.site)}: ${EVENT_TEXT[e.kind] ?? e.kind}${e.detail ? ` (${e.detail})` : ''}`)))
  );
}

/* ---------- the page ---------- */

let stopListening: (() => void) | undefined;

const stat = (n: number | string, text: string) => el('div', { class: 'stat' }, el('b', {}, String(n)), el('span', {}, text));

export function removePanel(): HTMLElement {
  stopListening?.();
  const root = el('section');
  const top = el('div');
  const run = el('div');
  const track = el('div');
  const note = el('p', { class: 'err', role: 'alert' });

  const automatic = REGISTRY.length > 0;
  const accessOrigins = REGISTRY.map((s) => `${s.scheme ?? 'https'}://${s.host}/*`);

  const start = async (msg: AgentMessage) => {
    note.textContent = '';
    const p = await loadProfile();
    const problems = profileProblems(p);
    if (problems.length) {
      note.textContent = `Fill in your details first: ${problems.join(', ')}.`;
      const card = document.getElementById('profile-card');
      card?.setAttribute('open', '');
      card?.scrollIntoView({ block: 'center' });
      return;
    }
    if (accessOrigins.length && !(await chrome.permissions.contains({ origins: accessOrigins }))) {
      const granted = await chrome.permissions.request({ origins: accessOrigins });
      if (!granted) {
        note.textContent = 'OnePII needs your permission to open these sites in order to look for your listings.';
        return;
      }
    }
    const r = await sendAgent(msg);
    if (!r.ok) note.textContent = r.error;
  };

  const render = async () => {
    const [rows, events, evidence, runInfo, optouts] = await Promise.all([loadRows(), loadLog(), loadEvidence(), loadRun(), loadOptOuts()]);
    const working = runInfo.state !== 'idle';
    const asks = rows.filter(needsYou);
    const approvals = rows.filter((r) => r.status === 'awaiting_approval');
    const sum = summarize(rows);
    const manual = progress(optouts, BROKERS.map((b) => b.id));

    const runText = working
      ? `Working on ${runInfo.site ? siteName(runInfo.site) : '\u2026'}\u2026`
      : runInfo.error
        ? `Stopped: ${runInfo.error}`
        : rows.length
          ? `${sum.found} of your listings found, ${sum.sent} requests sent, ${sum.gone} confirmed removed.`
          : 'Ready when you are.';

    top.replaceChildren(
      el(
        'div',
        { class: 'card hero' },
        el('h2', {}, 'Remove me from people-search sites'),
        el('p', { class: 'muted' }, 'These sites sell your name, address and relatives. Asking each one to remove you takes a few minutes per site, and listings tend to come back, so OnePII keeps your place and tells you when to look again.'),
        el(
          'div',
          { class: 'statline' },
          ...(automatic ? [stat(sum.found, 'listings found'), stat(sum.sent, 'requests sent'), stat(sum.gone, 'confirmed removed')] : []),
          stat(`${manual.done} of ${manual.total}`, 'sites started'),
          stat(asks.length, 'waiting for you')
        )
      ),
      asks.length
        ? el(
            'div',
            { class: 'card alert', id: 'needs-you' },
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
        : ''
    );

    run.replaceChildren(
      automatic
        ? el(
            'div',
            { class: 'card' },
            el('div', { class: 'step' }, el('span', { class: 'n' }, '2'), el('h2', {}, 'Find my listings')),
            el(
              'p',
              { class: 'muted' },
              `OnePII looks for you on ${REGISTRY.length} sites, one at a time, in a separate tab. Searching sends your name to each site, just as typing it into their search box would. Nothing is sent to remove you until you approve exactly what goes out. OnePII never solves a CAPTCHA, never pays, and never leaves these sites.`
            ),
            el(
              'div',
              { class: 'agent-run' },
              button('Find my listings', () => void start({ type: 'agent/scan' }), 'btn', { 'data-action': 'scan', ...(working ? { disabled: '' } : {}) }),
              button('Check what I sent', () => void start({ type: 'agent/rescan' }), 'btn secondary', { 'data-action': 'rescan', ...(working ? { disabled: '' } : {}) }),
              working ? button('Stop', () => void sendAgent({ type: 'agent/stop' }), 'btn secondary', { 'data-action': 'stop' }) : '',
              el('span', { class: 'muted', id: 'run-status', role: 'status' }, runText)
            ),
            note
          )
        : el(
            'div',
            { class: 'card' },
            el('h2', {}, 'Automatic search: not switched on yet'),
            el(
              'p',
              { class: 'muted' },
              'OnePII can already find your listings and fill in removal forms by itself, with your approval on every request, but only on practice sites. A real site is added after a supervised test on real data, so for now you do the clicking with the list below. OnePII keeps your place and reminds you.'
            )
          )
    );

    track.replaceChildren(
      rows.length ? el('div', { class: 'card' }, el('h2', {}, 'Everything OnePII found and sent'), trackerTable(rows, evidence)) : '',
      rows.length || events.length ? activity(events) : '',
      rows.length
        ? el(
            'div',
            { class: 'row' },
            button(
              'Clear this list',
              async () => {
                if (!confirm('Forget what OnePII found and sent? Your details stay.')) return;
                const r = await sendAgent({ type: 'agent/reset' });
                if (!r.ok) note.textContent = r.error;
              },
              'btn danger',
              { 'data-action': 'reset' }
            )
          )
        : ''
    );
  };

  const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && Object.keys(changes).some((k) => k.startsWith('agent:') || k === 'optouts')) void render();
  };
  chrome.storage.onChanged.addListener(onChange);
  stopListening = () => chrome.storage.onChanged.removeListener(onChange);

  root.append(top, profileCard(() => void render(), automatic), run, manualCard(), track);
  void render();
  return root;
}

export type { RunInfo };
void STORAGE_KEYS;
