import { loadRows } from '../agent/store';
import { dueRescanSites, summarize, type Summary as AgentSummary } from '../agent/tracker';
import { dueIds, progress } from '../core/optouts';
import { loadOptOuts, loadSettings, saveSettings } from '../core/storage';
import type { PasteMode } from '../core/types';
import { BROKERS } from '../data/brokers';

/** What Home and the toolbar popup both show: one place to read it from. */
export interface Overview {
  pasteMode: PasteMode;
  agent: AgentSummary;
  /** Agent rows waiting for you, plus re-checks that have come due. */
  needsYou: number;
  manual: { started: number; total: number; due: number };
}

export async function loadOverview(now = Date.now()): Promise<Overview> {
  const [settings, rows, optouts] = await Promise.all([loadSettings(), loadRows(), loadOptOuts()]);
  const agent = summarize(rows);
  const p = progress(optouts, BROKERS.map((b) => b.id));
  const due = dueIds(optouts, now).length;
  return {
    pasteMode: settings.pasteMode,
    agent,
    needsYou: agent.waiting + dueRescanSites(rows, now).length + due,
    manual: { started: p.done, total: p.total, due }
  };
}

/** The on/off switch for pasting into AI chats. Turning it on never overrides a choice of "ask me". */
export async function setProtection(on: boolean): Promise<void> {
  const s = await loadSettings();
  const pasteMode: PasteMode = on ? (s.pasteMode === 'off' ? 'auto' : s.pasteMode) : 'off';
  await saveSettings({ ...s, pasteMode });
}
