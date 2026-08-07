#!/usr/bin/env node
import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'skills', 'agentrelay', 'SKILL.md');
const candidates = [
  ['Claude Code', process.env.AGENTRELAY_CLAUDE_SKILLS_DIR || path.join(os.homedir(), '.claude', 'skills')],
  ['Codex', process.env.AGENTRELAY_CODEX_SKILLS_DIR || path.join(os.homedir(), '.codex', 'skills')],
  ['OpenCode', process.env.AGENTRELAY_OPENCODE_SKILLS_DIR || path.join(os.homedir(), '.config', 'opencode', 'skills')],
];
for (const [name, directory] of candidates) {
  if (!existsSync(path.dirname(directory))) { console.log(`AgentRelay Skill: ${name} not detected`); continue; }
  try { const destination = path.join(directory, 'agentrelay'); mkdirSync(destination, { recursive: true, mode: 0o700 }); copyFileSync(source, path.join(destination, 'SKILL.md')); console.log(`AgentRelay Skill: ${name} installed to ${destination}`); } catch (error) { console.warn(`AgentRelay Skill: ${name} installation failed: ${error.message}`); }
}
