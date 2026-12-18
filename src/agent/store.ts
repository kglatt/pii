import { normalizeProfile } from './profile';
import type { AgentEvent, Evidence, Profile, Row, RunInfo } from './types';

/** Agent data lives in chrome.storage.local, on this device, and nowhere else. */

const K = {
  profile: 'agent:profile',
  rows: 'agent:rows',
  log: 'agent:log',
  evidence: 'agent:evidence',
  run: 'agent:run'
} as const;

export const AGENT_KEYS: string[] = Object.values(K);
const MAX_LOG = 300;

const get = async <T>(key: string, fallback: T): Promise<T> => {
  const out = await chrome.storage.local.get(key);
  return (out[key] as T | undefined) ?? fallback;
};

export const loadProfile = async (): Promise<Profile> => normalizeProfile(await get<unknown>(K.profile, null));
export const saveProfile = (p: Profile) => chrome.storage.local.set({ [K.profile]: normalizeProfile(p) });

export const loadRows = () => get<Row[]>(K.rows, []);
export const saveRows = (rows: Row[]) => chrome.storage.local.set({ [K.rows]: rows });

export const loadLog = () => get<AgentEvent[]>(K.log, []);
export const appendLog = async (events: AgentEvent[]) => {
  if (!events.length) return;
  const log = [...(await loadLog()), ...events].slice(-MAX_LOG);
  await chrome.storage.local.set({ [K.log]: log });
};

export const loadEvidence = () => get<Record<string, Evidence>>(K.evidence, {});
export const saveEvidence = (e: Record<string, Evidence>) => chrome.storage.local.set({ [K.evidence]: e });

export const loadRun = () => get<RunInfo>(K.run, { state: 'idle', at: 0 });
export const saveRun = (r: RunInfo) => chrome.storage.local.set({ [K.run]: r });

export const clearAgentData = () => chrome.storage.local.remove([K.rows, K.log, K.evidence, K.run]);

export const STORAGE_KEYS = K;
