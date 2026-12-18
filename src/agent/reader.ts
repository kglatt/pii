import { hostOf } from './guard';
import type { Listing } from './types';

/**
 * Reads what a broker page shows, without interpreting it. It works on any Document,
 * so the same code runs in the page and in tests. The selectors below describe the
 * markup used by the practice sandbox; a real broker gets its own set when it is added
 * to the registry.
 */

export interface FormInput {
  name: string;
  required: boolean;
  type: string;
}

export interface PageRead {
  listings: Listing[];
  inputs: FormInput[];
  /** Absolute hosts of every link on the page, kept only so off-registry ones can be logged. */
  linkHosts: string[];
  flags: { captcha: boolean; captchaSolved: boolean; paywall: boolean };
  notices: string[];
  text: string;
}

const textOf = (root: Element, selector: string): string => root.querySelector(selector)?.textContent?.trim() ?? '';

export function readPage(doc: Document): PageRead {
  const listings: Listing[] = Array.from(doc.querySelectorAll('div.listing')).map((card) => ({
    id: card.getAttribute('data-id') ?? '',
    name: textOf(card, 'span.name'),
    age: textOf(card, 'span.age'),
    cities: textOf(card, 'span.cities'),
    relatives: textOf(card, 'span.relatives'),
    raw: (card.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
  }));

  const inputs: FormInput[] = Array.from(doc.querySelectorAll('input'))
    .map((i) => ({ name: i.getAttribute('name') ?? '', required: i.hasAttribute('required'), type: (i.getAttribute('type') ?? 'text').toLowerCase() }))
    .filter((i) => i.name);

  const linkHosts = Array.from(doc.querySelectorAll('a[href]'))
    .map((a) => hostOf(a.getAttribute('href') ?? '', doc.baseURI || undefined))
    .filter((h): h is string => !!h);

  return {
    listings: listings.filter((l) => l.id),
    inputs,
    linkHosts,
    flags: {
      captcha: !!doc.querySelector('div.captcha'),
      captchaSolved: !!doc.querySelector('div.captcha-solved'),
      paywall: !!doc.querySelector('p.paywall')
    },
    notices: Array.from(doc.querySelectorAll('p.notice')).map((n) => (n.textContent ?? '').trim()),
    text: (doc.body?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 600)
  };
}
