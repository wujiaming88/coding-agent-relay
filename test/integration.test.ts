import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runProcess } from '../src/infrastructure/process.js';
import { startSession, recordFact, resolveBlocker, updateTask } from '../src/application/session.js';
import { executeRecorded } from '../src/application/run-command.js';
import { createPacket } from '../src/application/packet.js';
import { packetFreshness } from '../src/application/freshness.js';
import { loadResumePrompt } from '../src/application/resume.js';
import { RepositoryStore } from '../src/infrastructure/repository-store.js';
import type { Runtime } from '../src/domain/ids.js';

async function git(cwd: string, ...args: string[]) { const result = await runProcess('git', args, { cwd }); assert.equal(result.exitCode, 0, result.stderr); }
async function repo(): Promise<string> { const root = await mkdtemp(path.join(os.tmpdir(), 'relay-test-')); await git(root, 'init', '-b', 'main'); await git(root, 'config', 'user.email', 'test@example.invalid'); await git(root, 'config', 'user.name', 'Test'); await writeFile(path.join(root, 'README.md'), '# fixture\n'); await git(root, 'add', '.'); await git(root, 'commit', '-m', 'initial'); return root; }
function fixedRuntime(): Runtime { let id = 0; return { now: () => new Date('2026-08-07T12:03:00Z'), id: (prefix) => `${prefix}_${++id}` }; }

test('session captures complete packet evidence and resume prompts', async () => { const root = await repo(); const runtime = fixedRuntime(); const session = await startSession('Fix webhook', root, runtime); assert.equal(session.title, 'Fix webhook'); await recordFact('note', 'Redis attempt was abandoned', root, runtime); await recordFact('decision', 'Use a database constraint', root, runtime); await recordFact('blocker', 'Check historical duplicates', root, runtime); const command = await executeRecorded({ kind: 'test', command: [process.execPath, '-e', 'console.log("tests passed")'], cwd: root, clock: runtime }); assert.equal(command.exit_code, 0); const result = await createPacket(root, runtime); assert.equal(result.packet.handoff.decisions[0]?.decision, 'Use a database constraint'); assert.match(result.resumes.claude, /Check historical duplicates/); assert.match(result.qualityText, /Relay Quality Check/); const store = new RepositoryStore(root); const evidenceRoot = `packets/${result.directory}/evidence`; assert.match(await store.readText(`packets/${result.directory}/summary.md`), /Fix webhook/); assert.match(await store.readText(`${evidenceRoot}/commands.jsonl`), /tests passed/); assert.match(await store.readText(`${evidenceRoot}/tests.jsonl`), /"kind":"test"/); assert.match(await store.readText(`${evidenceRoot}/timeline.md`), /Redis attempt/); assert.match(await store.readText(`${evidenceRoot}/decisions.md`), /database constraint/); assert.match(await store.readText(`${evidenceRoot}/blockers.md`), /historical duplicates/); const artifacts = JSON.parse(await store.readText(`${evidenceRoot}/artifacts-manifest.json`)) as { artifacts: { path: string }[] }; assert.equal(artifacts.artifacts.length, 1); assert.match(await store.readText(`${evidenceRoot}/${artifacts.artifacts[0]!.path.replace('evidence/', '')}`), /tests passed/); assert.ok(Array.isArray(JSON.parse(await store.readText(`${evidenceRoot}/changed-files.json`)))); assert.ok(Array.isArray(JSON.parse(await store.readText(`${evidenceRoot}/untracked-files.json`)))); const ignored = await readFile(path.join(root, '.gitignore'), 'utf8'); assert.match(ignored, /\.agentrelay\/sessions\//); });
test('recording a secret is rejected without writing it', async () => { const root = await repo(); const runtime = fixedRuntime(); await startSession('Safe task', root, runtime); await assert.rejects(recordFact('note', 'password=super-secret-value', root, runtime), /possible secret/); const events = await new RepositoryStore(root).events(); assert.equal(JSON.stringify(events).includes('super-secret-value'), false); });
test('failed commands retain nonzero exit status in evidence', async () => { const root = await repo(); const runtime = fixedRuntime(); await startSession('Failure task', root, runtime); const result = await executeRecorded({ kind: 'test', command: [process.execPath, '-e', 'process.exit(17)'], cwd: root, clock: runtime }); assert.equal(result.exit_code, 17); const packet = await createPacket(root, runtime); assert.equal(packet.packet.verification.commands[0]?.exit_code, 17); });

test('structured updates preserve task semantics without command proliferation', async () => {
  const root = await repo(); const runtime = fixedRuntime(); await startSession('Webhook task', root, runtime);
  await updateTask({ objective: 'Make duplicate delivery idempotent', currentState: 'Constraint implemented', confidence: 'high', doneDefinition: ['No duplicate invoice'], completed: ['Added constraint'], notCompleted: ['Add rollback test'], outOfScope: ['Historical cleanup'], nextSteps: ['Add concurrency test'], firstAction: 'Open the migration', rejected: 'Redis lock', reason: 'Expiry races' }, root, runtime);
  await recordFact('decision', 'Use a unique constraint', { cwd: root, clock: runtime, rationale: 'Atomic across workers' });
  const blocker = await recordFact('blocker', 'Need migration approval', root, runtime); const blockerId = String(blocker.data?.blocker_id); await resolveBlocker(blockerId, 'Approved in issue 42', root, runtime);
  await recordFact('blocker', 'Need production window', root, runtime); await executeRecorded({ kind: 'lint', command: [process.execPath, '-e', 'console.log("lint passed")'], cwd: root, clock: runtime });
  const result = await createPacket(root, runtime); assert.equal(result.packet.task.objective, 'Make duplicate delivery idempotent'); assert.deepEqual(result.packet.handoff.completed, ['Added constraint']); assert.deepEqual(result.packet.handoff.not_completed, ['Add rollback test']); assert.equal(result.packet.handoff.decisions[0]?.rationale, 'Atomic across workers'); assert.equal(result.packet.handoff.rejected_attempts[0]?.reason, 'Expiry races'); assert.equal(result.packet.handoff.blockers.length, 1); assert.match(result.packet.handoff.blockers[0] ?? '', /production window/); assert.equal(result.packet.verification.commands[0]?.kind, 'lint'); assert.equal(result.packet.verification.commands[0]?.current_code, true);
  const store = new RepositoryStore(root); assert.match(await store.readText(`packets/${result.directory}/evidence/events.jsonl`), /task.updated/); assert.match(await store.readText(`packets/${result.directory}/evidence/timeline.md`), /blocker.resolved/); assert.equal((await packetFreshness(store, root)).status, 'fresh');
  await recordFact('note', 'Receiver should inspect the migration', root, runtime); assert.equal((await packetFreshness(store, root)).status, 'stale');
});

test('task update rejects incomplete rejected attempts without appending an event', async () => {
  const root = await repo(); const runtime = fixedRuntime(); await startSession('Validation task', root, runtime); const store = new RepositoryStore(root); const before = (await store.events()).length;
  await assert.rejects(updateTask({ rejected: 'Redis lock' }, root, runtime), /supplied together/); assert.equal((await store.events()).length, before);
});

test('verification becomes stale when untracked content changes', async () => {
  const root = await repo(); const runtime = fixedRuntime(); await startSession('Fingerprint task', root, runtime); await writeFile(path.join(root, 'scratch.txt'), 'one'); await executeRecorded({ kind: 'build', command: [process.execPath, '-e', 'process.exit(0)'], cwd: root, clock: runtime }); await writeFile(path.join(root, 'scratch.txt'), 'two'); const packet = await createPacket(root, runtime); assert.equal(packet.packet.verification.commands[0]?.current_code, false); assert.match(packet.qualityText, /successful verification covers the current code state/);
});

test('local resume still rejects a stale Packet', async () => {
  const root = await repo(); const runtime = fixedRuntime(); await startSession('Resume task', root, runtime); await createPacket(root, runtime); await recordFact('note', 'New local context', root, runtime);
  await assert.rejects(loadResumePrompt('claude', undefined, root), /freshness is stale/);
});

test('implicit imported resume fails closed without a latest import pointer', async () => {
  const root = await repo(); const runtime = fixedRuntime(); await startSession('No import task', root, runtime);
  await assert.rejects(loadResumePrompt('claude', true, root), /ENOENT/);
});
