import { appendFile, chmod, lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml, stringify as yaml } from 'yaml';
import { ExitCode, RelayError } from '../errors.js';
import { parseConfig, parseEvent, parsePacket, parseSession, safeIdentifier } from '../domain/schemas.js';
import type { RelayConfig, RelayEvent, RelayPacket, RelaySession } from '../domain/types.js';

export class RepositoryStore {
  readonly stateDir: string;
  constructor(readonly root: string) { this.stateDir = path.join(root, '.agentrelay'); }
  private safe(...parts: string[]): string {
    const target = path.resolve(this.stateDir, ...parts); if (target !== this.stateDir && !target.startsWith(`${this.stateDir}${path.sep}`)) throw new RelayError('Unsafe AgentRelay path.', ExitCode.Security); return target;
  }
  async enabled(): Promise<boolean> { try { const s = await lstat(this.safe('config.yml')); return s.isFile() && !s.isSymbolicLink(); } catch { return false; } }
  async ensureEnabled(): Promise<void> { if (!await this.enabled()) throw new RelayError('AgentRelay is not enabled in this repository. Run relay start first.', ExitCode.State); }
  async atomic(relative: string, content: string | Buffer, mode = 0o600): Promise<void> {
    const target = this.safe(relative); await mkdir(path.dirname(target), { recursive: true, mode: 0o700 }); const temp = `${target}.tmp-${process.pid}-${Date.now()}`; await writeFile(temp, content, { mode }); await rename(temp, target); await chmod(target, mode);
  }
  async appendText(relative: string, content: string): Promise<void> { const target = this.safe(relative); await mkdir(path.dirname(target), { recursive: true, mode: 0o700 }); await appendFile(target, content, { mode: 0o600 }); }
  async appendJson(relative: string, value: unknown): Promise<void> { await this.appendText(relative, `${JSON.stringify(value)}\n`); }
  async readText(relative: string): Promise<string> { return readFile(this.safe(relative), 'utf8'); }
  async readYaml(relative: string): Promise<unknown> { return parseYaml(await this.readText(relative)); }
  async writeYaml(relative: string, value: unknown): Promise<void> { await this.atomic(relative, yaml(value, { lineWidth: 100 })); }
  async config(): Promise<RelayConfig> { await this.ensureEnabled(); return parseConfig(await this.readYaml('config.yml')); }
  async session(): Promise<RelaySession> { const c = await this.config(); return parseSession(await this.readYaml(`sessions/${c.active_session}/session.yml`)); }
  async events(): Promise<RelayEvent[]> { const c = await this.config(); try { const lines = (await this.readText(`sessions/${c.active_session}/events.jsonl`)).split('\n').filter(Boolean); return lines.map((line) => parseEvent(JSON.parse(line) as unknown)); } catch (error) { if (error instanceof SyntaxError) throw new RelayError(`Invalid events.jsonl: ${error.message}`, ExitCode.Validation); throw error; } }
  async latestPacket(): Promise<{ packet: RelayPacket; directory: string }> { const c = await this.config(); const latest = (await this.readText(`sessions/${c.active_session}/latest-packet`)).trim(); return { packet: parsePacket(await this.readYaml(`packets/${latest}/packet.yml`)), directory: latest }; }
  async importedPacket(idInput?: string): Promise<{ packet: RelayPacket; directory: string }> { const id = idInput?.trim() || (await this.readText('latest-import')).trim(); const directory = safeIdentifier(id, 'import id'); const packet = parsePacket(await this.readYaml(`imports/${directory}/packet.yml`)); if (packet.packet_id !== directory) throw new RelayError(`Imported Packet ID ${packet.packet_id} does not match directory ${directory}.`, ExitCode.Validation); return { packet, directory }; }
  async clear(): Promise<void> { const state = await lstat(this.stateDir); if (state.isSymbolicLink() || !state.isDirectory()) throw new RelayError('Refusing to clear an unsafe .agentrelay path.', ExitCode.Security); await rm(this.stateDir, { recursive: true }); }
}
