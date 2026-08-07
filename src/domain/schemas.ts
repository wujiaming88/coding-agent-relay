import { ExitCode, RelayError } from '../errors.js';
import { CONFIG_SCHEMA, EVENT_SCHEMA, PACKET_SCHEMA, SESSION_SCHEMA } from './types.js';
import type { RelayConfig, RelayEvent, RelayPacket, RelaySession } from './types.js';

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RelayError(`${label} must be an object.`, ExitCode.Validation);
  return value as Record<string, unknown>;
}
function stringField(value: Record<string, unknown>, key: string, label: string): string {
  if (typeof value[key] !== 'string' || !value[key]) throw new RelayError(`${label}.${key} must be a non-empty string.`, ExitCode.Validation);
  return value[key];
}
function booleanField(value: Record<string, unknown>, key: string, label: string): boolean {
  if (typeof value[key] !== 'boolean') throw new RelayError(`${label}.${key} must be a boolean.`, ExitCode.Validation);
  return value[key];
}
function arrayField(value: Record<string, unknown>, key: string, label: string): unknown[] {
  if (!Array.isArray(value[key])) throw new RelayError(`${label}.${key} must be an array.`, ExitCode.Validation);
  return value[key];
}
function stringArray(value: Record<string, unknown>, key: string, label: string): string[] {
  const values = arrayField(value, key, label);
  if (!values.every((item) => typeof item === 'string')) throw new RelayError(`${label}.${key} must contain strings.`, ExitCode.Validation);
  return values as string[];
}
function oneOf(value: string, choices: readonly string[], label: string): void {
  if (!choices.includes(value)) throw new RelayError(`${label} has invalid value ${value}.`, ExitCode.Validation);
}
export function safeIdentifier(value: string, label: string): string {
  if (!/^[\p{Letter}\p{Number}][\p{Letter}\p{Number}._-]{0,199}$/u.test(value)) throw new RelayError(`${label} contains unsafe path characters.`, ExitCode.Security);
  return value;
}
function schema(value: unknown, expected: string, label: string): Record<string, unknown> {
  const result = object(value, label);
  if (result.schema !== expected) throw new RelayError(`${label} uses unsupported schema ${String(result.schema)}; expected ${expected}.`, ExitCode.Validation);
  return result;
}
export function parseConfig(value: unknown): RelayConfig {
  const v = schema(value, CONFIG_SCHEMA, 'config'); safeIdentifier(stringField(v, 'active_session', 'config'), 'config.active_session'); stringField(v, 'created_at', 'config'); return value as RelayConfig;
}
export function parseSession(value: unknown): RelaySession {
  const v = schema(value, SESSION_SCHEMA, 'session'); safeIdentifier(stringField(v, 'id', 'session'), 'session.id'); stringField(v, 'title', 'session'); oneOf(stringField(v, 'status', 'session'), ['in_progress'], 'session.status'); object(v.repo, 'session.repo'); return value as unknown as RelaySession;
}
export function parseEvent(value: unknown): RelayEvent {
  const v = schema(value, EVENT_SCHEMA, 'event'); safeIdentifier(stringField(v, 'id', 'event'), 'event.id'); stringField(v, 'ts', 'event'); safeIdentifier(stringField(v, 'session_id', 'event'), 'event.session_id'); stringField(v, 'kind', 'event'); stringField(v, 'summary', 'event'); if (v.data !== undefined) object(v.data, 'event.data'); return value as RelayEvent;
}
export function parsePacket(value: unknown): RelayPacket {
  const v = schema(value, PACKET_SCHEMA, 'packet');
  safeIdentifier(stringField(v, 'packet_id', 'packet'), 'packet.packet_id');
  safeIdentifier(stringField(v, 'session_id', 'packet'), 'packet.session_id');
  stringField(v, 'created_at', 'packet'); oneOf(stringField(v, 'created_by', 'packet'), ['local'], 'packet.created_by');

  if (v.source !== undefined) {
    const source = object(v.source, 'packet.source');
    if (!Number.isInteger(source.event_count) || Number(source.event_count) < 0) throw new RelayError('packet.source.event_count must be a non-negative integer.', ExitCode.Validation);
    stringField(source, 'head_commit', 'packet.source'); stringField(source, 'worktree_fingerprint', 'packet.source');
    if (source.last_event_id !== undefined) safeIdentifier(stringField(source, 'last_event_id', 'packet.source'), 'packet.source.last_event_id');
  }
  const repo = object(v.repo, 'packet.repo'); stringField(repo, 'root_hint', 'packet.repo'); oneOf(stringField(repo, 'vcs', 'packet.repo'), ['git'], 'packet.repo.vcs'); stringField(repo, 'base_branch', 'packet.repo'); stringField(repo, 'handoff_branch', 'packet.repo'); stringField(repo, 'base_commit', 'packet.repo'); stringField(repo, 'head_commit', 'packet.repo'); booleanField(repo, 'dirty', 'packet.repo');
  const task = object(v.task, 'packet.task'); stringField(task, 'title', 'packet.task'); stringField(task, 'objective', 'packet.task'); oneOf(stringField(task, 'status', 'packet.task'), ['in_progress'], 'packet.task.status'); oneOf(stringField(task, 'confidence', 'packet.task'), ['low', 'medium', 'high'], 'packet.task.confidence'); stringArray(task, 'done_definition', 'packet.task'); stringArray(task, 'out_of_scope', 'packet.task');
  const transfer = object(v.transfer, 'packet.transfer'); oneOf(stringField(transfer, 'mode', 'packet.transfer'), ['branch'], 'packet.transfer.mode'); booleanField(transfer, 'branch_pushed', 'packet.transfer'); if (transfer.patch_included !== false) throw new RelayError('packet.transfer.patch_included must be false.', ExitCode.Validation);
  const worktree = object(v.worktree, 'packet.worktree'); for (const [index, item] of arrayField(worktree, 'changed_files', 'packet.worktree').entries()) { const file = object(item, `packet.worktree.changed_files[${index}]`); stringField(file, 'path', 'changed file'); stringField(file, 'status', 'changed file'); }
  const handoff = object(v.handoff, 'packet.handoff'); stringField(handoff, 'current_state', 'packet.handoff'); stringArray(handoff, 'completed', 'packet.handoff'); stringArray(handoff, 'not_completed', 'packet.handoff'); stringArray(handoff, 'blockers', 'packet.handoff'); stringArray(handoff, 'notes', 'packet.handoff'); stringArray(handoff, 'next_steps', 'packet.handoff'); stringField(handoff, 'first_action', 'packet.handoff'); for (const item of arrayField(handoff, 'decisions', 'packet.handoff')) stringField(object(item, 'packet.handoff decision'), 'decision', 'packet.handoff decision'); for (const item of arrayField(handoff, 'rejected_attempts', 'packet.handoff')) { const attempt = object(item, 'packet.handoff rejected attempt'); stringField(attempt, 'attempt', 'packet.handoff rejected attempt'); stringField(attempt, 'reason', 'packet.handoff rejected attempt'); }
  const verification = object(v.verification, 'packet.verification'); for (const item of arrayField(verification, 'commands', 'packet.verification')) { const command = object(item, 'packet.verification command'); stringField(command, 'command', 'packet.verification command'); if (!Number.isInteger(command.exit_code)) throw new RelayError('packet.verification command.exit_code must be an integer.', ExitCode.Validation); stringField(command, 'summary', 'packet.verification command'); stringField(command, 'finished_at', 'packet.verification command'); }
  const setup = object(v.receiver_setup, 'packet.receiver_setup'); stringArray(setup, 'commands', 'packet.receiver_setup'); object(setup.required_runtime, 'packet.receiver_setup.required_runtime'); const env = object(setup.env, 'packet.receiver_setup.env'); stringArray(env, 'required', 'packet.receiver_setup.env'); if (env.included !== false) throw new RelayError('packet.receiver_setup.env.included must be false.', ExitCode.Validation); stringField(env, 'note', 'packet.receiver_setup.env');
  const privacy = object(v.privacy, 'packet.privacy'); booleanField(privacy, 'redaction_applied', 'packet.privacy'); stringField(privacy, 'redaction_report', 'packet.privacy'); oneOf(stringField(privacy, 'contains_secrets', 'packet.privacy'), ['no', 'possible'], 'packet.privacy.contains_secrets');
  return value as unknown as RelayPacket;
}
