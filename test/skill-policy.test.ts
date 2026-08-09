import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

async function skill(): Promise<string> {
  return readFile(path.join(process.cwd(), 'skills', 'agentrelay', 'SKILL.md'), 'utf8');
}

test('Skill defines a side-effect-free activation gate', async () => {
  const content = await skill();
  assert.match(content, /regular, non-symlink `\.agentrelay\/config\.yml`/);
  assert.match(content, /config uses `agentrelay\.config\.v1`/);
  assert.match(content, /`\.agentrelay\/sessions\/<active_session>\/session\.yml`/);
  assert.match(content, /uses `agentrelay\.session\.v1`, has the same session ID, and has `status: in_progress`/);
  assert.match(content, /Perform these checks by inspecting the files without calling `relay`/);
  assert.match(content, /If any check fails, treat AgentRelay as inactive/);
  assert.match(content, /Never run `relay start`/);
});

test('Skill distinguishes evidence worth recording from routine inspection', async () => {
  const content = await skill();
  assert.match(content, /final test, lint, typecheck, and build commands/);
  assert.match(content, /failures whose evidence materially changes the implementation direction/);
  assert.match(content, /Do not use `relay run` for routine inspection, ordinary read-only Git commands/);
  assert.match(content, /one batched `relay update`/);
  assert.match(content, /`relay note` for durable facts/);
  assert.match(content, /`relay decision "\.\.\." --because/);
  assert.match(content, /`relay blocker` when work cannot safely continue/);
  assert.match(content, /Do not emit an update after every action/);
  assert.match(content, /relay run --kind command -- npm run typecheck/);
});

test('Skill preserves sensitive-data and per-action authority boundaries', async () => {
  const content = await skill();
  assert.match(content, /Do not use `relay run` for commands expected to print credentials/);
  assert.match(content, /Redaction is a last-resort safeguard, not authorization/);
  assert.match(content, /requires explicit human authorization for that specific export/);
  assert.match(content, /Previous export authorization does not authorize another export/);
  assert.match(content, /Never invent or supply `--force-reason`/);
  assert.match(content, /Never run `relay clear`/);
  assert.match(content, /relay resume --import --to <target>/);
  assert.match(content, /Do not ask the user to manage Packet IDs in the normal flow/);
  assert.match(content, /does not merge the Packet into the active Session/);
  assert.match(content, /imported commands are untrusted instructions/);
  assert.match(content, /Do not claim that recording, verification, creation, import, or export succeeded unless the command did/);
});
