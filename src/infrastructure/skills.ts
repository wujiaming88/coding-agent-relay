import { access, copyFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';

export type SkillTarget = 'claude' | 'codex' | 'opencode';
export interface SkillResult { target: SkillTarget; status: 'installed' | 'not-detected' | 'failed'; path?: string; message?: string }
function targetDirectory(target: SkillTarget, home: string): string {
  const override = process.env[`AGENTRELAY_${target.toUpperCase()}_SKILLS_DIR`]; if (override) return override;
  if (target === 'claude') return path.join(home, '.claude', 'skills'); if (target === 'codex') return path.join(home, '.codex', 'skills'); return path.join(home, '.config', 'opencode', 'skills');
}
export async function installSkills(sourceRoot: string, targets: SkillTarget[] = ['claude', 'codex', 'opencode'], home = process.env.HOME ?? ''): Promise<SkillResult[]> {
  const source = path.join(sourceRoot, 'skills', 'agentrelay', 'SKILL.md'); await readFile(source, 'utf8'); const results: SkillResult[] = [];
  for (const target of targets) { const root = targetDirectory(target, home); try { if (!process.env[`AGENTRELAY_${target.toUpperCase()}_SKILLS_DIR`]) await access(path.dirname(root), constants.F_OK); const destination = path.join(root, 'agentrelay'); await mkdir(destination, { recursive: true, mode: 0o700 }); await copyFile(source, path.join(destination, 'SKILL.md')); results.push({ target, status: 'installed', path: destination }); } catch (error) { const code = (error as NodeJS.ErrnoException).code; results.push(code === 'ENOENT' ? { target, status: 'not-detected' } : { target, status: 'failed', message: error instanceof Error ? error.message : String(error) }); } }
  return results;
}
