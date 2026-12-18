import { scrubFile, SUPPORTED_ACCEPT, UnsupportedFileError } from '../core/files';
import { daysUntil, progress, setStatus, STATUS_LABELS, statusOf, type OptOutStatus } from '../core/optouts';
import { createRedactor, describeCounts, restore } from '../core/redact';
import {
  clearAllLocalData,
  clearRestoreMap,
  loadOptOuts,
  loadRestoreMap,
  loadSettings,
  saveOptOuts,
  saveRestoreMap,
  saveSettings
} from '../core/storage';
import { CATEGORIES, CATEGORY_LABELS, type PasteMode, type Settings } from '../core/types';
import { BROKER_SOURCE, BROKERS, REQUEST_TEMPLATE } from '../data/brokers';

/* ---------- tiny DOM helper (text only, never innerHTML) ---------- */

type Kid = Node | string;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...kids: Kid[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...kids);
  return node;
}

const button = (label: string, onClick: () => void, cls = 'btn') => {
  const b = el('button', { type: 'button', class: cls }, label);
  b.addEventListener('click', onClick);
  return b;
};

const detectOptions = (s: Settings) => ({ categories: s.categories, customTerms: s.customTerms });

/* ---------- Text tab ---------- */

function textPanel(getSettings: () => Settings): HTMLElement {
  const input = el('textarea', { placeholder: 'Paste text here. It is cleaned on this page and goes nowhere else.', 'aria-label': 'Text to clean' });
  const output = el('textarea', { readonly: '', 'aria-label': 'Cleaned text' });
  const status = el('p', { class: 'muted', role: 'status' });

  const run = async () => {
    const r = createRedactor(detectOptions(getSettings()), await loadRestoreMap());
    const out = r.redact(input.value);
    output.value = out.text;
    if (out.spans.length === 0) {
      status.className = 'muted';
      status.textContent = input.value.trim()
        ? "Nothing found. Names and free-form details can't be spotted automatically: add them under Settings → My own words."
        : '';
    } else {
      status.className = 'ok';
      status.textContent = `Hid ${describeCounts(r.counts)}.`;
      await saveRestoreMap(r.map);
    }
  };

  const copy = (src: HTMLTextAreaElement, note: HTMLElement) =>
    button(
      'Copy',
      async () => {
        await navigator.clipboard.writeText(src.value);
        note.textContent = 'Copied.';
      },
      'btn secondary'
    );

  const copied = el('span', { class: 'muted' });

  const reply = el('textarea', { placeholder: "Paste the AI's answer here to put your real details back.", 'aria-label': 'AI reply with placeholders' });
  const restored = el('textarea', { readonly: '', 'aria-label': 'Restored text' });
  const restoreNote = el('p', { class: 'muted', role: 'status' });
  const copiedR = el('span', { class: 'muted' });

  const doRestore = async () => {
    const map = await loadRestoreMap();
    restored.value = restore(reply.value, map);
    const used = (reply.value.match(/\[[A-Z]+_\d+\]/g) ?? []).filter((p) => map[p] !== undefined).length;
    restoreNote.textContent = Object.keys(map).length
      ? `Put back ${used} item${used === 1 ? '' : 's'}.`
      : 'Nothing to restore: placeholders are only remembered until you close the browser.';
  };

  return el(
    'section',
    {},
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Clean some text'),
      el('p', { class: 'muted' }, 'Emails, phone numbers, card and ID numbers, addresses, birth dates, keys and the words you list in Settings are swapped for placeholders like [EMAIL_1].'),
      input,
      el('div', { class: 'row' }, button('Hide personal data', () => void run()), button('Clear', () => { input.value = ''; output.value = ''; status.textContent = ''; copied.textContent = ''; }, 'btn secondary')),
      status,
      output,
      el('div', { class: 'row' }, copy(output, copied), copied)
    ),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Put your details back'),
      el('p', { class: 'muted' }, 'After an AI answers using placeholders, paste its reply here to swap the real values back in. Placeholders are remembered in this browser session only.'),
      reply,
      el('div', { class: 'row' }, button('Restore originals', () => void doRestore())),
      restoreNote,
      restored,
      el('div', { class: 'row' }, copy(restored, copiedR), copiedR)
    )
  );
}

/* ---------- Files tab ---------- */

function filesPanel(getSettings: () => Settings): HTMLElement {
  const list = el('div');
  const drop = el('div', { class: 'drop' }, 'Drop files here, or ');
  const picker = el('input', { type: 'file', multiple: '', accept: SUPPORTED_ACCEPT, 'aria-label': 'Choose files' });
  drop.append(picker);

  const handle = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      const row = el('div', { class: 'file' }, el('strong', {}, file.name), ' ', el('span', { class: 'muted' }, 'working…'));
      list.prepend(row);
      try {
        const res = await scrubFile(file, detectOptions(getSettings()));
        const url = URL.createObjectURL(new Blob([res.data as BlobPart], { type: res.mime }));
        const a = el('a', { href: url, download: res.name, class: 'btn' }, `Download ${res.name}`);
        a.style.display = 'inline-block';
        a.style.textDecoration = 'none';
        row.replaceChildren(
          el('strong', {}, file.name),
          el('p', { class: res.total ? 'ok' : 'muted' }, res.total ? `Hid ${res.summary}.` : 'No personal data found in the text.'),
          ...res.notes.map((n) => el('p', { class: 'muted' }, n)),
          a
        );
      } catch (e) {
        const msg = e instanceof UnsupportedFileError ? e.message : 'Something went wrong reading this file.';
        row.replaceChildren(el('strong', {}, file.name), el('p', { class: 'err' }, msg));
      }
    }
  };

  picker.addEventListener('change', () => {
    if (picker.files) void handle(picker.files);
    picker.value = '';
  });
  for (const ev of ['dragenter', 'dragover']) {
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  }
  for (const ev of ['dragleave', 'drop']) {
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  }
  drop.addEventListener('drop', (e) => {
    const files = (e as DragEvent).dataTransfer?.files;
    if (files) void handle(files);
  });

  return el(
    'section',
    {},
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Scrub a file before you share it'),
      el('p', { class: 'muted' }, 'Works on text, CSV, JSON, Markdown, Word (.docx), Excel (.xlsx) and PowerPoint (.pptx). You get a new copy named like report.redacted.docx; the original is not changed. PDFs and images are not supported because hidden text can survive inside them.'),
      drop
    ),
    el('div', { class: 'card' }, el('h2', {}, 'Results'), list)
  );
}

/* ---------- Opt-outs tab ---------- */

function optOutsPanel(): HTMLElement {
  const root = el('section');
  const ids = BROKERS.map((b) => b.id);

  const render = async () => {
    const state = await loadOptOuts();
    const p = progress(state, ids);
    const rows = BROKERS.map((b) => {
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
        when = el('div', { class: d <= 0 ? 'due' : 'muted' }, d <= 0 ? 'Time to re-check this site' : `Re-check in ${d} day${d === 1 ? '' : 's'}`);
      }

      const link = el('a', { href: b.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open opt-out page');
      return el(
        'div',
        { class: 'broker' },
        el('div', {}, el('span', { class: 'name' }, b.name), b.priority ? el('span', { class: 'badge' }, 'high priority') : '', el('div', { class: 'muted' }, b.notes), link),
        el('div', {}, select, when ?? '')
      );
    });

    root.replaceChildren(
      el(
        'div',
        { class: 'card' },
        el('h2', {}, 'Remove yourself from people-search and data-broker sites'),
        el('p', { class: 'muted' }, 'This is a checklist: it opens each site\u2019s own opt-out page and keeps track of where you are. It does not fill in or submit anything for you. Listings often come back, so each finished site gets a re-check date and the toolbar icon shows how many are due.'),
        el('div', { class: 'bar' }, el('span', { style: `width:${p.total ? Math.round((p.done / p.total) * 100) : 0}%` })),
        el('p', { class: 'muted' }, `${p.done} of ${p.total} started`),
        ...rows,
        el('p', { class: 'muted' }, 'Links come from ', el('a', { href: BROKER_SOURCE.url, target: '_blank', rel: 'noopener noreferrer' }, BROKER_SOURCE.name), ` (copy from ${BROKER_SOURCE.retrieved}). Sites change their pages, so if a link fails, check that list for the current one. Be careful with any site that asks for a copy of your ID.`)
      ),
      el(
        'details',
        { class: 'card' },
        el('summary', {}, 'Email template for sites that take requests by email'),
        el('pre', {}, REQUEST_TEMPLATE)
      )
    );
  };

  void render();
  return root;
}

/* ---------- Settings tab ---------- */

function settingsPanel(getSettings: () => Settings, update: (s: Settings) => Promise<void>): HTMLElement {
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
    ['off', 'Off', 'Pasting is left alone. The right-click action and this page still work.']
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
      el('h2', {}, 'Pasting into AI chats'),
      el('p', { class: 'muted' }, 'Works on ChatGPT, Claude, Gemini, Perplexity, Copilot, DeepSeek and Grok. Hold Ctrl/Cmd+Shift+V to paste the original. Press Alt+Shift+R in a text box to clean everything already typed there.'),
      radios
    ),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Data on this device'),
      el('p', { class: 'muted' }, 'Settings and your opt-out progress are stored in this browser only. The placeholder memory used for restoring is cleared when the browser closes.'),
      el(
        'div',
        { class: 'row' },
        button('Forget placeholders now', async () => { await clearRestoreMap(); note.textContent = 'Placeholder memory cleared.'; }, 'btn secondary'),
        button('Delete all extension data', async () => {
          if (!confirm('Delete your settings, word list and opt-out progress from this browser?')) return;
          await clearAllLocalData();
          location.reload();
        }, 'btn danger')
      ),
      note
    )
  );
}

/* ---------- shell ---------- */

async function main() {
  let settings = await loadSettings();
  const getSettings = () => settings;
  const update = async (next: Settings) => {
    await saveSettings(next);
    settings = await loadSettings();
  };

  const tabs: [string, string, () => HTMLElement][] = [
    ['text', 'Text', () => textPanel(getSettings)],
    ['files', 'Files', () => filesPanel(getSettings)],
    ['optouts', 'Opt-outs', () => optOutsPanel()],
    ['settings', 'Settings', () => settingsPanel(getSettings, update)]
  ];

  const nav = document.getElementById('tabs') as HTMLElement;
  const main = document.getElementById('main') as HTMLElement;

  const show = (id: string) => {
    const tab = tabs.find((t) => t[0] === id) ?? (tabs[0] as (typeof tabs)[number]);
    nav.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab[0])));
    main.replaceChildren(tab[2]());
    history.replaceState(null, '', `#${tab[0]}`);
  };

  for (const [id, label] of tabs) {
    const b = el('button', { type: 'button', role: 'tab', 'data-tab': id }, label);
    b.addEventListener('click', () => show(id));
    nav.append(b);
  }
  show(location.hash.slice(1));
}

void main();
