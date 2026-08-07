import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runProcess } from '../src/infrastructure/process.js';
import { startSession, recordFact } from '../src/application/session.js';
import { executeRecorded } from '../src/application/run-command.js';
import { createPacket } from '../src/application/packet.js';
import { RepositoryStore } from '../src/infrastructure/repository-store.js';
import type { Runtime } from '../src/domain/ids.js';

async function git(cwd: string, ...args: string[]) { const result = await runProcess('git', args, { cwd }); assert.equal(result.exitCode, 0, result.stderr); }
async function repo(): Promise<string> { const root = await mkdtemp(path.join(os.tmpdir(), 'relay-test-')); await git(root, 'init', '-b', 'main'); await git(root, 'config', 'user.email', 'test@example.invalid'); await git(root, 'config', 'user.name', 'Test'); await writeFile(path.join(root, 'README.md'), '# fixture\n'); await git(root, 'add', '.'); await git(root, 'commit', '-m', 'initial'); return root; }
function fixedRuntime(): Runtime { let id = 0; return { now: () => new Date('2026-08-07T12:03:00Z'), id: (prefix) => `${prefix}_${++id}` }; }

test('session captures facts, commands, packet and resume prompts', async () => { const root = await repo(); const runtime = fixedRuntime(); const session = await startSession('Fix webhook', root, runtime); assert.equal(session.title, 'Fix webhook'); await recordFact('decision', 'Use a database constraint', root, runtime); await recordFact('blocker', 'Check historical duplicates', root, runtime); const command = await executeRecorded({ kind: 'test', command: [process.execPath, '-e', 'console.log("tests passed")'], cwd: root, clock: runtime }); assert.equal(command.exit_code, 0); const result = await createPacket(root, runtime); assert.equal(result.packet.handoff.decisions[0]?.decision, 'Use a database constraint'); assert.match(result.resumes.claude, /Check historical duplicates/); assert.match(result.qualityText, /Relay Quality Check/); const store = new RepositoryStore(root); assert.match(await store.readText(`packets/${result.directory}/summary.md`), /Fix webhook/); const ignored = await readFile(path.join(root, '.gitignore'), 'utf8'); assert.match(ignored, /\.agentrelay\/sessions\//); });
test('recording a secret is rejected without writing it', async () => { const root = await repo(); const runtime = fixedRuntime(); await startSession('Safe task', root, runtime); await assert.rejects(recordFact('note', 'password=super-secret-value', root, runtime), /possible secret/); const events = await new RepositoryStore(root).events(); assert.equal(JSON.stringify(events).includes('super-secret-value'), false); });
test('failed commands retain nonzero exit status in evidence', async () => { const root = await repo(); const runtime = fixedRuntime(); await startSession('Failure task', root, runtime); const result = await executeRecorded({ kind: 'test', command: [process.execPath, '-e', 'process.exit(17)'], cwd: root, clock: runtime }); assert.equal(result.exit_code, 17); const packet = await createPacket(root, runtime); assert.equal(packet.packet.verification.commands[0]?.exit_code, 17); });
