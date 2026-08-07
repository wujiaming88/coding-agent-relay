import { createHash } from 'node:crypto';
import type { RedactionFinding } from './types.js';

const RULES: { kind: string; severity: 'warning' | 'error'; pattern: RegExp }[] = [
  { kind: 'private-key', severity: 'error', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { kind: 'github-token', severity: 'error', pattern: /\b(?:gh[opsu]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { kind: 'aws-access-key', severity: 'error', pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { kind: 'api-secret', severity: 'error', pattern: /\b(?:sk_live_|sk_test_|sk-ant-)[A-Za-z0-9_-]{16,}\b/g },
  { kind: 'credential-assignment', severity: 'warning', pattern: /\b(?:password|passwd|api[_-]?key|secret|token)\s*[:=]\s*['"]?[^\s'"]{8,}/gi },
  { kind: 'url-credentials', severity: 'error', pattern: /https?:\/\/[^\s/:]+:[^\s/@]+@/gi },
];
function fingerprint(value: string): string { return createHash('sha256').update(value).digest('hex').slice(0, 12); }
export function scanText(source: string, text: string, ignore: string[] = []): RedactionFinding[] {
  const findings: RedactionFinding[] = [];
  for (const rule of RULES) for (const match of text.matchAll(rule.pattern)) { const value = match[0]; if (rule.kind !== 'private-key' && ignore.some((entry) => value.includes(entry))) continue; const line = text.slice(0, match.index ?? 0).split('\n').length; findings.push({ source, line, kind: rule.kind, fingerprint: fingerprint(value), severity: rule.severity }); }
  return findings;
}
export function redactText(text: string): string { let result = text; for (const rule of RULES) result = result.replace(rule.pattern, `[REDACTED:${rule.kind}]`); return result; }
