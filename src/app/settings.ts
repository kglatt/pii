import { button, el } from './dom';
import { clearAllLocalData, clearRestoreMap } from '../core/storage';
import { saveUi } from '../core/ui';
import { CATEGORIES, CATEGORY_LABELS, type PasteMode, type Settings } from '../core/types';

/** Settings: what gets hidden, your own words, how pasting behaves, and your data. */

export function settingsPanel(getSettings: () => Settings, update: (s: Settings) => Promise<void>): HTMLElement {
  const s = getSettings();

  const checks = el('div', { class: 'checks' });
  for (const c of CATEGORIES) {
    if (c === 'custom') continue;
    const box = el('input', { type: 'checkbox' });
    box.checked = s.categories[c];
    box.addEventListener('change', () => void update({ ...getSettings(), categories: { ...getSettings().categories, [c]: box.checked } }));
    checks.append(el('label', { class: 'check' }, box, CATEGORY_LABELS[c]));
  }

  const terms = el('textarea', { 'aria-label': 'My own words, one per line', placeholder: 'One per line: your name, street, employer, a client name…' });
  terms.value = s.customTerms.join('\n');
  let timer: ReturnType<typeof setTimeout> | undefined;
  terms.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => void update({ ...getSettings(), customTerms: terms.value.split('\n') }), 400);
  });

  const modes: [PasteMode, string, string][] = [
    ['auto', 'Hide automatically', 'Pasted text is cleaned right away and a notice tells you what changed.'],
    ['ask', 'Ask me each time', 'You choose between the cleaned text and the original.'],
    ['off', 'Off', 'Pasting is left alone. The right-click action and the Clean page still work.']
  ];
  const radios = el('div');
  for (const [value, label, hint] of modes) {
    const r = el('input', { type: 'radio', name: 'mode', value });
    r.checked = s.pasteMode === value;
    r.addEventListener('change', () => void update({ ...getSettings(), pasteMode: value }));
    radios.append(el('label', { class: 'check' }, r, el('span', {}, el('strong', {}, label), ' ', el('span', { class: 'muted' }, hint))));
  }

  const note = el('p', { class: 'muted', role: 'status' });

  return el(
    'section',
    {},
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'When I paste into an AI chat'),
      el('p', { class: 'muted' }, 'Works on ChatGPT, Claude, Gemini, Perplexity, Copilot, DeepSeek and Grok. Hold Ctrl/Cmd+Shift+V to paste the original once. Press Alt+Shift+R in a text box to clean everything already typed there.'),
      radios
    ),
    el('div', { class: 'card' }, el('h2', {}, 'What to look for'), checks),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'My own words'),
      el('p', { class: 'muted' }, 'Patterns can find an email but not a name. List the names, places and other words you always want hidden. They are saved on this device only.'),
      terms
    ),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Your data'),
      el('p', { class: 'muted' }, 'Your settings, details and progress are stored in this browser only. The placeholder memory used for restoring is cleared when the browser closes.'),
      el(
        'div',
        { class: 'row' },
        button('Forget placeholders now', async () => { await clearRestoreMap(); note.textContent = 'Placeholder memory cleared.'; }, 'btn secondary'),
        button('Show the welcome again', async () => { await saveUi({ welcomed: false }); location.hash = '#home'; location.reload(); }, 'btn secondary'),
        button('Delete everything OnePII stored', async () => {
          if (!confirm('Delete your settings, details, word list and progress from this browser? This cannot be undone.')) return;
          await clearAllLocalData();
          location.hash = '#home';
          location.reload();
        }, 'btn danger')
      ),
      note
    )
  );
}
