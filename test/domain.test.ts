import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify, timestampId } from '../src/domain/ids.js';
import { redactText, scanText } from '../src/domain/secrets.js';
import { normalizeRemote } from '../src/infrastructure/git.js';
import { parsePacket } from '../src/domain/schemas.js';
import { PACKET_SCHEMA, type RelayPacket, type RelayEvent, type RelaySession } from '../src/domain/types.js';
import { reduceSession, renderTimeline } from '../src/domain/session-state.js';

const packet: RelayPacket = {
  schema: PACKET_SCHEMA, packet_id: 'p', session_id: 's', created_at: '2026-01-01T00:00:00Z', created_by: 'local',
  repo: { root_hint: 'repo', vcs: 'git', base_branch: 'main', handoff_branch: 'feature', base_commit: 'a', head_commit: 'b', dirty: false },
  task: { title: 'T', objective: 'T', status: 'in_progress', confidence: 'medium', done_definition: [], out_of_scope: [] }, transfer: { mode: 'branch', branch_pushed: true, patch_included: false }, worktree: { changed_files: [] },
  handoff: { current_state: 'state', completed: [], not_completed: [], decisions: [], rejected_attempts: [], blockers: [], notes: [], next_steps: ['inspect'], first_action: 'inspect' },
  verification: { commands: [] }, receiver_setup: { commands: [], required_runtime: { node: '>=20' }, env: { required: [], included: false, note: 'none' } }, privacy: { redaction_applied: true, redaction_report: 'redactions.json', contains_secrets: 'no' },
};

test('IDs are stable for injected timestamps and unicode titles', () => { assert.equal(slugify('修复 Payment Webhook'), '修复-payment-webhook'); assert.equal(timestampId(new Date('2026-08-07T01:02:03Z'), 'A task'), '20260807T010203Z-a-task'); });
test('secret scanner reports fingerprints without secret values', () => { const value = 'password=super-secret-value'; const findings = scanText('note', value); assert.equal(findings.length, 1); assert.equal(JSON.stringify(findings).includes('super-secret-value'), false); assert.equal(redactText(value), '[REDACTED:credential-assignment]'); });
test('private keys cannot be ignored', () => { assert.equal(scanText('note', '-----BEGIN PRIVATE KEY-----', ['PRIVATE KEY']).length, 1); });
test('remote normalization matches SSH and HTTPS forms', () => { assert.equal(normalizeRemote('git@github.com:Org/Repo.git'), normalizeRemote('https://github.com/Org/Repo/')); });
test('packet parser rejects unknown schemas and unsafe identifiers', () => { assert.equal(parsePacket(packet).packet_id, 'p'); assert.throws(() => parsePacket({ ...packet, schema: 'agentrelay.packet.v2' }), /unsupported schema/); assert.throws(() => parsePacket({ ...packet, packet_id: '../../outside' }), /unsafe path characters/); assert.throws(() => parsePacket({ ...packet, task: { ...packet.task, done_definition: 'wrong' } }), /must be an array/); });

test('session reducer folds structured updates and blocker lifecycle deterministically', () => {
  const session: RelaySession = { schema: 'agentrelay.session.v1', id: 's', title: 'Fallback title', created_at: '2026-01-01T00:00:00Z', status: 'in_progress', repo: { root_hint: 'repo', branch: 'main', head_commit: 'a' } };
  const base = { schema: 'agentrelay.event.v1' as const, ts: '2026-01-01T00:00:00Z', session_id: 's', actor: { type: 'human' as const }, source: 'cli' as const };
  const events: RelayEvent[] = [
    { ...base, id: 'e1', kind: 'task.updated', summary: 'update', data: { objective: 'Explicit objective', completed: ['A', 'A'], next_steps: ['B'], rejected_attempt: { attempt: 'X', reason: 'Y' } } },
    { ...base, id: 'e2', kind: 'decision.recorded', summary: 'Choose DB', body: 'Choose DB', data: { rationale: 'Atomic' } },
    { ...base, id: 'e3', kind: 'blocker.recorded', summary: 'Approval', body: 'Approval', data: { blocker_id: 'b1' } },
    { ...base, id: 'e4', kind: 'blocker.resolved', summary: 'Resolved', data: { blocker_id: 'b1', resolution: 'Done' } },
  ];
  const state = reduceSession(session, events); assert.equal(state.objective, 'Explicit objective'); assert.deepEqual(state.completed, ['A']); assert.equal(state.decisions[0]?.rationale, 'Atomic'); assert.equal(state.blockers[0]?.resolved, true); assert.match(renderTimeline(events), /\[e4\] blocker.resolved \(blocker b1\)/);
});
