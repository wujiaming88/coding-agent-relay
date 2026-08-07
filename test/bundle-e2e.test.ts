import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runProcess } from '../src/infrastructure/process.js';
import { startSession, recordFact } from '../src/application/session.js';
import { executeRecorded } from '../src/application/run-command.js';
import { exportBundle, importBundle, verifyCurrent } from '../src/application/bundle.js';
import { extractZipSecure } from '../src/infrastructure/zip.js';

async function run(cwd: string, command: string, args: string[]) { const result = await runProcess(command, args, { cwd }); assert.equal(result.exitCode, 0, result.stderr); return result.stdout.trim(); }
async function git(cwd: string, ...args: string[]) { return run(cwd, 'git', args); }

test('Branch Mode exports complete evidence and verifies in a second clone', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'relay-e2e-')); const remote = path.join(root, 'remote.git'); const sender = path.join(root, 'sender'); const receiver = path.join(root, 'receiver');
  await run(root, 'git', ['init', '--bare', '--initial-branch=main', remote]); await git(root, 'clone', remote, sender); await git(sender, 'config', 'user.email', 'test@example.invalid'); await git(sender, 'config', 'user.name', 'Test'); await writeFile(path.join(sender, 'README.md'), '# fixture\n'); await git(sender, 'add', '.'); await git(sender, 'commit', '-m', 'initial'); await git(sender, 'push', '-u', 'origin', 'main'); await git(sender, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  await startSession('Complete branch handoff', sender); await recordFact('note', 'A failed approach was abandoned', sender); await recordFact('decision', 'Keep the implementation scoped', sender); await recordFact('blocker', 'Confirm receiver environment', sender); await executeRecorded({ kind: 'test', command: [process.execPath, '-e', 'console.log("branch e2e passed")'], cwd: sender });
  await git(sender, 'add', '.gitignore', '.agentrelay/config.yml', '.agentrelay/README.md'); await git(sender, 'commit', '-m', 'enable relay'); await git(sender, 'push'); const bundle = await exportBundle({ cwd: sender, output: root });
  const unpacked = path.join(root, 'unpacked'); const entries = await extractZipSecure(bundle, unpacked); const required = ['packet.yml', 'summary.md', 'resume.claude.md', 'resume.codex.md', 'resume.opencode.md', 'resume.human.md', 'quality.json', 'redactions.json', 'code-state/repo.txt', 'code-state/branch.txt', 'code-state/base-commit.txt', 'code-state/head-commit.txt', 'code-state/git-status.txt', 'code-state/git-diff.patch', 'code-state/git-diff-stat.txt', 'code-state/untracked-files.json', 'evidence/commands.jsonl', 'evidence/tests.jsonl', 'evidence/events.jsonl', 'evidence/timeline.md', 'evidence/notes.md', 'evidence/decisions.md', 'evidence/blockers.md', 'evidence/changed-files.json', 'evidence/artifacts-manifest.json', 'manifest.json']; for (const name of required) assert.ok(entries.includes(name), `missing ${name}`); assert.ok(entries.some((name) => name.startsWith('evidence/logs/'))); assert.match(await readFile(path.join(unpacked, 'evidence', 'commands.jsonl'), 'utf8'), /branch e2e passed/);
  await git(root, 'clone', remote, receiver); await git(receiver, 'config', 'user.email', 'test@example.invalid'); await git(receiver, 'config', 'user.name', 'Test'); await git(receiver, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'); await startSession('Receive complete handoff', receiver); const packetId = await importBundle(bundle, receiver); const verification = await verifyCurrent(receiver, packetId); assert.equal(verification.ok, true, verification.messages.join('\n')); assert.ok((await readdir(path.join(receiver, '.agentrelay', 'imports', packetId))).includes('evidence'));
});
