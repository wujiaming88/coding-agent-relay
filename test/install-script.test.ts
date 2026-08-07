import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runProcess } from '../src/infrastructure/process.js';

const project = path.resolve(process.cwd());
const installer = path.join(project, 'scripts', 'install.sh');

async function executable(file: string, content: string): Promise<void> {
  await writeFile(file, `#!/bin/sh\n${content}\n`); await chmod(file, 0o755);
}

async function fixture(): Promise<{ root: string; bin: string; env: NodeJS.ProcessEnv; log: string }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'relay-installer-test-')); const bin = path.join(root, 'bin'); const prefix = path.join(root, 'prefix'); const source = path.join(root, 'source'); const log = path.join(root, 'commands.log');
  await runProcess('mkdir', ['-p', bin, source], { cwd: root }); await writeFile(path.join(source, 'package.json'), '{}\n'); await writeFile(path.join(source, 'package-lock.json'), '{}\n');
  await executable(path.join(bin, 'uname'), 'printf "%s\\n" "${FAKE_UNAME:-Linux}"');
  await executable(path.join(bin, 'id'), 'printf "%s\\n" "${FAKE_UID:-1000}"');
  await executable(path.join(bin, 'node'), 'if [ "$1" = "-p" ]; then printf "%s\\n" "${FAKE_NODE_MAJOR:-20}"; else printf "v%s.0.0\\n" "${FAKE_NODE_MAJOR:-20}"; fi');
  await executable(path.join(bin, 'npm'), `printf '%s\\n' "$*" >> "${log}"
if [ "$1" = "config" ]; then printf '%s\\n' "${prefix}"; exit 0; fi
if [ "$1" = "pack" ]; then touch "${path.join(root, 'tmp-package-marker')}"; destination=''; previous=''; for arg in "$@"; do if [ "$previous" = '--pack-destination' ]; then destination=$arg; fi; previous=$arg; done; touch "$destination/agentrelay-0.1.0.tgz"; exit 0; fi
if [ "$1" = "install" ]; then install_prefix=''; previous=''; for arg in "$@"; do if [ "$previous" = '--prefix' ]; then install_prefix=$arg; fi; previous=$arg; done; mkdir -p "$install_prefix/bin"; cat > "$install_prefix/bin/relay" <<'RELAY'
#!/bin/sh
if [ "$1" = "--version" ]; then printf '0.1.0\\n'; exit 0; fi
if [ "$1" = "skills" ]; then printf 'skills installed\\n'; exit 0; fi
exit 9
RELAY
chmod +x "$install_prefix/bin/relay"; exit 0; fi
exit 0`);
  return { root, bin, log, env: { PATH: `${bin}:/usr/bin:/bin`, HOME: root, AGENTRELAY_SOURCE_DIR: source, AGENTRELAY_NPM_PREFIX: prefix, TMPDIR: root } };
}

test('installer rejects unsupported systems and old Node before installation', async () => {
  const f = await fixture(); let result = await runProcess('sh', [installer], { cwd: f.root, env: { ...f.env, FAKE_UNAME: 'Windows_NT' } }); assert.notEqual(result.exitCode, 0); assert.match(result.stderr, /unsupported operating system/);
  result = await runProcess('sh', [installer], { cwd: f.root, env: { ...f.env, FAKE_NODE_MAJOR: '18' } }); assert.notEqual(result.exitCode, 0); assert.match(result.stderr, /Node.js 20 or newer/);
});

test('installer refuses root unless the isolated harness override is present', async () => {
  const f = await fixture(); const result = await runProcess('sh', [installer], { cwd: f.root, env: { ...f.env, FAKE_UID: '0' } }); assert.notEqual(result.exitCode, 0); assert.match(result.stderr, /do not run this installer as root/);
});

test('local-source installation builds a package, verifies relay, and installs Skills', async () => {
  const f = await fixture(); const result = await runProcess('sh', [installer], { cwd: f.root, env: { ...f.env, AGENTRELAY_TEST_ALLOW_ROOT: '1' } }); assert.equal(result.exitCode, 0, result.stderr); assert.match(result.stdout, /No repository was activated/); const calls = await readFile(f.log, 'utf8'); assert.match(calls, /ci --ignore-scripts/); assert.match(calls, /run build/); assert.match(calls, /pack --ignore-scripts --pack-destination/); assert.match(calls, /install --global --prefix/); assert.doesNotMatch(calls, /relay start/);
});

test('installer source has explicit supply-chain and privilege boundaries', async () => {
  const script = await readFile(installer, 'utf8'); assert.match(script, /https:\/\/github\.com\/wujiaming88\/coding-agent-relay/); assert.doesNotMatch(script, /\bsudo\b/); assert.doesNotMatch(script, /\beval\b/); assert.doesNotMatch(script, /curl[^\n]*\|[^\n]*(?:sh|bash)/); assert.doesNotMatch(script, /^\s*(?:\$RELAY|relay)\s+start\b/m);
});
