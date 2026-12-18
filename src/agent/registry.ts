import { SANDBOX_SITES } from './registry.sandbox';
import type { Site } from './types';

/**
 * The registry is the agent's allow-list: it visits these hosts and nothing else.
 *
 * LIVE_SITES is empty on purpose. Per the project's own plan, a real broker is added
 * only after a run on the owner's own data, with the owner watching, shows that the
 * search and opt-out pages are read correctly. The sandbox sites below are compiled
 * in only for the practice build.
 */
export const LIVE_SITES: Site[] = [];

export const REGISTRY: Site[] = __PII_E2E__ ? SANDBOX_SITES : LIVE_SITES;

export const registryHosts = (sites: Site[] = REGISTRY): string[] => sites.map((s) => s.host);
export const siteById = (id: string, sites: Site[] = REGISTRY): Site | undefined => sites.find((s) => s.id === id);
