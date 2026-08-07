import { meaningfulEvents } from '../domain/session-state.js';
import { codeState } from '../infrastructure/git.js';
import type { RepositoryStore } from '../infrastructure/repository-store.js';

export interface FreshnessResult { status: 'fresh' | 'stale' | 'unknown'; reasons: string[] }

export async function packetFreshness(store: RepositoryStore, root: string): Promise<FreshnessResult> {
  const latest = await store.latestPacket(); const source = latest.packet.source; if (!source) return { status: 'unknown', reasons: ['Packet predates freshness metadata. Recreate it before relying on the resume prompt.'] };
  const events = meaningfulEvents(await store.events()); const state = await codeState(root); const reasons: string[] = [];
  if (events.length !== source.event_count || events.at(-1)?.id !== source.last_event_id) reasons.push('The Session has newer task or command events.');
  if (state.head_commit !== source.head_commit) reasons.push('Git HEAD changed after Packet creation.');
  if (state.worktree_fingerprint !== source.worktree_fingerprint) reasons.push('The worktree changed after Packet creation.');
  return { status: reasons.length ? 'stale' : 'fresh', reasons };
}
