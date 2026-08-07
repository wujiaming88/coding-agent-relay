import type { RelayEvent, RelaySession, SessionState, TaskUpdateData } from './types.js';

function appendUnique(target: string[], additions: string[] | undefined): void {
  for (const item of additions ?? []) if (!target.includes(item)) target.push(item);
}

function eventData(event: RelayEvent): Record<string, unknown> {
  return event.data ?? {};
}

export function reduceSession(session: RelaySession, events: RelayEvent[]): SessionState {
  const state: SessionState = {
    objective: session.title,
    confidence: 'medium',
    doneDefinition: [],
    completed: [],
    notCompleted: [],
    outOfScope: [],
    nextSteps: [],
    decisions: [],
    rejectedAttempts: [],
    blockers: [],
    notes: [],
  };

  for (const event of events) {
    const data = eventData(event);
    if (event.kind === 'task.updated') {
      const update = data as TaskUpdateData;
      if (update.objective) state.objective = update.objective;
      if (update.current_state) state.currentState = update.current_state;
      if (update.confidence) state.confidence = update.confidence;
      if (update.first_action) state.firstAction = update.first_action;
      appendUnique(state.doneDefinition, update.done_definition);
      appendUnique(state.completed, update.completed);
      appendUnique(state.notCompleted, update.not_completed);
      appendUnique(state.outOfScope, update.out_of_scope);
      appendUnique(state.nextSteps, update.next_steps);
      if (update.rejected_attempt && !state.rejectedAttempts.some((item) => item.attempt === update.rejected_attempt?.attempt && item.reason === update.rejected_attempt.reason)) {
        state.rejectedAttempts.push({ ...update.rejected_attempt, source_event_id: event.id });
      }
    } else if (event.kind === 'decision.recorded') {
      const decision = event.body ?? event.summary;
      const rationale = typeof data.rationale === 'string' ? data.rationale : undefined;
      state.decisions.push({ decision, ...(rationale ? { rationale } : {}), source_event_id: event.id });
    } else if (event.kind === 'blocker.recorded') {
      const id = typeof data.blocker_id === 'string' ? data.blocker_id : event.id;
      state.blockers.push({ id, text: event.body ?? event.summary, resolved: false });
    } else if (event.kind === 'blocker.resolved') {
      const id = typeof data.blocker_id === 'string' ? data.blocker_id : '';
      const blocker = state.blockers.find((item) => item.id === id);
      if (blocker) {
        blocker.resolved = true;
        if (typeof data.resolution === 'string') blocker.resolution = data.resolution;
      }
    } else if (event.kind === 'note.added') {
      const note = event.body ?? event.summary;
      state.notes.push(note);
    }
  }

  // Compatibility for Sessions created before structured rejected attempts existed.
  for (const note of state.notes) {
    if (/放弃|失败|reject|abandon|did not work/i.test(note) && !state.rejectedAttempts.some((item) => item.attempt === note)) {
      state.rejectedAttempts.push({ attempt: note, reason: 'Legacy note; see the recorded timeline.' });
    }
  }
  state.notes = state.notes.filter((note) => !state.rejectedAttempts.some((item) => item.attempt === note));
  return state;
}

export function renderTimeline(events: RelayEvent[]): string {
  const lines = events.map((event) => {
    const data = eventData(event);
    const references = [
      typeof data.command_id === 'string' ? `command ${data.command_id}` : '',
      typeof data.blocker_id === 'string' ? `blocker ${data.blocker_id}` : '',
    ].filter(Boolean);
    return `- ${event.ts} [${event.id}] ${event.kind}${references.length ? ` (${references.join(', ')})` : ''}: ${event.body ?? event.summary}`;
  });
  return `# Session timeline\n\n${lines.length ? lines.join('\n') : '- No events recorded.'}\n`;
}

export const meaningfulEvents = (events: RelayEvent[]): RelayEvent[] => events.filter((event) => ![
  'packet.created', 'packet.validated', 'bundle.exported', 'bundle.imported',
].includes(event.kind));
