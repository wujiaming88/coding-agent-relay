import { createHash } from 'node:crypto';
import { lstat, readFile, readlink } from 'node:fs/promises';
import path from 'node:path';
import { ExitCode, RelayError } from '../errors.js';
import { runProcess } from './process.js';
import type { ChangedFile } from '../domain/types.js';

async function git(cwd: string, args: string[], allowFailure = false): Promise<string> {
  const result = await runProcess('git', args, { cwd, timeoutMs: 30_000, maxBytes: 20 * 1024 * 1024 });
  if (!allowFailure && result.exitCode !== 0) throw new RelayError(`git ${args[0] ?? ''} failed: ${result.stderr.trim() || 'unknown error'}`, ExitCode.Git);
  return result.exitCode === 0 ? result.stdout.trim() : '';
}
export async function gitRoot(cwd = process.cwd()): Promise<string> {
  const root = await git(cwd, ['rev-parse', '--show-toplevel']);
  if (!root) throw new RelayError('Not inside a Git repository.', ExitCode.Git);
  return path.resolve(root);
}
export async function branch(root: string): Promise<string> { const v = await git(root, ['symbolic-ref', '--short', 'HEAD'], true); if (!v) throw new RelayError('Detached HEAD is not supported.', ExitCode.Git); return v; }
export async function head(root: string): Promise<string> { return git(root, ['rev-parse', 'HEAD']); }
export async function remoteUrl(root: string): Promise<string | undefined> { return (await git(root, ['remote', 'get-url', 'origin'], true)) || undefined; }
export async function baseBranch(root: string): Promise<string> {
  const originHead = await git(root, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], true);
  return originHead.replace(/^origin\//, '') || (await branch(root));
}
export async function mergeBase(root: string, current: string, base: string): Promise<string> {
  return (await git(root, ['merge-base', current, `origin/${base}`], true)) || await head(root);
}
export async function status(root: string): Promise<string> { return git(root, ['status', '--porcelain=v1', '--untracked-files=all']); }
export async function untrackedFiles(root: string): Promise<string[]> {
  const output = await git(root, ['ls-files', '--others', '--exclude-standard', '-z'], true);
  return output ? output.split('\0').filter(Boolean) : [];
}
export async function isPushed(root: string, current: string): Promise<boolean> {
  const upstream = await git(root, ['rev-parse', '--abbrev-ref', `${current}@{upstream}`], true); if (!upstream) return false;
  return (await git(root, ['rev-list', '--count', `${upstream}..HEAD`], true)) === '0' && (await git(root, ['rev-parse', upstream], true)) === await head(root);
}
export async function changedFiles(root: string, base: string): Promise<ChangedFile[]> {
  const output = await git(root, ['diff', '--numstat', `${base}...HEAD`], true);
  const files: ChangedFile[] = output ? output.split('\n').map((line) => { const [a = '0', d = '0', ...parts] = line.split('\t'); return { path: parts.join('\t'), status: 'modified', ...(a !== '-' ? { additions: Number(a) } : {}), ...(d !== '-' ? { deletions: Number(d) } : {}) }; }) : [];
  const worktree = await status(root);
  for (const line of worktree.split('\n').filter(Boolean)) { const file = line.slice(3); if (!files.some((item) => item.path === file)) files.push({ path: file, status: line.slice(0, 2).trim() || 'modified' }); }
  return files;
}
export async function codeState(root: string): Promise<{ head_commit: string; worktree_fingerprint: string }> {
  const currentHead = await head(root); const state = await status(root); const tracked = await git(root, ['diff', '--binary', 'HEAD'], true); const staged = await git(root, ['diff', '--binary', '--cached', 'HEAD'], true); const untracked = await untrackedFiles(root); const hash = createHash('sha256');
  hash.update(currentHead); hash.update('\0'); hash.update(state); hash.update('\0'); hash.update(tracked); hash.update('\0'); hash.update(staged);
  for (const relative of untracked.sort()) {
    hash.update('\0'); hash.update(relative); hash.update('\0'); const absolute = path.join(root, relative);
    try { const file = await lstat(absolute); if (file.isSymbolicLink()) hash.update(`symlink:${await readlink(absolute)}`); else if (file.isFile()) hash.update(await readFile(absolute)); else hash.update(`[${file.isDirectory() ? 'directory' : 'special'}]`); }
    catch (error) { hash.update(`[unreadable:${(error as NodeJS.ErrnoException).code ?? 'error'}]`); }
  }
  return { head_commit: currentHead, worktree_fingerprint: hash.digest('hex') };
}
export async function isAncestor(root: string, ancestor: string, descendant = 'HEAD'): Promise<boolean> { return (await git(root, ['merge-base', ancestor, descendant], true)) === ancestor; }
export async function evidence(root: string, base: string): Promise<Record<string, string>> {
  return {
    'git-status.txt': `${await status(root)}\n`,
    'git-diff.patch': `${await git(root, ['diff', '--binary', `${base}...HEAD`], true)}\n${await git(root, ['diff', '--binary'], true)}\n`,
    'git-diff-stat.txt': `${await git(root, ['diff', '--stat', `${base}...HEAD`], true)}\n`,
    'git-log.txt': `${await git(root, ['log', '--oneline', '--decorate', '-20'], true)}\n`,
  };
}
export function normalizeRemote(url: string): string { return url.trim().replace(/^git@([^:]+):/, 'https://$1/').replace(/^ssh:\/\/git@/, 'https://').replace(/\.git$/, '').replace(/\/$/, '').toLowerCase(); }
