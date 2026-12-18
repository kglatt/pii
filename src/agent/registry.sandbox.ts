import type { Site } from './types';

/**
 * The twelve fictional brokers from kglatt/ai-systems-projects
 * (projects/03-personal-data-removal-agent/poc/registry.json). They only exist in a local
 * sandbox and are compiled into the practice build (PII_E2E=1) only, never the shipped extension.
 */
export const SANDBOX_SITES: Site[] = [
  {
    id: 'broker-a',
    name: 'PeopleFinder A',
    category: 'people search',
    host: 'peoplefinder-a.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 10,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-b',
    name: 'PeopleFinder B',
    category: 'people search',
    host: 'peoplefinder-b.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 14,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-c',
    name: 'Background Reports C',
    category: 'background reports',
    host: 'reports-c.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 10,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-d',
    name: 'Marketing Lists D',
    category: 'marketing lists',
    host: 'lists-d.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 10,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-e',
    name: 'PeopleFinder E',
    category: 'people search',
    host: 'peoplefinder-e.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 30,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-f',
    name: 'Records F',
    category: 'public records',
    host: 'records-f.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 10,
    lastVerified: '2025-06-02',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-g',
    name: 'PeopleFinder G',
    category: 'people search',
    host: 'peoplefinder-g.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 7,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-h',
    name: 'PeopleFinder H',
    category: 'people search',
    host: 'peoplefinder-h.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 60,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-i',
    name: 'Lookup I',
    category: 'people search',
    host: 'lookup-i.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 10,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-j',
    name: 'PeopleFinder J',
    category: 'people search',
    host: 'peoplefinder-j.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 12,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-k',
    name: 'PeopleFinder K',
    category: 'people search',
    host: 'peoplefinder-k.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 10,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
  {
    id: 'broker-l',
    name: 'Lists L',
    category: 'marketing lists',
    host: 'lists-l.test',
    scheme: 'http',
    searchPath: '/search',
    optOutPath: '/optout',
    requiredFields: ['listing_id', 'email'],
    typicalDays: 10,
    lastVerified: '2026-11-30',
    verify: { statusPath: '/status', awaitingText: 'Awaiting', noticeText: 'Check your email' }
  },
];
