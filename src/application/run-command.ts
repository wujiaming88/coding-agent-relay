import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { ExitCode, RelayError } from '../errors.js';
import { redactText, scanText } from '../domain/secrets.js';
import { runtime, type Runtime } from '../domain/ids.js';
import type { CommandRecord } from '../domain/types.js';
import { codeState, gitRoot } from '../infrastructure/git.js';
import { runProcess } from '../infrastructure/process.js';
import { RepositoryStore } from '../infrastructure/repository-store.js';
import { makeEvent } from './session.js';

export interface ExecuteOptions { kind: CommandRecord['kind']; shell?: 'bash' | 'zsh'; command: string[]; cwd?: string; clock?: Runtime }
export async function executeRecorded(options: ExecuteOptions): Promise<CommandRecord> {
  if (!options.command.length) throw new RelayError('A command is required after --.', ExitCode.Usage);
  const clock = options.clock ?? runtime; const root = await gitRoot(options.cwd); const store = new RepositoryStore(root); const config = await store.config(); const session = await store.session(); const id = clock.id('cmd'); const started = clock.now();
  const artifacts = path.join(store.stateDir, 'sessions', config.active_session, 'artifacts', 'logs'); await mkdir(artifacts, { recursive: true, mode: 0o700 }); const logRelative = `sessions/${config.active_session}/artifacts/logs/${id}.log`; const log = createWriteStream(path.join(store.stateDir, logRelative), { mode: 0o600 });
  const displayed = options.command.join(' '); if (scanText('command', displayed, config.secret_ignore ?? []).length) throw new RelayError('Refusing to run and record a command containing a possible secret.', ExitCode.Security);
  await store.appendJson(`sessions/${config.active_session}/events.jsonl`, makeEvent(session, 'command.started', displayed, undefined, { command_id: id, kind: options.kind }, clock));
  let captured = ''; const command = options.shell ?? options.command[0]; const args = options.shell ? ['-lc', options.command.map(shellQuote).join(' ')] : options.command.slice(1);
  if (!command) throw new RelayError('Command is empty.', ExitCode.Usage);
  let result;
  try {
    result = await runProcess(command, args, { cwd: root, timeoutMs: 30 * 60_000, maxBytes: 10 * 1024 * 1024, inherit: true, onChunk: (_stream, chunk) => { const clean = redactText(chunk.toString()); captured = `${captured}${clean}`.slice(-10 * 1024 * 1024); log.write(clean); } });
  } finally {
    log.end();
  }
  const finished = clock.now(); const summary = summarize(result.exitCode, captured); const state = await codeState(root); const record: CommandRecord = { id, started_at: started.toISOString(), finished_at: finished.toISOString(), kind: options.kind, command: options.command, exit_code: result.exitCode, duration_ms: Math.max(0, finished.getTime() - started.getTime()), log_file: logRelative, summary, code_state: state };
  if (options.shell) record.shell = options.shell; if (result.signal) record.signal = result.signal;
  await store.appendJson(`sessions/${config.active_session}/commands.jsonl`, record); if (options.kind === 'test') await store.appendJson(`sessions/${config.active_session}/tests.jsonl`, record);
  await store.appendJson(`sessions/${config.active_session}/events.jsonl`, makeEvent(session, 'command.finished', summary, undefined, { ...record }, clock)); if (options.kind === 'test') await store.appendJson(`sessions/${config.active_session}/events.jsonl`, makeEvent(session, 'test.finished', summary, undefined, { ...record }, clock)); return record;
}
function summarize(code: number, output: string): string { const last = output.split('\n').map((line) => line.trim()).filter(Boolean).at(-1); return `Exit ${code}${last ? `: ${last.slice(0, 200)}` : ''}`; }
function shellQuote(value: string): string { return `'${value.replace(/'/g, `'"'"'`)}'`; }
