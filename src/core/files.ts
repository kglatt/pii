import { strFromU8, strToU8, unzipSync, zipSync, type Unzipped } from 'fflate';
import { createRedactor, describeCounts, type Counts, type Redactor, type Span } from './redact';
import type { DetectOptions } from './types';

/**
 * Local file scrubbing. Files never leave the browser: they are read, rewritten
 * in memory and offered back as a download.
 *
 * Supported: text-like files, Word (.docx), Excel (.xlsx), PowerPoint (.pptx).
 * Not supported: PDFs and images. Hiding text in a PDF without rasterising it
 * leaves the original text in the file, which would give a false sense of safety.
 */

export class UnsupportedFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedFileError';
  }
}

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_UNZIPPED_ENTRY = 100 * 1024 * 1024;
const MAX_UNZIPPED_TOTAL = 200 * 1024 * 1024;

const TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log']);

const MIME: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  md: 'text/markdown',
  markdown: 'text/markdown',
  txt: 'text/plain',
  log: 'text/plain'
};

export interface ScrubOutput {
  name: string;
  mime: string;
  data: Uint8Array;
  counts: Counts;
  total: number;
  summary: string;
  notes: string[];
}

export const SUPPORTED_ACCEPT = '.txt,.md,.markdown,.csv,.tsv,.json,.log,.docx,.xlsx,.pptx';

export function extensionOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

export function redactedName(name: string): string {
  const i = name.lastIndexOf('.');
  return i <= 0 ? `${name}.redacted` : `${name.slice(0, i)}.redacted${name.slice(i)}`;
}

// ---------- XML text helpers ----------

const unescapeXml = (s: string) =>
  s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Word, Excel and PowerPoint split one sentence across several text runs, so an
 * email address can sit in two or three pieces. We join the runs of a paragraph,
 * find personal data in the joined text, then write the placeholder into the run
 * where the match began and remove the matched characters from the rest.
 */
function applySpans(texts: string[], spans: Span[]): string[] {
  const out: string[] = [];
  let g = 0;
  let si = 0;
  for (const t of texts) {
    let s = '';
    for (let i = 0; i < t.length; i++, g++) {
      while (si < spans.length && (spans[si] as Span).end <= g) si++;
      const sp = spans[si];
      if (sp && g >= sp.start && g < sp.end) {
        if (g === sp.start) s += sp.placeholder;
      } else {
        s += t[i];
      }
    }
    out.push(s);
  }
  return out;
}

interface Seg {
  index: number;
  len: number;
  open: string;
  text: string;
  close: string;
}

function redactXmlText(xml: string, boundary: string, tag: string, redactor: Redactor): string {
  const re = new RegExp(`${boundary}|(<${tag}(?:\\s[^>]*)?>)([^<]*)(</${tag}>)`, 'g');
  const groups: Seg[][] = [];
  let cur: Seg[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    if (m[1] === undefined) {
      if (cur.length) groups.push(cur);
      cur = [];
      continue;
    }
    cur.push({
      index: m.index,
      len: m[0].length,
      open: m[1],
      text: unescapeXml(m[2] ?? ''),
      close: m[3] ?? ''
    });
  }
  if (cur.length) groups.push(cur);

  const edits: { index: number; len: number; html: string }[] = [];
  for (const g of groups) {
    const texts = g.map((s) => s.text);
    const spans = redactor.spans(texts.join(''));
    if (!spans.length) continue;
    const next = applySpans(texts, spans);
    g.forEach((seg, i) => {
      const t = next[i] ?? '';
      if (t === seg.text) return;
      let open = seg.open;
      if (/^\s|\s$/.test(t) && !/xml:space=/.test(open)) {
        open = open.replace(/>$/, ' xml:space="preserve">');
      }
      edits.push({ index: seg.index, len: seg.len, html: open + escapeXml(t) + seg.close });
    });
  }

  let out = '';
  let pos = 0;
  for (const e of edits) {
    out += xml.slice(pos, e.index) + e.html;
    pos = e.index + e.len;
  }
  return out + xml.slice(pos);
}

/** Names of authors and companies hidden in file properties and tracked changes. */
function clearMetadata(path: string, xml: string): string {
  if (path === 'docProps/core.xml') {
    return xml
      .replace(/(<dc:creator>)[^<]*(<\/dc:creator>)/g, '$1$2')
      .replace(/(<cp:lastModifiedBy>)[^<]*(<\/cp:lastModifiedBy>)/g, '$1$2');
  }
  if (path === 'docProps/app.xml') {
    return xml
      .replace(/(<Company>)[^<]*(<\/Company>)/g, '$1$2')
      .replace(/(<Manager>)[^<]*(<\/Manager>)/g, '$1$2');
  }
  if (/^word\/.+\.xml$/.test(path)) {
    return xml
      .replace(/(w:author=")[^"]*(")/g, '$1Author$2')
      .replace(/(w:initials=")[^"]*(")/g, '$1$2');
  }
  if (/^xl\/comments\d*\.xml$/.test(path)) {
    return xml.replace(/(<author>)[^<]*(<\/author>)/g, '$1Author$2');
  }
  if (/^xl\/persons\/.+\.xml$/.test(path)) {
    return xml.replace(/(displayName=")[^"]*(")/g, '$1Person$2');
  }
  return xml;
}

// ---------- Office files ----------

type OfficeKind = 'docx' | 'xlsx' | 'pptx';

const REQUIRED_PART: Record<OfficeKind, string> = {
  docx: 'word/document.xml',
  xlsx: 'xl/workbook.xml',
  pptx: 'ppt/presentation.xml'
};

function unzipSafely(bytes: Uint8Array): Unzipped {
  let total = 0;
  try {
    return unzipSync(bytes, {
      filter: (file) => {
        total += file.originalSize;
        if (file.originalSize > MAX_UNZIPPED_ENTRY || total > MAX_UNZIPPED_TOTAL) {
          throw new UnsupportedFileError(
            'This file expands to an unusually large size when opened, so it was not processed.'
          );
        }
        return true;
      }
    });
  } catch (e) {
    if (e instanceof UnsupportedFileError) throw e;
    throw new UnsupportedFileError('This file could not be opened. It may be damaged or password-protected.');
  }
}

function scrubOffice(kind: OfficeKind, bytes: Uint8Array, redactor: Redactor): Uint8Array {
  const files = unzipSafely(bytes);
  if (!files[REQUIRED_PART[kind]]) {
    throw new UnsupportedFileError(`This does not look like a valid .${kind} file.`);
  }

  const out: Unzipped = {};
  for (const [path, data] of Object.entries(files)) {
    let xml: string | null = null;
    const isXml = /\.xml$|\.rels$/.test(path);
    if (isXml) xml = strFromU8(data);

    if (xml !== null) {
      if (kind === 'docx' && /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(path)) {
        xml = redactXmlText(xml, '<w:p[ >]|</w:p>', 'w:t', redactor);
      } else if (kind === 'xlsx') {
        if (path === 'xl/sharedStrings.xml') xml = redactXmlText(xml, '<si[ >]|</si>', 't', redactor);
        else if (/^xl\/worksheets\/sheet\d+\.xml$/.test(path)) xml = redactXmlText(xml, '<is[ >]|</is>', 't', redactor);
        else if (/^xl\/comments\d*\.xml$/.test(path)) xml = redactXmlText(xml, '<comment[ >]|</comment>', 't', redactor);
      } else if (kind === 'pptx' && /^ppt\/(?:slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(path)) {
        xml = redactXmlText(xml, '<a:p[ >]|</a:p>', 'a:t', redactor);
      }
      xml = clearMetadata(path, xml);
      out[path] = strToU8(xml);
    } else {
      out[path] = data;
    }
  }
  return zipSync(out, { level: 6 });
}

// ---------- plain text ----------

function scrubText(bytes: Uint8Array, redactor: Redactor): Uint8Array {
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  const replacement = (text.match(/\uFFFD/g) ?? []).length;
  if (text.length > 0 && replacement / text.length > 0.01) {
    throw new UnsupportedFileError('This does not look like UTF-8 text, so it was not processed.');
  }
  return strToU8(redactor.redact(text).text);
}

// ---------- entry point ----------

export function scrubBytes(
  fileName: string,
  bytes: Uint8Array,
  opts: Partial<DetectOptions> = {}
): ScrubOutput {
  if (bytes.length > MAX_FILE_BYTES) {
    throw new UnsupportedFileError(`This file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
  }
  const ext = extensionOf(fileName);
  if (ext === 'pdf') {
    throw new UnsupportedFileError(
      "PDFs can't be reliably scrubbed in the browser: text covered by a black box is usually still in the file. " +
        'Convert the PDF to .docx or .txt first, or use a dedicated redaction tool.'
    );
  }

  const redactor = createRedactor(opts);
  const notes: string[] = [];
  let data: Uint8Array;

  if (ext === 'docx' || ext === 'xlsx' || ext === 'pptx') {
    data = scrubOffice(ext, bytes, redactor);
    notes.push('Author, company and tracked-change names were cleared.');
    if (ext === 'xlsx') {
      notes.push('Numbers stored as numeric cells (for example a phone number typed without text) are not scanned.');
    }
    notes.push('Images, charts and embedded objects are left as they are.');
  } else if (TEXT_EXTENSIONS.has(ext)) {
    data = scrubText(bytes, redactor);
  } else {
    throw new UnsupportedFileError(
      ext ? `.${ext} files are not supported.` : 'This file type is not supported.'
    );
  }

  return {
    name: redactedName(fileName),
    mime: MIME[ext] ?? 'application/octet-stream',
    data,
    counts: { ...redactor.counts },
    total: redactor.total(),
    summary: describeCounts(redactor.counts),
    notes
  };
}

export async function scrubFile(file: File, opts: Partial<DetectOptions> = {}): Promise<ScrubOutput> {
  if (file.size > MAX_FILE_BYTES) {
    throw new UnsupportedFileError(`This file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
  }
  return scrubBytes(file.name, new Uint8Array(await file.arrayBuffer()), opts);
}
