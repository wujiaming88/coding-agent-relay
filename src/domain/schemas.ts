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
  const v = schema(value, CONFIG_SCHEMA, 'config'); stringField(v, 'active_session', 'config'); stringField(v, 'created_at', 'config'); return value as RelayConfig;
}
export function parseSession(value: unknown): RelaySession {
  const v = schema(value, SESSION_SCHEMA, 'session'); stringField(v, 'id', 'session'); stringField(v, 'title', 'session'); object(v.repo, 'session.repo'); return value as unknown as RelaySession;
}
export function parseEvent(value: unknown): RelayEvent {
  const v = schema(value, EVENT_SCHEMA, 'event'); stringField(v, 'id', 'event'); stringField(v, 'ts', 'event'); stringField(v, 'session_id', 'event'); stringField(v, 'kind', 'event'); return value as RelayEvent;
}
export function parsePacket(value: unknown): RelayPacket {
  const v = schema(value, PACKET_SCHEMA, 'packet'); safeIdentifier(stringField(v, 'packet_id', 'packet'), 'packet.packet_id'); safeIdentifier(stringField(v, 'session_id', 'packet'), 'packet.session_id'); object(v.repo, 'packet.repo'); object(v.task, 'packet.task'); object(v.handoff, 'packet.handoff'); return value as unknown as RelayPacket;
}
