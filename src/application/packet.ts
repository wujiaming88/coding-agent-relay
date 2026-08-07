import path from 'node:path';
import { PACKET_SCHEMA, RESUME_TARGETS } from '../domain/types.js';
import type { CommandRecord, RedactionFinding, RedactionReport, RelayPacket, ResumeTarget } from '../domain/types.js';
import { runtime, timestampId, type Runtime } from '../domain/ids.js';
import { buildQuality, renderQuality } from '../domain/quality.js';
import { renderResume, renderSummary } from '../domain/render.js';
import { meaningfulEvents, reduceSession, renderTimeline } from '../domain/session-state.js';
import { scanText } from '../domain/secrets.js';
import { baseBranch, branch, changedFiles, codeState, evidence, isPushed, mergeBase, remoteUrl, status, untrackedFiles } from '../infrastructure/git.js';
import { RepositoryStore } from '../infrastructure/repository-store.js';
import { gitRoot } from '../infrastructure/git.js';
import { makeEvent } from './session.js';

export interface PacketResult { packet: RelayPacket; directory: string; summary: string; resumes: Record<ResumeTarget, string>; qualityText: string }
async function optionalText(store: RepositoryStore, relative: string): Promise<string> { try { return await store.readText(relative); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''; throw error; } }
async function records(store: RepositoryStore, relative: string): Promise<CommandRecord[]> { const text = await optionalText(store, relative); return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as CommandRecord); }
const markdown = (items: string[]): string => items.length ? `${items.map((item) => `- ${item}`).join('\n')}\n` : '';
const toPacketLog = (relative: string): string => relative.replace(/^sessions\/[^/]+\/artifacts\/logs\//, 'evidence/logs/');
export async function createPacket(cwd = process.cwd(), clock: Runtime = runtime): Promise<PacketResult> {
  const root = await gitRoot(cwd); const store = new RepositoryStore(root); const config = await store.config(); const session = await store.session(); const events = await store.events(); const meaningful = meaningfulEvents(events); const taskState = reduceSession(session, events); const now = clock.now(); const current = await branch(root); const base = await baseBranch(root); const baseCommit = await mergeBase(root, current, base); const currentState = await codeState(root); const worktreeStatus = await status(root); const remote = await remoteUrl(root); const commands = await records(store, `sessions/${config.active_session}/commands.jsonl`);
  const activeBlockers = taskState.blockers.filter((blocker) => !blocker.resolved); const latestFailure = commands.filter((record) => record.exit_code !== 0).at(-1); const firstAction = taskState.firstAction ?? (activeBlockers[0] ? `Resolve blocker: ${activeBlockers[0].text}` : latestFailure ? `Inspect the latest failed verification, then continue: ${latestFailure.command.join(' ')}` : 'Inspect the current git diff and continue the scoped task.');
  const verification = commands.map((record) => ({ kind: record.kind, command: record.command.join(' '), exit_code: record.exit_code, summary: record.summary, finished_at: record.finished_at, current_code: record.code_state?.head_commit === currentState.head_commit && record.code_state?.worktree_fingerprint === currentState.worktree_fingerprint, source_command_id: record.id }));
  const latestVerification = commands.at(-1);
  const packet: RelayPacket = {
    schema: PACKET_SCHEMA, packet_id: timestampId(now, session.title), session_id: session.id, created_at: now.toISOString(), created_by: 'local',
    source: { event_count: meaningful.length, ...(meaningful.at(-1) ? { last_event_id: meaningful.at(-1)!.id } : {}), ...currentState },
    repo: { root_hint: path.basename(root), vcs: 'git', base_branch: base, handoff_branch: current, base_commit: baseCommit, head_commit: currentState.head_commit, dirty: Boolean(worktreeStatus), ...(remote ? { url: remote } : {}) },
    task: { title: session.title, objective: taskState.objective, status: 'in_progress', confidence: taskState.confidence, done_definition: taskState.doneDefinition, out_of_scope: taskState.outOfScope },
    transfer: { mode: 'branch', branch_pushed: await isPushed(root, current), patch_included: false }, worktree: { changed_files: await changedFiles(root, baseCommit) },
    handoff: { current_state: taskState.currentState ?? `Work is in progress on ${current} at ${currentState.head_commit.slice(0, 12)}.`, completed: taskState.completed, not_completed: taskState.notCompleted.length ? taskState.notCompleted : activeBlockers.map((blocker) => blocker.text), decisions: taskState.decisions, rejected_attempts: taskState.rejectedAttempts, blockers: activeBlockers.map((blocker) => `[${blocker.id}] ${blocker.text}`), notes: taskState.notes, next_steps: taskState.nextSteps.length ? taskState.nextSteps : [firstAction], first_action: firstAction },
    verification: { commands: verification, ...(latestVerification ? { next_verification_command: latestVerification.command.join(' ') } : {}) },
    receiver_setup: { commands: ['git fetch origin', `git checkout ${current}`], required_runtime: { node: '>=20' }, env: { required: [], included: false, note: 'Secrets are never included. Use the project environment documentation.' } },
    privacy: { redaction_applied: true, redaction_report: 'redactions.json', contains_secrets: 'no' },
  };
  const gitEvidence = await evidence(root, baseCommit); const changed = packet.worktree.changed_files; const untracked = await untrackedFiles(root); const rawEvents = events.map((event) => JSON.stringify(event)).join('\n');
  const evidenceFiles: Record<string, string> = {
    ...gitEvidence, 'changed-files.json': `${JSON.stringify(changed, null, 2)}\n`, 'commands.jsonl': await optionalText(store, `sessions/${config.active_session}/commands.jsonl`), 'tests.jsonl': await optionalText(store, `sessions/${config.active_session}/tests.jsonl`),
    'events.jsonl': rawEvents ? `${rawEvents}\n` : '', 'timeline.md': renderTimeline(events), 'notes.md': markdown(taskState.notes), 'decisions.md': markdown(taskState.decisions.map((decision) => `${decision.decision}${decision.rationale ? ` — ${decision.rationale}` : ''}`)), 'blockers.md': markdown(taskState.blockers.map((blocker) => `[${blocker.id}] ${blocker.resolved ? 'resolved' : 'active'}: ${blocker.text}${blocker.resolution ? ` — ${blocker.resolution}` : ''}`)),
  };
  const artifactEntries: { path: string; kind: 'log'; command_id: string; size: number }[] = [];
  for (const command of commands) { const content = await optionalText(store, command.log_file); const destination = toPacketLog(command.log_file); evidenceFiles[destination.replace(/^evidence\//, '')] = content; artifactEntries.push({ path: destination, kind: 'log', command_id: command.id, size: Buffer.byteLength(content) }); }
  evidenceFiles['artifacts-manifest.json'] = `${JSON.stringify({ schema: 'agentrelay.artifacts.v1', artifacts: artifactEntries }, null, 2)}\n`;
  const findings: RedactionFinding[] = []; for (const [name, content] of Object.entries(evidenceFiles)) findings.push(...scanText(`evidence/${name}`, content, config.secret_ignore ?? [])); packet.privacy.contains_secrets = findings.length ? 'possible' : 'no';
  const quality = buildQuality(packet, findings, now.toISOString(), worktreeStatus); const redactions: RedactionReport = { schema: 'agentrelay.redactions.v1', created_at: now.toISOString(), findings }; const directory = packet.packet_id;
  await store.writeYaml(`packets/${directory}/packet.yml`, packet); const summary = renderSummary(packet); await store.atomic(`packets/${directory}/summary.md`, summary, 0o600); const resumes = Object.fromEntries(RESUME_TARGETS.map((target) => [target, renderResume(packet, target)])) as Record<ResumeTarget, string>;
  for (const [target, text] of Object.entries(resumes)) await store.atomic(`packets/${directory}/resume.${target}.md`, text, 0o600); await store.atomic(`packets/${directory}/quality.json`, `${JSON.stringify(quality, null, 2)}\n`); await store.atomic(`packets/${directory}/redactions.json`, `${JSON.stringify(redactions, null, 2)}\n`); for (const [name, content] of Object.entries(evidenceFiles)) await store.atomic(`packets/${directory}/evidence/${name}`, content); await store.atomic(`packets/${directory}/evidence/untracked-files.json`, `${JSON.stringify(untracked, null, 2)}\n`);
  await store.atomic(`sessions/${session.id}/latest-packet`, `${directory}\n`); await store.appendJson(`sessions/${session.id}/events.jsonl`, makeEvent(session, 'packet.created', `Created ${packet.packet_id}`, undefined, { packet_id: packet.packet_id }, clock)); return { packet, directory, summary, resumes, qualityText: renderQuality(quality) };
}
