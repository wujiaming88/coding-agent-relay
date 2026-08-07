import type { RelayPacket, ResumeTarget } from './types.js';

const list = (items: string[], empty = '- None recorded') => items.length ? items.map((item) => `- ${item}`).join('\n') : empty;
export function renderSummary(packet: RelayPacket): string {
  return `# Relay Packet: ${packet.task.title}\n\n## Objective\n${packet.task.objective}\n\n## Current state\n${packet.handoff.current_state}\n\n## Code state\n- Repository: ${packet.repo.url ?? 'No origin configured'}\n- Branch: \`${packet.repo.handoff_branch}\`\n- Head: \`${packet.repo.head_commit}\`\n- Dirty: ${packet.repo.dirty ? 'yes' : 'no'}\n\n## Decisions\n${list(packet.handoff.decisions.map((d) => `${d.decision}${d.rationale ? ` — ${d.rationale}` : ''}`))}\n\n## Notes\n${list(packet.handoff.notes)}\n\n## Rejected attempts\n${list(packet.handoff.rejected_attempts.map((a) => `${a.attempt} — ${a.reason}`))}\n\n## Blockers\n${list(packet.handoff.blockers)}\n\n## Verification\n${list(packet.verification.commands.map((c) => `\`${c.command}\` → exit ${c.exit_code}: ${c.summary}`))}\n\n## First action\n${packet.handoff.first_action}\n\n## Next steps\n${list(packet.handoff.next_steps)}\n`;
}
export function renderResume(packet: RelayPacket, target: ResumeTarget): string {
  const audience = target === 'human' ? 'You are receiving an in-progress engineering task.' : `You are the ${target} coding agent taking over an in-progress task.`;
  return `${audience}\n\nTreat the facts below as the handoff source of truth. Inspect the current diff before editing. Do not repeat rejected attempts, broaden scope, expose secrets, commit, push, or export without explicit human authorization.\n\n${renderSummary(packet)}\n## Receiver setup\n${list(packet.receiver_setup.commands.map((c) => `\`${c}\``))}\n\nBegin with: **${packet.handoff.first_action}**\nAfter changing code, run: **${packet.verification.next_verification_command ?? 'the most relevant focused verification'}**\n`;
}
