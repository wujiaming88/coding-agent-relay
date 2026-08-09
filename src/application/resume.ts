import { RelayError } from '../errors.js';
import { RESUME_TARGETS } from '../domain/types.js';
import type { ResumeTarget } from '../domain/types.js';
import { gitRoot } from '../infrastructure/git.js';
import { RepositoryStore } from '../infrastructure/repository-store.js';
import { packetFreshness } from './freshness.js';

export interface ResumePrompt {
  text: string;
  relativePath: string;
  imported: boolean;
}

export async function loadResumePrompt(target: ResumeTarget, importId?: string | true, cwd = process.cwd()): Promise<ResumePrompt> {
  if (!RESUME_TARGETS.includes(target)) throw new RelayError('Invalid target.');
  const root = await gitRoot(cwd); const store = new RepositoryStore(root);
  if (importId !== undefined) {
    const imported = await store.importedPacket(typeof importId === 'string' ? importId : undefined); const relativePath = `imports/${imported.directory}/resume.${target}.md`;
    return { text: await store.readText(relativePath), relativePath, imported: true };
  }
  const latest = await store.latestPacket(); const freshness = await packetFreshness(store, root);
  if (freshness.status !== 'fresh') throw new RelayError(`Latest Packet freshness is ${freshness.status}: ${freshness.reasons.join(' ')} Run relay create --to ${target} to refresh it.`);
  const relativePath = `packets/${latest.directory}/resume.${target}.md`;
  return { text: await store.readText(relativePath), relativePath, imported: false };
}
