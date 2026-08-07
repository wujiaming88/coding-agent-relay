import path from 'node:path';
import { PACKET_SCHEMA, RESUME_TARGETS } from '../domain/types.js';
import type { CommandRecord, RedactionFinding, RedactionReport, RelayPacket, ResumeTarget } from '../domain/types.js';
import { runtime, timestampId, type Runtime } from '../domain/ids.js';
import { buildQuality, renderQuality } from '../domain/quality.js';
import { renderResume, renderSummary } from '../domain/render.js';
import { scanText } from '../domain/secrets.js';
import { baseBranch, branch, changedFiles, evidence, head, isPushed, mergeBase, remoteUrl, status } from '../infrastructure/git.js';
import { RepositoryStore } from '../infrastructure/repository-store.js';
import { gitRoot } from '../infrastructure/git.js';
import { makeEvent } from './session.js';

export interface PacketResult { packet: RelayPacket; directory: string; summary: string; resumes: Record<ResumeTarget, string>; qualityText: string }
async function records(store: RepositoryStore, relative: string): Promise<CommandRecord[]> { try { return (await store.readText(relative)).split('\n').filter(Boolean).map((line) => JSON.parse(line) as CommandRecord); } catch { return []; } }
export async function createPacket(cwd = process.cwd(), clock: Runtime = runtime): Promise<PacketResult> {
  const root = await gitRoot(cwd); const store = new RepositoryStore(root); const config = await store.config(); const session = await store.session(); const events = await store.events(); const now = clock.now(); const current = await branch(root); const base = await baseBranch(root); const baseCommit = await mergeBase(root, current, base); const currentHead = await head(root); const worktreeStatus = await status(root); const remote = await remoteUrl(root); const commands = await records(store, `sessions/${config.active_session}/commands.jsonl`); const tests = commands.filter((record) => record.kind === 'test');
  const notes = events.filter((e) => e.kind === 'note.added').map((e) => e.body ?? e.summary); const decisions = events.filter((e) => e.kind === 'decision.recorded').map((e) => ({ decision: e.body ?? e.summary })); const blockers = events.filter((e) => e.kind === 'blocker.recorded').map((e) => e.body ?? e.summary);
  const rejected = notes.filter((n) => /放弃|失败|reject|abandon|did not work/i.test(n)).map((n) => ({ attempt: n, reason: 'See recorded note.' })); const ordinaryNotes = notes.filter((n) => !rejected.some((r) => r.attempt === n)); const firstAction = blockers[0] ? `Resolve blocker: ${blockers[0]}` : tests.at(-1)?.exit_code !== 0 ? `Inspect the latest failed verification, then continue: ${tests.at(-1)?.command.join(' ') ?? ''}` : 'Inspect the current git diff and continue the scoped task.';
  const packet: RelayPacket = {
    schema: PACKET_SCHEMA, packet_id: timestampId(now, session.title), session_id: session.id, created_at: now.toISOString(), created_by: 'local',
    repo: { root_hint: path.basename(root), vcs: 'git', base_branch: base, handoff_branch: current, base_commit: baseCommit, head_commit: currentHead, dirty: Boolean(worktreeStatus), ...(remote ? { url: remote } : {}) },
    task: { title: session.title, objective: session.title, status: 'in_progress', confidence: 'medium', done_definition: [], out_of_scope: [] },
    transfer: { mode: 'branch', branch_pushed: await isPushed(root, current), patch_included: false }, worktree: { changed_files: await changedFiles(root, baseCommit) },
    handoff: { current_state: `Work is in progress on ${current} at ${currentHead.slice(0, 12)}.`, completed: [], not_completed: blockers, decisions, rejected_attempts: rejected, blockers, notes: ordinaryNotes, next_steps: blockers.length ? blockers.map((b) => `Resolve: ${b}`) : [firstAction], first_action: firstAction },
    verification: { commands: tests.map((r) => ({ command: r.command.join(' '), exit_code: r.exit_code, summary: r.summary, finished_at: r.finished_at })), ...(tests.at(-1) ? { next_verification_command: tests.at(-1)!.command.join(' ') } : {}) },
    receiver_setup: { commands: ['git fetch origin', `git checkout ${current}`], required_runtime: { node: '>=20' }, env: { required: [], included: false, note: 'Secrets are never included. Use the project environment documentation.' } },
    privacy: { redaction_applied: true, redaction_report: 'redactions.json', contains_secrets: 'no' },
  };
  const gitEvidence = await evidence(root, baseCommit); const findings: RedactionFinding[] = []; for (const [name, content] of Object.entries(gitEvidence)) findings.push(...scanText(`evidence/${name}`, content, config.secret_ignore ?? [])); for (const event of events) findings.push(...scanText('events.jsonl', JSON.stringify(event), config.secret_ignore ?? [])); packet.privacy.contains_secrets = findings.length ? 'possible' : 'no';
  const quality = buildQuality(packet, findings, now.toISOString(), worktreeStatus); const redactions: RedactionReport = { schema: 'agentrelay.redactions.v1', created_at: now.toISOString(), findings }; const directory = packet.packet_id;
  await store.writeYaml(`packets/${directory}/packet.yml`, packet); const summary = renderSummary(packet); await store.atomic(`packets/${directory}/summary.md`, summary, 0o600); const resumes = Object.fromEntries(RESUME_TARGETS.map((target) => [target, renderResume(packet, target)])) as Record<ResumeTarget, string>;
  for (const [target, text] of Object.entries(resumes)) await store.atomic(`packets/${directory}/resume.${target}.md`, text, 0o600); await store.atomic(`packets/${directory}/quality.json`, `${JSON.stringify(quality, null, 2)}\n`); await store.atomic(`packets/${directory}/redactions.json`, `${JSON.stringify(redactions, null, 2)}\n`); for (const [name, content] of Object.entries(gitEvidence)) await store.atomic(`packets/${directory}/evidence/${name}`, content);
  await store.atomic(`sessions/${session.id}/latest-packet`, `${directory}\n`); await store.appendJson(`sessions/${session.id}/events.jsonl`, makeEvent(session, 'packet.created', `Created ${packet.packet_id}`, undefined, { packet_id: packet.packet_id }, clock)); return { packet, directory, summary, resumes, qualityText: renderQuality(quality) };
}
