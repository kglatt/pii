import { button, el } from './dom';
import type { Where } from './open';
import { loadOverview, setProtection } from './summary';
import { loadUi, saveUi } from '../core/ui';

/**
 * Home: where you land. A welcome the first time, then three plain cards (paste protection,
 * removing yourself from data-broker sites, cleaning text or files) and a banner when
 * something is waiting for you.
 */

const tile = (title: string, text: string, onClick: () => void, attrs: Record<string, string> = {}) => {
  const b = el('button', { type: 'button', class: 'tile', ...attrs }, el('strong', {}, title), el('span', { class: 'muted' }, text));
  b.addEventListener('click', onClick);
  return b;
};

export function homePanel(go: (where: Where) => void): HTMLElement {
  const root = el('section');

  const render = async () => {
    const [ui, o] = await Promise.all([loadUi(), loadOverview()]);
    const on = o.pasteMode !== 'off';
    const started = o.manual.started + o.agent.sent;

    const welcome = ui.welcomed
      ? ''
      : el(
          'div',
          { class: 'card hero', id: 'welcome' },
          el('h2', {}, 'Welcome to OnePII'),
          el('p', {}, 'OnePII keeps your personal details out of places they do not belong. It runs entirely in your browser: nothing is uploaded, and there is no account.'),
          el('p', { class: 'muted' }, 'You can do all of it, or just one part. Where would you like to start?'),
          el(
            'div',
            { class: 'tiles' },
            tile(
              'Keep my AI chats private',
              'Already on. Emails, phone and card numbers are hidden when you paste into ChatGPT, Claude and others.',
              async () => { await saveUi({ welcomed: true }); await render(); }
            ),
            tile(
              'Remove me from people-search sites',
              'Get your name, address and relatives off the sites that sell them.',
              async () => { await saveUi({ welcomed: true }); go('remove'); },
              { 'data-action': 'start-remove' }
            ),
            tile(
              'Clean a file or some text',
              'Hide personal details before you share a document.',
              async () => { await saveUi({ welcomed: true }); go('clean'); }
            )
          ),
          el('div', { class: 'row' }, button('Got it, take me to Home', async () => { await saveUi({ welcomed: true }); await render(); }, 'btn secondary', { 'data-action': 'dismiss-welcome' }))
        );

    const banner = o.needsYou
      ? el(
          'div',
          { class: 'card alert', id: 'home-needs-you' },
          el('h2', {}, o.needsYou === 1 ? 'One thing is waiting for you' : `${o.needsYou} things are waiting for you`),
          el('p', { class: 'muted' }, 'A listing to check, a request to approve, or a site that is due for another look.'),
          el('div', { class: 'row' }, button('Take a look', () => go('remove'), 'btn', { 'data-action': 'review' }))
        )
      : '';

    const sw = el('input', { type: 'checkbox', role: 'switch', id: 'protect-switch', 'aria-label': 'Hide personal details when I paste into AI chats' });
    sw.checked = on;
    sw.addEventListener('change', async () => { await setProtection(sw.checked); await render(); });

    const protect = el(
      'div',
      { class: 'card' },
      el('h2', {}, 'AI chat protection'),
      el('label', { class: 'switch' }, sw, el('span', {}, on ? 'On' : 'Off')),
      el(
        'p',
        { class: 'muted' },
        on
          ? o.pasteMode === 'ask'
            ? 'When you paste into ChatGPT, Claude, Gemini and similar sites, OnePII asks whether to hide the personal details it finds.'
            : 'When you paste into ChatGPT, Claude, Gemini and similar sites, emails, phone numbers, card and ID numbers and the words you listed are swapped for placeholders. The chat never sees the originals.'
          : 'Pasting is left alone. Turn this on to hide personal details before they reach an AI chat.'
      ),
      el('div', { class: 'row' }, button('Change how it works', () => go('settings'), 'btn secondary'))
    );

    const remove = el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Remove me from people-search sites'),
      started === 0
        ? el('p', { class: 'muted' }, 'Not started. Setting up takes about ten minutes, then a few minutes now and then to look again.')
        : el(
            'div',
            {},
            el('div', { class: 'bar' }, el('span', { style: `width:${o.manual.total ? Math.round((o.manual.started / o.manual.total) * 100) : 0}%` })),
            el('p', { class: 'muted' }, `${o.manual.started} of ${o.manual.total} sites started${o.agent.gone ? `, ${o.agent.gone} listing${o.agent.gone === 1 ? '' : 's'} confirmed removed` : ''}.`)
          ),
      el('div', { class: 'row' }, button(started === 0 ? 'Get started' : 'Continue', () => go('remove'), 'btn', { 'data-action': 'go-remove' }))
    );

    const clean = el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Clean text or a file'),
      el('p', { class: 'muted' }, 'Hide personal details in a document or some text before you send it to someone. Works on Word, Excel, PowerPoint, CSV and plain text.'),
      el('div', { class: 'row' }, button('Clean something', () => go('clean'), 'btn secondary', { 'data-action': 'go-clean' }))
    );

    root.replaceChildren(welcome, banner, protect, remove, clean);
  };

  void render();
  return root;
}
