import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { redactedName, scrubBytes, UnsupportedFileError } from '../src/core/files';

const zip = (entries: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, strToU8(v)])));

const read = (bytes: Uint8Array, path: string) => strFromU8(unzipSync(bytes)[path] as Uint8Array);

describe('text files', () => {
  it('scrubs csv, json and markdown', () => {
    const csv = scrubBytes('people.csv', strToU8('name,email\nJane,jane@example.com\n'));
    expect(strFromU8(csv.data)).toBe('name,email\nJane,[EMAIL_1]\n');
    expect(csv.name).toBe('people.redacted.csv');
    expect(csv.total).toBe(1);
    expect(csv.summary).toBe('1 email');

    const json = scrubBytes('x.json', strToU8('{"phone":"(415) 555-0132"}'));
    expect(JSON.parse(strFromU8(json.data))).toEqual({ phone: '[PHONE_1]' });

    const md = scrubBytes('notes.md', strToU8('# Notes\nCall (415) 555-0132'));
    expect(strFromU8(md.data)).toContain('[PHONE_1]');
  });

  it('uses one placeholder per value across the whole file', () => {
    const out = scrubBytes('a.txt', strToU8('a@x.com\nb@y.com\na@x.com'));
    expect(strFromU8(out.data)).toBe('[EMAIL_1]\n[EMAIL_2]\n[EMAIL_1]');
  });

  it('applies custom terms', () => {
    const out = scrubBytes('a.txt', strToU8('Prepared for Karla Glatt'), { customTerms: ['Karla Glatt'] });
    expect(strFromU8(out.data)).toBe('Prepared for [PRIVATE_1]');
  });

  it('refuses binary data pretending to be text', () => {
    const junk = new Uint8Array(2000).map((_, i) => 128 + (i % 100));
    expect(() => scrubBytes('x.txt', junk)).toThrow(UnsupportedFileError);
  });
});

describe('unsupported files', () => {
  it('explains why PDFs are not handled', () => {
    expect(() => scrubBytes('scan.pdf', new Uint8Array([37, 80, 68, 70]))).toThrow(/PDFs/);
  });
  it('rejects other types', () => {
    expect(() => scrubBytes('photo.png', new Uint8Array(10))).toThrow(UnsupportedFileError);
    expect(() => scrubBytes('old.doc', new Uint8Array(10))).toThrow(/\.doc/);
  });
  it('names the output next to the original', () => {
    expect(redactedName('report.final.docx')).toBe('report.final.redacted.docx');
    expect(redactedName('README')).toBe('README.redacted');
  });
});

describe('Word documents', () => {
  const doc = (body: string) =>
    `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`;

  it('finds personal data that Word split across several runs', () => {
    const bytes = zip({
      '[Content_Types].xml': '<Types/>',
      'word/document.xml': doc(
        '<w:p><w:r><w:t>Email me at jane@</w:t></w:r><w:r><w:t>example.com</w:t></w:r>' +
          '<w:r><w:t xml:space="preserve"> or call (415) 555-0132.</w:t></w:r></w:p>' +
          '<w:p><w:r><w:t>Terms: AT&amp;T &lt;ok&gt;</w:t></w:r></w:p>'
      ),
      'docProps/core.xml': '<cp:coreProperties><dc:creator>Jane Doe</dc:creator><cp:lastModifiedBy>Jane Doe</cp:lastModifiedBy><dc:title>Plan</dc:title></cp:coreProperties>',
      'docProps/app.xml': '<Properties><Company>Acme Corp</Company><Pages>1</Pages></Properties>'
    });
    const out = scrubBytes('plan.docx', bytes);
    const xml = read(out.data, 'word/document.xml');

    expect(xml).not.toContain('jane@');
    expect(xml).not.toContain('example.com');
    expect(xml).not.toContain('555-0132');
    expect(xml).toContain('[EMAIL_1]');
    expect(xml).toContain('[PHONE_1]');
    expect(xml).toContain('AT&amp;T &lt;ok&gt;'); // untouched text keeps valid XML escaping
    expect(out.total).toBe(2);

    const core = read(out.data, 'docProps/core.xml');
    expect(core).toContain('<dc:creator></dc:creator>');
    expect(core).toContain('<cp:lastModifiedBy></cp:lastModifiedBy>');
    expect(core).toContain('<dc:title>Plan</dc:title>');
    expect(read(out.data, 'docProps/app.xml')).toContain('<Company></Company>');
  });

  it('clears the names on tracked changes and comments', () => {
    const bytes = zip({
      'word/document.xml': doc('<w:p><w:ins w:id="1" w:author="Jane Doe" w:initials="JD"><w:r><w:t>hi</w:t></w:r></w:ins></w:p>'),
      'word/comments.xml': '<w:comments><w:comment w:author="Jane Doe"><w:p><w:r><w:t>mail bob@example.org</w:t></w:r></w:p></w:comment></w:comments>'
    });
    const out = scrubBytes('c.docx', bytes);
    expect(read(out.data, 'word/document.xml')).not.toContain('Jane Doe');
    expect(read(out.data, 'word/comments.xml')).not.toContain('Jane Doe');
    expect(read(out.data, 'word/comments.xml')).toContain('[EMAIL_1]');
  });

  it('rejects a zip that is not a Word file', () => {
    expect(() => scrubBytes('x.docx', zip({ 'hello.txt': 'hi' }))).toThrow(/valid \.docx/);
    expect(() => scrubBytes('x.docx', strToU8('not a zip'))).toThrow(UnsupportedFileError);
  });

  it('refuses a file that expands to an unreasonable size', () => {
    const big = zipSync({ 'word/document.xml': new Uint8Array(101 * 1024 * 1024) }, { level: 1 });
    expect(() => scrubBytes('bomb.docx', big)).toThrow(/large/);
  });
});

describe('Excel workbooks', () => {
  it('scrubs shared strings, rich text and comment authors', () => {
    const bytes = zip({
      'xl/workbook.xml': '<workbook/>',
      'xl/sharedStrings.xml':
        '<sst><si><t>jane@example.com</t></si><si><r><t>call </t></r><r><t>(415) 555-0132</t></r></si><si><t>plain</t></si></sst>',
      'xl/comments1.xml': '<comments><authors><author>Jane Doe</author></authors><commentList><comment ref="A1"><text><r><t>ssn 123-45-6789</t></r></text></comment></commentList></comments>'
    });
    const out = scrubBytes('book.xlsx', bytes);
    const strings = read(out.data, 'xl/sharedStrings.xml');
    expect(strings).toContain('<t>[EMAIL_1]</t>');
    expect(strings).toContain('[PHONE_1]');
    expect(strings).toContain('<t>plain</t>');
    const comments = read(out.data, 'xl/comments1.xml');
    expect(comments).toContain('[SSN_1]');
    expect(comments).not.toContain('Jane Doe');
    expect(out.notes.join(' ')).toMatch(/numeric cells/);
  });
});

describe('PowerPoint decks', () => {
  it('scrubs slide text and speaker notes', () => {
    const bytes = zip({
      'ppt/presentation.xml': '<p:presentation/>',
      'ppt/slides/slide1.xml': '<p:sld><a:p><a:r><a:t>Contact jane@example.com</a:t></a:r></a:p></p:sld>',
      'ppt/notesSlides/notesSlide1.xml': '<p:notes><a:p><a:r><a:t>Her cell is (415) 555-0132</a:t></a:r></a:p></p:notes>'
    });
    const out = scrubBytes('deck.pptx', bytes);
    expect(read(out.data, 'ppt/slides/slide1.xml')).toContain('[EMAIL_1]');
    expect(read(out.data, 'ppt/notesSlides/notesSlide1.xml')).toContain('[PHONE_1]');
  });
});
