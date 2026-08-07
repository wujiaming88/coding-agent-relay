import { spawn } from 'node:child_process';
import { ExitCode, RelayError } from '../errors.js';

export interface ProcessResult { stdout: string; stderr: string; exitCode: number; signal?: NodeJS.Signals }
export interface RunOptions { cwd: string; timeoutMs?: number; maxBytes?: number; env?: NodeJS.ProcessEnv; inherit?: boolean; onChunk?: (stream: 'stdout' | 'stderr', chunk: Buffer) => void }

export function runProcess(command: string, args: string[], options: RunOptions): Promise<ProcessResult> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const maxBytes = options.maxBytes ?? 10 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd, env: options.env ?? process.env, stdio: ['inherit', 'pipe', 'pipe'], shell: false });
    let stdout = ''; let stderr = ''; let bytes = 0; let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 1_000).unref(); }, timeoutMs);
    const collect = (stream: 'stdout' | 'stderr', chunk: Buffer) => {
      bytes += chunk.length;
      if (options.inherit) (stream === 'stdout' ? process.stdout : process.stderr).write(chunk);
      options.onChunk?.(stream, chunk);
      if (bytes <= maxBytes) {
        if (stream === 'stdout') stdout += chunk.toString();
        else stderr += chunk.toString();
      }
    };
    child.stdout.on('data', (chunk: Buffer) => collect('stdout', chunk));
    child.stderr.on('data', (chunk: Buffer) => collect('stderr', chunk));
    child.on('error', (error) => { clearTimeout(timer); reject(new RelayError(`Failed to run ${command}: ${error.message}`, ExitCode.General)); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (timedOut) return reject(new RelayError(`${command} timed out after ${timeoutMs}ms.`, ExitCode.General));
      if (bytes > maxBytes) stderr += `\n[output truncated at ${maxBytes} bytes]`;
      const result: ProcessResult = { stdout, stderr, exitCode: code ?? 128 };
      if (signal) result.signal = signal;
      resolve(result);
    });
  });
}
