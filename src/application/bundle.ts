import { mkdir, mkdtemp, readFile, readdir, rename, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { ExitCode, RelayError } from '../errors.js';
import { parsePacket, safeIdentifier } from '../domain/schemas.js';
import { normalizeRemote, branch, gitRoot, head, isAncestor, remoteUrl, status } from '../infrastructure/git.js';
import { RepositoryStore } from '../infrastructure/repository-store.js';
import { extractZipSecure, manifestFor, verifyManifest, writeZip, type BundleFile } from '../infrastructure/zip.js';
import { runtime } from '../domain/ids.js';
import { makeEvent } from './session.js';
import { createPacket } from './packet.js';

export interface ExportOptions { cwd?: string; output?: string; force?: boolean; forceReason?: string }
async function packetArtifacts(store: RepositoryStore, packetDir: string): Promise<BundleFile[]> {
  const rootFiles = ['packet.yml', 'summary.md', 'resume.claude.md', 'resume.codex.md', 'resume.opencode.md', 'resume.human.md', 'quality.json', 'redactions.json'];
  const files = await Promise.all(rootFiles.map(async (name) => ({ name, data: Buffer.from(await store.readText(`${packetDir}/${name}`)) })));
  const evidenceRoot = path.join(store.stateDir, packetDir, 'evidence');
  async function walk(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name); if (entry.isDirectory()) await walk(absolute); else if (entry.isFile()) files.push({ name: `evidence/${path.relative(evidenceRoot, absolute).split(path.sep).join('/')}`, data: await readFile(absolute) });
    }
  }
  await walk(evidenceRoot); return files;
}
export async function exportBundle(options: ExportOptions = {}): Promise<string> {
  const root = await gitRoot(options.cwd); const store = new RepositoryStore(root); const result = await createPacket(root); const quality = JSON.parse(await store.readText(`packets/${result.directory}/quality.json`)) as { checks: { severity: string; overridable: boolean; message: string }[] };
  const errors = quality.checks.filter((c) => c.severity === 'error'); const hard = errors.filter((c) => !c.overridable); if (hard.length) throw new RelayError(`Remote handoff is unsafe: ${hard.map((c) => c.message).join(' ')}`, ExitCode.Security);
  if (errors.length && !options.force) throw new RelayError(`Remote handoff is blocked: ${errors.map((c) => c.message).join(' ')} Use --force-reason <reason> only after reviewing the risks.`, ExitCode.Validation);
  if (options.force && !(options.forceReason?.trim())) throw new RelayError('--force requires --force-reason.', ExitCode.Usage);
  const base = `agentrelay-${result.packet.packet_id}`; const output = path.resolve(options.output ?? root, `${base}.zip`); const packetDir = `packets/${result.directory}`; const files = await packetArtifacts(store, packetDir);
  files.push({ name: 'README.md', data: Buffer.from('# AgentRelay Bundle\n\nImport with `relay import <bundle.zip>`, fetch and check out the recorded branch, then run `relay verify`. Bundle commands are instructions only and are never executed automatically.\n') });
  files.push(
    { name: 'code-state/repo.txt', data: Buffer.from(`${result.packet.repo.url ?? ''}\n`) },
    { name: 'code-state/branch.txt', data: Buffer.from(`${result.packet.repo.handoff_branch}\n`) },
    { name: 'code-state/base-commit.txt', data: Buffer.from(`${result.packet.repo.base_commit}\n`) },
    { name: 'code-state/head-commit.txt', data: Buffer.from(`${result.packet.repo.head_commit}\n`) },
    { name: 'code-state/git-status.txt', data: Buffer.from(await store.readText(`${packetDir}/evidence/git-status.txt`)) },
    { name: 'code-state/git-diff.patch', data: Buffer.from(await store.readText(`${packetDir}/evidence/git-diff.patch`)) },
    { name: 'code-state/git-diff-stat.txt', data: Buffer.from(await store.readText(`${packetDir}/evidence/git-diff-stat.txt`)) },
    { name: 'code-state/untracked-files.json', data: Buffer.from(await store.readText(`${packetDir}/evidence/untracked-files.json`)) },
  );
  if (options.force) files.push({ name: 'override.json', data: Buffer.from(`${JSON.stringify({ reason: options.forceReason, at: new Date().toISOString() }, null, 2)}\n`) }); const manifest = await manifestFor(files); files.push({ name: 'manifest.json', data: Buffer.from(manifest) }); const temp = `${output}.tmp-${process.pid}`; await writeZip(temp, files); await rename(temp, output); const session = await store.session(); await store.appendJson(`sessions/${session.id}/events.jsonl`, makeEvent(session, 'bundle.exported', `Exported ${path.basename(output)}`, undefined, { packet_id: result.packet.packet_id, output: path.basename(output) }, runtime)); return output;
}
export async function importBundle(zip: string, cwd = process.cwd()): Promise<string> {
  const root = await gitRoot(cwd); const store = new RepositoryStore(root); await store.ensureEnabled(); const temp = await mkdtemp(path.join(os.tmpdir(), 'agentrelay-import-'));
  try { await extractZipSecure(path.resolve(zip), temp); await verifyManifest(temp); const packet = parsePacket(parseYaml(await readFile(path.join(temp, 'packet.yml'), 'utf8'))); const destination = path.join(store.stateDir, 'imports', packet.packet_id); try { await readFile(path.join(destination, 'packet.yml')); throw new RelayError(`Bundle ${packet.packet_id} is already imported.`, ExitCode.State); } catch (error) { if (error instanceof RelayError) throw error; } await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 }); await rename(temp, destination); const session = await store.session(); await store.appendJson(`sessions/${session.id}/events.jsonl`, makeEvent(session, 'bundle.imported', `Imported ${packet.packet_id}`, undefined, { packet_id: packet.packet_id }, runtime)); return packet.packet_id; } catch (error) { await rm(temp, { recursive: true, force: true }); throw error; }
}
export async function verifyCurrent(cwd = process.cwd(), importId?: string): Promise<{ ok: boolean; messages: string[] }> {
  const root = await gitRoot(cwd); const store = new RepositoryStore(root); await store.ensureEnabled(); let packet; if (importId) packet = parsePacket(parseYaml(await readFile(path.join(store.stateDir, 'imports', safeIdentifier(importId, 'import id'), 'packet.yml'), 'utf8'))); else packet = (await store.latestPacket()).packet;
  const messages: string[] = []; const currentRemote = await remoteUrl(root); if (!currentRemote || !packet.repo.url || normalizeRemote(currentRemote) !== normalizeRemote(packet.repo.url)) messages.push('❌ Repository remote does not match the packet.'); else messages.push('✅ Repository remote matches.'); if (await branch(root) !== packet.repo.handoff_branch) messages.push(`❌ Check out ${packet.repo.handoff_branch}.`); else messages.push('✅ Branch matches.'); if (await head(root) !== packet.repo.head_commit) messages.push(`❌ HEAD must be ${packet.repo.head_commit}.`); else messages.push('✅ HEAD matches.'); if (!await isAncestor(root, packet.repo.base_commit, packet.repo.head_commit)) messages.push(`❌ Base commit ${packet.repo.base_commit} is not an ancestor of the handoff HEAD.`); else messages.push('✅ Base commit is reachable from the handoff HEAD.'); if (await status(root)) messages.push('⚠️ Worktree has local changes.'); else messages.push('✅ Worktree is clean.'); messages.push(`ℹ️ Required Node runtime: ${packet.receiver_setup.required_runtime.node}.`); if (packet.receiver_setup.env.required.length) messages.push(`ℹ️ Required environment names (values were not read): ${packet.receiver_setup.env.required.join(', ')}.`); return { ok: !messages.some((m) => m.startsWith('❌')), messages };
}
