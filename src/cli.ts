#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command, Option } from '@commander-js/extra-typings';
import { RelayError } from './errors.js';
import { startSession, recordFact, clearSession } from './application/session.js';
import { executeRecorded } from './application/run-command.js';
import { createPacket } from './application/packet.js';
import { exportBundle, importBundle, verifyCurrent } from './application/bundle.js';
import { gitRoot } from './infrastructure/git.js';
import { RepositoryStore } from './infrastructure/repository-store.js';
import { copyToClipboard } from './infrastructure/clipboard.js';
import { installSkills, type SkillTarget } from './infrastructure/skills.js';
import { renderQuality } from './domain/quality.js';
import { RESUME_TARGETS, type ResumeTarget } from './domain/types.js';

const program = new Command().name('relay').description('Portable, evidence-backed handoffs for AI coding work').version('0.1.0').enablePositionalOptions().showHelpAfterError();
program.command('start').argument('<title>').description('Enable this repository and start a Relay Session').action(async (title) => { const session = await startSession(title); console.log(`Started Relay Session ${session.id}\nBranch: ${session.repo.branch}\nAgentRelay is now active in this repository.`); });
for (const kind of ['note', 'decision', 'blocker'] as const) program.command(kind).argument('<text>').description(`Record a ${kind}`).action(async (text) => { const event = await recordFact(kind, text); console.log(`Recorded ${kind}: ${event.summary}`); });
program.command('run').description('Run and record an important command').requiredOption('--kind <kind>', 'test, lint, build, or command').addOption(new Option('--shell <shell>').choices(['bash', 'zsh'])).argument('<command...>').allowUnknownOption(true).passThroughOptions().action(async (command, options) => { if (!['test', 'lint', 'build', 'command'].includes(options.kind)) throw new RelayError('Invalid --kind; use test, lint, build, or command.'); const result = await executeRecorded({ kind: options.kind as 'test' | 'lint' | 'build' | 'command', command, ...(options.shell ? { shell: options.shell as 'bash' | 'zsh' } : {}) }); console.log(`\nRecorded ${result.kind}: ${result.summary}`); if (result.exit_code !== 0) process.exitCode = result.exit_code; });
program.command('create').requiredOption('--to <target>', 'claude, codex, opencode, or human').action(async (options) => { if (!RESUME_TARGETS.includes(options.to as ResumeTarget)) throw new RelayError('Invalid target.'); const result = await createPacket(); console.log(result.qualityText); console.log(`\nCreated .agentrelay/packets/${result.directory}`); console.log(`\n${result.resumes[options.to as keyof typeof result.resumes]}`); });
program.command('resume').requiredOption('--to <target>').option('--copy').action(async (options) => { if (!RESUME_TARGETS.includes(options.to as ResumeTarget)) throw new RelayError('Invalid target.'); const root = await gitRoot(); const store = new RepositoryStore(root); const latest = await store.latestPacket(); const relative = `packets/${latest.directory}/resume.${options.to}.md`; const text = await store.readText(relative); if (options.copy && await copyToClipboard(text)) console.log(`Copied ${options.to} resume prompt to clipboard.`); else { if (options.copy) console.warn('Clipboard unavailable; printing the prompt instead.'); console.log(`Prompt: .agentrelay/${relative}\n\n${text}`); } });
program.command('export').requiredOption('--mode <mode>').requiredOption('--to <recipient>').option('--output <directory>').option('--force-reason <reason>').action(async (options) => { if (options.mode !== 'branch') throw new RelayError('Only --mode branch is supported.'); if (options.to !== 'teammate') throw new RelayError('Only --to teammate is supported.'); const output = await exportBundle({ force: Boolean(options.forceReason), ...(options.output ? { output: options.output } : {}), ...(options.forceReason ? { forceReason: options.forceReason } : {}) }); console.log(`Exported Relay Bundle: ${output}`); });
program.command('import').argument('<bundle>').action(async (bundle) => { const id = await importBundle(bundle); console.log(`Imported Relay Bundle ${id}.\nRun: relay verify --import ${id}`); });
program.command('verify').option('--import <packet-id>').action(async (options) => { const result = await verifyCurrent(process.cwd(), options.import); console.log(result.messages.join('\n')); if (!result.ok) process.exitCode = 5; });
program.command('clear').description('Permanently remove AgentRelay state').action(async () => { await clearSession(); console.log('AgentRelay state removed.'); });
const skills = program.command('skills'); skills.command('install').addOption(new Option('--target <target>').choices(['claude', 'codex', 'opencode', 'all']).default('all')).action(async (options) => { const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'); const targets = options.target === 'all' ? undefined : [options.target as SkillTarget]; const results = await installSkills(root, targets); for (const result of results) console.log(`${result.status === 'installed' ? '✅' : result.status === 'not-detected' ? '−' : '❌'} ${result.target}: ${result.path ?? result.message ?? result.status}`); });
program.command('quality').description('Show latest Packet quality report').action(async () => { const root = await gitRoot(); const store = new RepositoryStore(root); const latest = await store.latestPacket(); console.log(renderQuality(JSON.parse(await store.readText(`packets/${latest.directory}/quality.json`)))); });

try { await program.parseAsync(process.argv); } catch (error) { if (error instanceof RelayError) { console.error(`relay: ${error.message}`); process.exitCode = error.exitCode; } else { console.error(`relay: ${error instanceof Error ? error.message : String(error)}`); process.exitCode = 1; } }
