export const EVENT_SCHEMA = 'agentrelay.event.v1' as const;
export const PACKET_SCHEMA = 'agentrelay.packet.v1' as const;
export const SESSION_SCHEMA = 'agentrelay.session.v1' as const;
export const CONFIG_SCHEMA = 'agentrelay.config.v1' as const;
export const RESUME_TARGETS = ['claude', 'codex', 'opencode', 'human'] as const;
export type ResumeTarget = typeof RESUME_TARGETS[number];
export type Confidence = 'low' | 'medium' | 'high';
export type CommandKind = 'test' | 'lint' | 'build' | 'command';

export type EventKind =
  | 'task.started' | 'task.updated' | 'note.added' | 'decision.recorded'
  | 'blocker.recorded' | 'blocker.resolved'
  | 'command.started' | 'command.finished' | 'test.finished'
  | 'packet.created' | 'packet.validated' | 'bundle.exported' | 'bundle.imported';

export interface TaskUpdateData {
  objective?: string;
  current_state?: string;
  confidence?: Confidence;
  first_action?: string;
  done_definition?: string[];
  completed?: string[];
  not_completed?: string[];
  out_of_scope?: string[];
  next_steps?: string[];
  rejected_attempt?: { attempt: string; reason: string };
}

export interface RelayEvent {
  schema: typeof EVENT_SCHEMA;
  id: string;
  ts: string;
  session_id: string;
  actor: { type: 'human' | 'agent'; name?: string };
  source: 'cli';
  kind: EventKind;
  summary: string;
  body?: string;
  tags?: string[];
  data?: Record<string, unknown>;
}

export interface RelayConfig {
  schema: typeof CONFIG_SCHEMA;
  active_session: string;
  created_at: string;
  secret_ignore?: string[];
}

export interface RelaySession {
  schema: typeof SESSION_SCHEMA;
  id: string;
  title: string;
  created_at: string;
  status: 'in_progress';
  repo: { root_hint: string; branch: string; head_commit: string; remote_url?: string };
}

export interface CodeState {
  head_commit: string;
  worktree_fingerprint: string;
}

export interface CommandRecord {
  id: string;
  started_at: string;
  finished_at: string;
  kind: CommandKind;
  command: string[];
  shell?: string;
  exit_code: number;
  signal?: string;
  duration_ms: number;
  log_file: string;
  summary: string;
  code_state?: CodeState;
}

export interface ChangedFile { path: string; status: string; additions?: number; deletions?: number }
export interface PacketDecision { decision: string; rationale?: string; source_event_id?: string }
export interface PacketCommand {
  kind?: CommandKind;
  command: string;
  exit_code: number;
  summary: string;
  finished_at: string;
  current_code?: boolean;
  source_command_id?: string;
}
export interface PacketSource {
  event_count: number;
  last_event_id?: string;
  head_commit: string;
  worktree_fingerprint: string;
}

export interface RelayPacket {
  schema: typeof PACKET_SCHEMA;
  packet_id: string;
  session_id: string;
  created_at: string;
  created_by: 'local';
  source?: PacketSource;
  repo: {
    url?: string; root_hint: string; vcs: 'git'; base_branch: string;
    handoff_branch: string; base_commit: string; head_commit: string; dirty: boolean;
  };
  task: {
    title: string; objective: string; status: 'in_progress'; confidence: Confidence;
    done_definition: string[]; out_of_scope: string[];
  };
  transfer: { mode: 'branch'; branch_pushed: boolean; patch_included: false };
  worktree: { changed_files: ChangedFile[] };
  handoff: {
    current_state: string; completed: string[]; not_completed: string[];
    decisions: PacketDecision[]; rejected_attempts: { attempt: string; reason: string; source_event_id?: string }[];
    blockers: string[]; notes: string[]; next_steps: string[]; first_action: string;
  };
  verification: { commands: PacketCommand[]; next_verification_command?: string };
  receiver_setup: { commands: string[]; required_runtime: { node: string }; env: { required: string[]; included: false; note: string } };
  privacy: { redaction_applied: boolean; redaction_report: string; contains_secrets: 'no' | 'possible' };
}

export interface SessionState {
  objective: string;
  currentState?: string;
  confidence: Confidence;
  firstAction?: string;
  doneDefinition: string[];
  completed: string[];
  notCompleted: string[];
  outOfScope: string[];
  nextSteps: string[];
  decisions: PacketDecision[];
  rejectedAttempts: { attempt: string; reason: string; source_event_id?: string }[];
  blockers: { id: string; text: string; resolved: boolean; resolution?: string }[];
  notes: string[];
}

export type QualitySeverity = 'pass' | 'warning' | 'error';
export interface QualityCheck { category: 'context' | 'code_state' | 'verification' | 'security'; code: string; severity: QualitySeverity; message: string; overridable: boolean }
export interface QualityReport { schema: 'agentrelay.quality.v1'; created_at: string; checks: QualityCheck[]; errors: number; warnings: number; override?: { reason: string; at: string } }
export interface RedactionFinding { source: string; line: number; kind: string; fingerprint: string; severity: 'warning' | 'error' }
export interface RedactionReport { schema: 'agentrelay.redactions.v1'; created_at: string; findings: RedactionFinding[] }
