import type { QualityCheck, QualityReport, RedactionFinding, RelayPacket } from './types.js';

export function buildQuality(packet: RelayPacket, findings: RedactionFinding[], now: string, statusText: string): QualityReport {
  const checks: QualityCheck[] = [];
  const add = (category: QualityCheck['category'], code: string, ok: boolean, message: string, severity: 'warning' | 'error' = 'warning', overridable = true) => checks.push({ category, code, severity: ok ? 'pass' : severity, message, overridable: ok || overridable });
  add('context', 'goal-exists', Boolean(packet.task.title && packet.task.objective), 'Task goal exists.', 'error', false);
  add('context', 'current-state', Boolean(packet.handoff.current_state), 'Current state exists.');
  add('context', 'next-step', Boolean(packet.handoff.first_action), 'First action exists.');
  add('context', 'decisions', packet.handoff.decisions.length > 0, 'At least one decision is recorded.');
  add('context', 'out-of-scope', packet.task.out_of_scope.length > 0, 'Out-of-scope items are recorded.');
  add('context', 'rejected-attempts', packet.handoff.rejected_attempts.length > 0, 'Rejected attempts are recorded.');
  add('code_state', 'branch', Boolean(packet.repo.handoff_branch), 'Git branch is recorded.', 'error', false);
  add('code_state', 'remote', Boolean(packet.repo.url), 'Git origin remote is recorded.', 'error', false);
  add('code_state', 'branch-pushed', packet.transfer.branch_pushed, 'Branch HEAD is pushed to its upstream.', 'error');
  add('code_state', 'clean-worktree', !statusText, 'Worktree is clean so remote branch reproduces the handoff.', 'error');
  add('verification', 'verification-recorded', packet.verification.commands.length > 0, 'A verification command is recorded.');
  add('verification', 'last-verification-passed', packet.verification.commands.at(-1)?.exit_code === 0, 'Latest verification command passed.');
  add('verification', 'current-code-verified', packet.verification.commands.some((command) => command.exit_code === 0 && command.current_code !== false), 'A successful verification covers the current code state.');
  add('security', 'secret-scan', findings.length === 0, findings.length ? `${findings.length} possible secret(s) found.` : 'Secret scan passed.', findings.some((f) => f.severity === 'error') ? 'error' : 'warning', false);
  return { schema: 'agentrelay.quality.v1', created_at: now, checks, errors: checks.filter((c) => c.severity === 'error').length, warnings: checks.filter((c) => c.severity === 'warning').length };
}
export function renderQuality(report: QualityReport): string {
  const symbol = { pass: '✅', warning: '⚠️', error: '❌' } as const;
  return ['Relay Quality Check', '', ...report.checks.map((check) => `${symbol[check.severity]} [${check.category}] ${check.message}`), '', `${report.errors} error(s), ${report.warnings} warning(s)`].join('\n');
}
