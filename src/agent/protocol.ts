/** Messages from the tool page to the service worker. Only extension pages may send them. */
export type AgentMessage =
  | { type: 'agent/scan' }
  | { type: 'agent/rescan' }
  | { type: 'agent/stop' }
  | { type: 'agent/reset' }
  | { type: 'agent/identify'; site: string; listing: string; mine: boolean }
  /** `shown` is exactly what the person saw in the preview; the worker refuses if it no longer matches. */
  | { type: 'agent/approve'; site: string; listing: string; shown: Record<string, string> }
  | { type: 'agent/decline'; site: string; listing: string }
  | { type: 'agent/continue'; site: string; listing: string }
  | { type: 'agent/resubmit'; site: string; listing: string }
  | { type: 'agent/manual-done'; site: string; listing: string }
  | { type: 'agent/dismiss'; site: string; listing: string };

export type AgentReply = { ok: true } | { ok: false; error: string };

export const sendAgent = (msg: AgentMessage): Promise<AgentReply> =>
  chrome.runtime.sendMessage(msg).then(
    (r: AgentReply | undefined) => r ?? { ok: false, error: 'no answer from the background worker' },
    (e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : String(e) })
  );
