import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import yauzl from 'yauzl';
import yazl from 'yazl';
import { ExitCode, RelayError } from '../errors.js';

export interface BundleFile { name: string; data: Buffer }
export function checksum(data: Buffer): string { return createHash('sha256').update(data).digest('hex'); }
export async function writeZip(output: string, files: BundleFile[]): Promise<void> {
  const zip = new yazl.ZipFile(); for (const file of [...files].sort((a, b) => a.name.localeCompare(b.name))) zip.addBuffer(file.data, file.name, { mtime: new Date(0), mode: 0o100600 }); zip.end();
  await mkdir(path.dirname(output), { recursive: true }); await new Promise<void>((resolve, reject) => { const stream = zip.outputStream.pipe(createWriteStream(output, { mode: 0o600 })); stream.on('close', resolve); stream.on('error', reject); });
}
export async function extractZipSecure(zipPath: string, destination: string): Promise<string[]> {
  await mkdir(destination, { recursive: true, mode: 0o700 });
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true }, (openError, zip) => {
      if (openError || !zip) return reject(new RelayError(`Cannot open bundle: ${openError?.message ?? 'unknown ZIP error'}`, ExitCode.Bundle));
      const names = new Set<string>(); const written: string[] = []; let count = 0; let total = 0; let failed = false;
      const fail = (error: Error) => { if (failed) return; failed = true; zip.close(); reject(error); };
      zip.on('entry', (entry) => {
        count += 1; total += entry.uncompressedSize; const name = entry.fileName.replace(/\\/g, '/'); const mode = (entry.externalFileAttributes >>> 16) & 0xffff;
        if (count > 1000 || entry.uncompressedSize > 20 * 1024 * 1024 || total > 100 * 1024 * 1024) return fail(new RelayError('Bundle exceeds safe extraction limits.', ExitCode.Bundle));
        if (!name || name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.split('/').includes('..') || names.has(name)) return fail(new RelayError(`Unsafe or duplicate bundle entry: ${name}`, ExitCode.Bundle));
        if ((mode & 0o170000) === 0o120000) return fail(new RelayError(`Symbolic links are not allowed in bundles: ${name}`, ExitCode.Bundle)); names.add(name);
        if (name.endsWith('/')) { mkdir(path.join(destination, name), { recursive: true }).then(() => zip.readEntry(), fail); return; }
        zip.openReadStream(entry, async (streamError, stream) => { if (streamError || !stream) return fail(new RelayError(`Cannot read ${name}: ${streamError?.message ?? 'unknown error'}`, ExitCode.Bundle)); try { const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); const target = path.resolve(destination, name); if (!target.startsWith(`${path.resolve(destination)}${path.sep}`)) return fail(new RelayError(`Unsafe extraction path: ${name}`, ExitCode.Bundle)); await mkdir(path.dirname(target), { recursive: true, mode: 0o700 }); await writeFile(target, Buffer.concat(chunks), { mode: 0o600, flag: 'wx' }); written.push(name); zip.readEntry(); } catch (error) { fail(error instanceof Error ? error : new Error(String(error))); } });
      });
      zip.on('end', () => { if (!failed) resolve(written); }); zip.on('error', (error) => fail(new RelayError(`Unsafe or invalid bundle: ${error.message}`, ExitCode.Bundle))); zip.readEntry();
    });
  });
}
export async function manifestFor(files: BundleFile[]): Promise<string> { return `${JSON.stringify({ schema: 'agentrelay.bundle-manifest.v1', files: Object.fromEntries(files.map((f) => [f.name, checksum(f.data)])) }, null, 2)}\n`; }
export async function verifyManifest(root: string): Promise<void> {
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8')) as { schema?: unknown; files?: unknown }; if (manifest.schema !== 'agentrelay.bundle-manifest.v1' || !manifest.files || typeof manifest.files !== 'object') throw new RelayError('Invalid bundle manifest.', ExitCode.Bundle);
  for (const [name, expected] of Object.entries(manifest.files as Record<string, unknown>)) {
    if (typeof expected !== 'string' || !name || name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.split('/').includes('..')) throw new RelayError('Invalid checksum entry.', ExitCode.Bundle);
    const target = path.resolve(root, name); if (!target.startsWith(`${path.resolve(root)}${path.sep}`)) throw new RelayError(`Unsafe manifest path: ${name}`, ExitCode.Bundle);
    const data = await readFile(target); if (checksum(data) !== expected) throw new RelayError(`Bundle checksum mismatch: ${name}`, ExitCode.Bundle);
  }
}
