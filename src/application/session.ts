import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ExitCode, RelayError } from '../errors.js';
import { CONFIG_SCHEMA, EVENT_SCHEMA, SESSION_SCHEMA } from '../domain/types.js';
import type { EventKind, RelayConfig, RelayEvent, RelaySession } from '../domain/types.js';
import { runtime, timestampId, type Runtime } from '../domain/ids.js';
import { scanText } from '../domain/secrets.js';
import { branch, gitRoot, head, remoteUrl } from '../infrastructure/git.js';
import { RepositoryStore } from '../infrastructure/repository-store.js';

const STATE_README = `# AgentRelay local state\n\nThis repository explicitly enabled AgentRelay. Sessions, packets, and imports are local and ignored by Git by default. Do not store secrets here.\n`;
const IGNORE_LINES = ['.agentrelay/sessions/', '.agentrelay/packets/', '.agentrelay/imports/'];

async function updateGitignore(root: string): Promise<void> {
  const file = path.join(root, '.gitignore'); let current = ''; try { current = await readFile(file, 'utf8'); } catch { /* absent */ }
  const additions = IGNORE_LINES.filter((line) => !current.split(/\r?\n/).includes(line));
  if (additions.length) await writeFile(file, `${current}${current && !current.endsWith('\n') ? '\n' : ''}\n# AgentRelay local state\n${additions.join('\n')}\n`);
}
export async function startSession(titleInput: string, cwd = process.cwd(), clock: Runtime = runtime): Promise<RelaySession> {
  const title = titleInput.trim(); if (!title) throw new RelayError('Task title must not be empty.', ExitCode.Usage);
  const root = await gitRoot(cwd); const store = new RepositoryStore(root);
  if (await store.enabled()) {
    const config = await store.config();
    try {
      await store.readText(`sessions/${config.active_session}/session.yml`);
      throw new RelayError(`An active Relay Session already exists: ${config.active_session}. Run relay clear only if you intend to remove all AgentRelay state.`, ExitCode.State);
    } catch (error) {
      if (error instanceof RelayError) throw error;
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') throw error;
      // A cloned config may point to an intentionally ignored local session.
    }
  }
  const now = clock.now(); const id = timestampId(now, title); const currentBranch = await branch(root); const remote = await remoteUrl(root);
  const repo: RelaySession['repo'] = { root_hint: path.basename(root), branch: currentBranch, head_commit: await head(root) }; if (remote) repo.remote_url = remote;
  const session: RelaySession = { schema: SESSION_SCHEMA, id, title, created_at: now.toISOString(), status: 'in_progress', repo };
  const config: RelayConfig = { schema: CONFIG_SCHEMA, active_session: id, created_at: now.toISOString() };
  await mkdir(store.stateDir, { recursive: true, mode: 0o700 }); await store.writeYaml(`sessions/${id}/session.yml`, session); await store.writeYaml('config.yml', config); await store.atomic('README.md', STATE_README, 0o644);
  await store.appendJson(`sessions/${id}/events.jsonl`, makeEvent(session, 'task.started', title, title, undefined, clock)); await updateGitignore(root); return session;
}
export function makeEvent(session: RelaySession, kind: EventKind, summary: string, body: string | undefined, data: Record<string, unknown> | undefined, clock: Runtime = runtime): RelayEvent {
  const event: RelayEvent = { schema: EVENT_SCHEMA, id: clock.id('evt'), ts: clock.now().toISOString(), session_id: session.id, actor: { type: process.env.AGENTRELAY_ACTOR === 'agent' ? 'agent' : 'human' }, source: 'cli', kind, summary };
  if (body) event.body = body; if (data) event.data = data; return event;
}
export async function recordFact(kind: 'note' | 'decision' | 'blocker', textInput: string, cwd = process.cwd(), clock: Runtime = runtime): Promise<RelayEvent> {
  const text = textInput.trim(); if (!text) throw new RelayError(`${kind} text must not be empty.`, ExitCode.Usage);
  const root = await gitRoot(cwd); const store = new RepositoryStore(root); const config = await store.config(); const session = await store.session(); const findings = scanText(`${kind} input`, text, config.secret_ignore ?? []);
  if (findings.length) throw new RelayError(`Refusing to record possible secret (${findings[0]?.kind ?? 'unknown'}). Remove or redact it first.`, ExitCode.Security);
  const eventKind = ({ note: 'note.added', decision: 'decision.recorded', blocker: 'blocker.recorded' } as const)[kind]; const event = makeEvent(session, eventKind, text.slice(0, 160), text, kind === 'blocker' ? { resolved: false } : undefined, clock);
  await store.appendJson(`sessions/${config.active_session}/events.jsonl`, event);
  await store.appendText(`sessions/${config.active_session}/${kind}s.md`, `- ${event.ts}: ${text}\n`);
  return event;
}
export async function clearSession(input: NodeJS.ReadableStream = process.stdin, output: NodeJS.WritableStream = process.stdout, cwd = process.cwd()): Promise<void> {
  if (!(input as NodeJS.ReadStream).isTTY) throw new RelayError('relay clear requires an interactive terminal.', ExitCode.State);
  const root = await gitRoot(cwd); const store = new RepositoryStore(root); await store.ensureEnabled(); output.write('This will remove all AgentRelay state from this repository.\nType "clear" to confirm: ');
  const answer = await new Promise<string>((resolve) => { input.once('data', (chunk) => resolve(String(chunk).trim())); }); if (answer !== 'clear') throw new RelayError('Clear cancelled; confirmation did not match.', ExitCode.State); await store.clear();
}
