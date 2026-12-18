import { describe, expect, it } from 'vitest';
import { detect, luhn } from '../src/core/detectors';
import { createRedactor, describeCounts, restore } from '../src/core/redact';
import { normalizeSettings } from '../src/core/settings';
import type { Category } from '../src/core/types';

const found = (text: string, category: Category, opts = {}) =>
  detect(text, opts)
    .filter((f) => f.category === category)
    .map((f) => f.value);

// Secret-shaped test values are assembled at run time so this file itself never
// contains a string that looks like a real key to a repository secret scanner.
const fake = {
  aws: 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP',
  github: 'gh' + 'p_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8',
  anthropic: 'sk-' + 'ant-' + 'abcdefghijklmnopqrstuvwx',
  stripe: 'sk_' + 'live_' + 'abcdefghijklmnopqrstuvwx',
  jwt: 'ey' + 'JhbGciOiJIUzI1NiJ9' + '.' + 'eyJzdWIiOiIxMjM0NTY3ODkwIn0' + '.' + 'abcDEF123456ghiJKL'
};

describe('email', () => {
  it('finds addresses, including plus tags and subdomains', () => {
    expect(found('Write to jane.doe+work@mail.example.co.uk today', 'email')).toEqual([
      'jane.doe+work@mail.example.co.uk'
    ]);
  });
  it('ignores things that are not addresses', () => {
    expect(found('follow @handle or see a@b', 'email')).toEqual([]);
  });
});

describe('payment cards', () => {
  it('accepts Luhn-valid numbers with spaces or dashes', () => {
    expect(found('card 4111 1111 1111 1111 expires soon', 'card')).toEqual(['4111 1111 1111 1111']);
    expect(found('5500-0000-0000-0004', 'card')).toEqual(['5500-0000-0000-0004']);
  });
  it('rejects numbers that fail the checksum', () => {
    expect(found('4111 1111 1111 1112', 'card')).toEqual([]);
    expect(luhn('4111111111111111')).toBe(true);
  });
});

describe('social security numbers', () => {
  it('finds separated numbers', () => {
    expect(found('SSN is 123-45-6789.', 'ssn')).toEqual(['123-45-6789']);
    expect(found('123 45 6789', 'ssn')).toEqual(['123 45 6789']);
  });
  it('rejects impossible ranges', () => {
    expect(found('000-12-3456 666-12-3456 900-12-3456 123-00-6789 123-45-0000', 'ssn')).toEqual([]);
  });
  it('only accepts nine bare digits when labelled', () => {
    expect(found('order 123456789 shipped', 'ssn')).toEqual([]);
    expect(found('SSN: 123456789', 'ssn')).toEqual(['123456789']);
    expect(found('my social security number 123456789', 'ssn')).toEqual(['123456789']);
  });
});

describe('IBAN', () => {
  it('validates the checksum', () => {
    expect(found('pay GB82 WEST 1234 5698 7654 32 please', 'iban')).toEqual(['GB82 WEST 1234 5698 7654 32']);
    expect(found('pay GB82 WEST 1234 5698 7654 33 please', 'iban')).toEqual([]);
  });
});

describe('phone numbers', () => {
  it('finds common US formats', () => {
    expect(found('call (415) 555-0132', 'phone')).toEqual(['(415) 555-0132']);
    expect(found('call 415-555-0132 or 415.555.0133', 'phone')).toEqual(['415-555-0132', '415.555.0133']);
    expect(found('+1 415 555 0132', 'phone')).toEqual(['+1 415 555 0132']);
  });
  it('finds international numbers', () => {
    expect(found('London office +44 20 7946 0958', 'phone')).toEqual(['+44 20 7946 0958']);
  });
  it('does not mistake dates or short numbers for phones', () => {
    expect(found('on 2024-01-15 we shipped 12345 units, ref 000-000-0000', 'phone')).toEqual([]);
  });
});

describe('street addresses', () => {
  it('finds a US street address with city, state and zip', () => {
    expect(found('Ship to 12 Oak Street, Springfield, IL 62704 by Friday', 'address')).toEqual([
      '12 Oak Street, Springfield, IL 62704'
    ]);
  });
  it('finds a bare street line and unit', () => {
    expect(found('Lives at 4521 N. Maple Ave Apt 3B.', 'address')[0]).toContain('4521 N. Maple Ave');
  });
  it('does not flag ordinary sentences', () => {
    expect(found('I have 3 things on the way and 5 apples in the lane', 'address')).toEqual([]);
  });
});

describe('dates of birth', () => {
  it('redacts only the date, not the label', () => {
    expect(found('DOB: 03/14/1985', 'dob')).toEqual(['03/14/1985']);
    expect(found('born on March 3, 1990', 'dob')).toEqual(['March 3, 1990']);
    expect(found('Date of birth 1990-03-03', 'dob')).toEqual(['1990-03-03']);
    expect(found('birth date: 3 March 1990', 'dob')).toEqual(['3 March 1990']);
  });
  it('ignores dates with no birth context', () => {
    expect(found('The meeting is on 03/14/2026', 'dob')).toEqual([]);
  });
});

describe('secrets', () => {
  it('finds well-known key formats', () => {
    expect(found(`key ${fake.aws}`, 'secret')).toEqual([fake.aws]);
    expect(found(`token ${fake.github}`, 'secret')).toEqual([fake.github]);
    expect(found(`${fake.anthropic}`, 'secret')).toEqual([fake.anthropic]);
    expect(found(`${fake.stripe}`, 'secret')).toEqual([fake.stripe]);
    expect(found(`Bearer ${fake.jwt}`, 'secret')).toEqual([fake.jwt]);
  });
  it('finds private key blocks', () => {
    const block = '-----BEGIN ' + 'PRIVATE KEY-----\nabc123\n-----END ' + 'PRIVATE KEY-----';
    expect(found(`before\n${block}\nafter`, 'secret')).toEqual([block]);
  });
  it('finds values assigned to password-like names, but not placeholders', () => {
    expect(found('password = hunter2hunter', 'secret')).toEqual(['hunter2hunter']);
    expect(found('API_KEY: "abcd1234efgh"', 'secret')).toEqual(['abcd1234efgh']);
    expect(found('password: [SECRET_1]', 'secret')).toEqual([]);
    expect(found('password: ${PASSWORD}', 'secret')).toEqual([]);
  });
});

describe('IP addresses', () => {
  it('are off by default and found when turned on', () => {
    expect(found('server 203.0.113.42 is down', 'ip')).toEqual([]);
    expect(found('server 203.0.113.42 is down', 'ip', { categories: { ip: true } })).toEqual(['203.0.113.42']);
  });
});

describe('custom terms', () => {
  it('matches the persons own words case-insensitively on word boundaries', () => {
    const opts = { customTerms: ['Karla Glatt', 'Maple Ridge'] };
    expect(found('karla glatt lives in Maple Ridge.', 'custom', opts)).toEqual(['karla glatt', 'Maple Ridge']);
    expect(found('Maple Ridges are nice', 'custom', opts)).toEqual([]);
  });
  it('escapes regular-expression characters', () => {
    expect(found('call me (a.k.a. K+G)', 'custom', { customTerms: ['K+G'] })).toEqual(['K+G']);
  });
});

describe('overlaps and switches', () => {
  it('keeps the higher-priority match', () => {
    // A card number must not also be reported as a phone number.
    const f = detect('4111111111111111');
    expect(f).toHaveLength(1);
    expect(f[0]?.category).toBe('card');
  });
  it('hides the whole email when one of my own words sits inside it', () => {
    const out = createRedactor({ customTerms: ['karla'] }).redact('write to karla@example.com');
    expect(out.text).toBe('write to [EMAIL_1]');
  });
  it('can switch a category off', () => {
    expect(found('a@b.com', 'email', { categories: { email: false } })).toEqual([]);
  });
});

describe('redactor', () => {
  it('gives the same value the same placeholder and numbers new ones', () => {
    const r = createRedactor();
    const out = r.redact('a@x.com wrote to b@y.com and a@x.com again');
    expect(out.text).toBe('[EMAIL_1] wrote to [EMAIL_2] and [EMAIL_1] again');
    expect(describeCounts(r.counts)).toBe('3 emails');
  });
  it('restores originals from the map', () => {
    const r = createRedactor({ customTerms: ['Karla'] });
    const out = r.redact('Karla at karla@example.com, (415) 555-0132');
    expect(out.text).not.toMatch(/Karla|karla@|555/);
    expect(restore(`Reply to [PRIVATE_1]: ${out.text}`, r.map)).toContain('Karla at karla@example.com');
  });
  it('continues numbering from an earlier map so placeholders never collide', () => {
    const first = createRedactor();
    first.redact('a@x.com');
    const second = createRedactor({}, first.map);
    expect(second.redact('b@y.com and a@x.com').text).toBe('[EMAIL_2] and [EMAIL_1]');
  });
  it('is idempotent: placeholders are not redacted again', () => {
    const r = createRedactor();
    const once = r.redact('mail a@x.com, password: hunter2hunter').text;
    expect(createRedactor().redact(once).text).toBe(once);
  });
  it('leaves clean text unchanged', () => {
    const text = 'Nothing personal in this sentence.';
    expect(createRedactor().redact(text)).toEqual({ text, spans: [] });
  });
});

describe('settings', () => {
  it('repairs bad stored values', () => {
    const s = normalizeSettings({ pasteMode: 'banana', categories: { email: 'yes', ip: true }, customTerms: ['x', ' Ok Term ', 7] });
    expect(s.pasteMode).toBe('auto');
    expect(s.categories.email).toBe(true);
    expect(s.categories.ip).toBe(true);
    expect(s.customTerms).toEqual(['Ok Term']);
  });
});

describe('performance', () => {
  it('handles a large block of text without slowing to a crawl', () => {
    const chunk = 'The quick brown fox, contact a@x.com or (415) 555-0132, lives at 12 Oak Street. ';
    const big = chunk.repeat(20000); // ~1.6 MB
    const t = Date.now();
    const out = createRedactor().redact(big);
    expect(out.spans.length).toBe(60000);
    expect(Date.now() - t).toBeLessThan(8000);
  });
  it('does not blow up on one very long run of word characters', () => {
    const t = Date.now();
    detect('a'.repeat(300000));
    expect(Date.now() - t).toBeLessThan(3000);
  });
});
