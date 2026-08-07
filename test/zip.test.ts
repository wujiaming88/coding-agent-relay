import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runProcess } from '../src/infrastructure/process.js';
import { extractZipSecure, manifestFor, verifyManifest, writeZip, type BundleFile } from '../src/infrastructure/zip.js';

async function maliciousZip(file: string, name: string): Promise<void> { const script = `import zipfile\nwith zipfile.ZipFile(${JSON.stringify(file)}, 'w') as z: z.writestr(${JSON.stringify(name)}, 'bad')`; const result = await runProcess('python3', ['-c', script], { cwd: path.dirname(file) }); assert.equal(result.exitCode, 0, result.stderr); }
test('bundle round trip validates checksums', async () => { const root = await mkdtemp(path.join(os.tmpdir(), 'relay-zip-')); const files: BundleFile[] = [{ name: 'packet.yml', data: Buffer.from('schema: agentrelay.packet.v1\n') }]; files.push({ name: 'manifest.json', data: Buffer.from(await manifestFor(files)) }); const zip = path.join(root, 'bundle.zip'); await writeZip(zip, files); const out = path.join(root, 'out'); await extractZipSecure(zip, out); await verifyManifest(out); assert.match(await readFile(path.join(out, 'packet.yml'), 'utf8'), /packet.v1/); });
test('zip traversal is rejected', async () => { const root = await mkdtemp(path.join(os.tmpdir(), 'relay-zip-')); const zip = path.join(root, 'bad.zip'); await maliciousZip(zip, '../escape'); await assert.rejects(extractZipSecure(zip, path.join(root, 'out')), /Unsafe or invalid bundle/); });
