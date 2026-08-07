import { spawn } from 'node:child_process';

const candidates = process.platform === 'darwin' ? [['pbcopy', []] as const] : [['wl-copy', []] as const, ['xclip', ['-selection', 'clipboard']] as const, ['xsel', ['--clipboard', '--input']] as const];
export async function copyToClipboard(text: string): Promise<boolean> {
  for (const [command, args] of candidates) { const copied = await new Promise<boolean>((resolve) => { const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'] }); const timer = setTimeout(() => { child.kill(); resolve(false); }, 3_000); child.on('error', () => { clearTimeout(timer); resolve(false); }); child.on('close', (code) => { clearTimeout(timer); resolve(code === 0); }); child.stdin.end(text); }); if (copied) return true; }
  return false;
}
