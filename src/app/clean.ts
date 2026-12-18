import { button, el } from './dom';
import { scrubFile, SUPPORTED_ACCEPT, UnsupportedFileError } from '../core/files';
import { createRedactor, describeCounts, restore } from '../core/redact';
import { clearRestoreMap, loadRestoreMap, saveRestoreMap } from '../core/storage';
import type { Settings } from '../core/types';

/**
 * "Clean": hide personal details in some text, or in a file, before you share it.
 * One page, one choice at the top (text or file), so there is nothing to hunt for.
 */

const detectOptions = (s: Settings) => ({ categories: s.categories, customTerms: s.customTerms });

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


export function cleanPanel(getSettings: () => Settings): HTMLElement {
  const root = el('section');
  const intro = el(
    'div',
    { class: 'card' },
    el('h2', {}, 'Clean before you share'),
    el('p', { class: 'muted' }, 'Swap emails, phone numbers, card and ID numbers, addresses and the words you list in Settings for placeholders like [EMAIL_1]. It all happens on this page. Nothing is uploaded.')
  );
  const body = el('div');
  const modes: [string, string, () => HTMLElement][] = [
    ['text', 'Some text', () => textPanel(getSettings)],
    ['file', 'A file', () => filesPanel(getSettings)]
  ];
  const seg = el('div', { class: 'seg', role: 'tablist', 'aria-label': 'What to clean' });
  const pick = (id: string) => {
    seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === id)));
    body.replaceChildren((modes.find((m) => m[0] === id) ?? (modes[0] as (typeof modes)[number]))[2]());
  };
  for (const [id, label] of modes) {
    const b = el('button', { type: 'button', role: 'tab', 'data-mode': id }, label);
    b.addEventListener('click', () => pick(id));
    seg.append(b);
  }
  intro.append(seg);
  root.append(intro, body);
  pick('text');
  return root;
}
