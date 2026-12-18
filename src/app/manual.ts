import { button, el } from './dom';
import { loadProfile } from '../agent/store';
import { daysUntil, progress, setStatus, STATUS_LABELS, statusOf, type OptOutStatus } from '../core/optouts';
import { loadOptOuts, saveOptOuts } from '../core/storage';
import { BROKER_SOURCE, BROKERS, REQUEST_TEMPLATE, type Broker } from '../data/brokers';

/**
 * The sites you handle yourself: OnePII opens each site's own opt-out page, keeps your place,
 * and reminds you to look again. It never fills in or sends anything on these sites.
 */

const ids = BROKERS.map((b) => b.id);
const byPriority = (a: Broker, b: Broker) => Number(b.priority) - Number(a.priority);

export function manualCard(): HTMLElement {
  const root = el('div', { class: 'card', id: 'manual-list' });

  const render = async () => {
    const state = await loadOptOuts();
    const p = progress(state, ids);
    const ordered = [...BROKERS].sort(byPriority);
    const next = ordered.find((b) => statusOf(state, b.id) === 'todo');

    const row = (b: Broker) => {
      const entry = state[b.id];
      const select = el('select', { 'aria-label': `Status for ${b.name}` });
      (Object.keys(STATUS_LABELS) as OptOutStatus[]).forEach((s) => {
        const o = el('option', { value: s }, STATUS_LABELS[s]);
        if (s === statusOf(state, b.id)) o.selected = true;
        select.append(o);
      });
      select.addEventListener('change', async () => {
        await saveOptOuts(setStatus(await loadOptOuts(), b.id, select.value as OptOutStatus));
        await render();
      });

      let when: HTMLElement | null = null;
      if (entry?.nextCheck) {
        const d = daysUntil(entry.nextCheck);
        when = el('div', { class: d <= 0 ? 'due' : 'muted' }, d <= 0 ? 'Time to look again' : `Look again in ${d} day${d === 1 ? '' : 's'}`);
      }

      return el(
        'div',
        { class: 'broker' },
        el(
          'div',
          {},
          el('span', { class: 'name' }, b.name),
          el('div', { class: 'muted' }, b.notes),
          el('a', { href: b.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open opt-out page')
        ),
        el('div', {}, select, when ?? '')
      );
    };

    const profile = await loadProfile();
    const fullName = [profile.first, profile.last].filter(Boolean).join(' ');
    const template = fullName ? REQUEST_TEMPLATE.replace('[your full name]', fullName) : REQUEST_TEMPLATE;
    const copied = el('span', { class: 'muted', role: 'status' });

    root.replaceChildren(
      el('h2', {}, 'Sites you handle yourself'),
      el(
        'p',
        { class: 'muted' },
        'Each site below has its own opt-out page. Open it, send the request, then set the status here so you can see where you are. OnePII does not fill in or send anything on these sites. Listings often come back, so each finished site gets a date to look again.'
      ),
      el('div', { class: 'bar' }, el('span', { style: `width:${p.total ? Math.round((p.done / p.total) * 100) : 0}%` })),
      el('p', { class: 'muted' }, `${p.done} of ${p.total} started`),
      next
        ? el(
            'div',
            { class: 'next' },
            el('span', {}, el('strong', {}, 'Next: '), next.name),
            el('a', { class: 'btn', href: next.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open it')
          )
        : el('p', { class: 'ok' }, 'You have started every site on the list. Come back when OnePII says it is time to look again.'),
      el('h3', { class: 'subhead' }, 'Most common sites'),
      ...ordered.filter((b) => b.priority).map(row),
      el(
        'details',
        { class: 'more' },
        el('summary', {}, `More sites (${ordered.filter((b) => !b.priority).length})`),
        ...ordered.filter((b) => !b.priority).map(row)
      ),
      el(
        'details',
        {},
        el('summary', {}, 'Email template, for sites that take requests by email'),
        el('pre', {}, template),
        el(
          'div',
          { class: 'row' },
          button('Copy the email', async () => { await navigator.clipboard.writeText(template); copied.textContent = 'Copied.'; }, 'btn secondary'),
          copied
        )
      ),
      el(
        'p',
        { class: 'muted' },
        'Links come from ',
        el('a', { href: BROKER_SOURCE.url, target: '_blank', rel: 'noopener noreferrer' }, BROKER_SOURCE.name),
        ` (copy from ${BROKER_SOURCE.retrieved}). Sites change their pages, so if a link fails, check that list for the current one. Be careful with any site that asks for a copy of your ID.`
      )
    );
  };

  void render();
  return root;
}
