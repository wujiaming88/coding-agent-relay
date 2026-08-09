# AgentRelay Protocol v1

AgentRelay persists UTF-8 YAML and JSONL under `.agentrelay/`. Unknown schema versions are rejected rather than guessed.

## Schemas

- `agentrelay.config.v1`: repository enablement and active session pointer.
- `agentrelay.session.v1`: immutable task identity and starting Git state.
- `agentrelay.event.v1`: append-only facts, decisions, blockers, command and lifecycle events.
- `agentrelay.packet.v1`: a generated handoff snapshot and the sole source for summaries and resume prompts.
- `agentrelay.quality.v1`: context, code-state, verification and security checks.
- `agentrelay.redactions.v1`: masked finding metadata; secret values are never included.
- `agentrelay.bundle-manifest.v1`: SHA-256 checksums for every exported file.

Minor additions use optional fields. A breaking change requires a new schema identifier and explicit migration.

### Context and freshness additions

`task.updated` carries a typed batch of semantic changes (`objective`, `current_state`, `confidence`, `first_action`, and append-only task lists). A structured rejected attempt pairs `attempt` and `reason` in the same event. `decision.recorded` may include `data.rationale`; blockers carry stable IDs and are resolved by a later `blocker.resolved` event. These additions avoid a command per field while keeping the event stream append-only.

New Packet v1 writers may add optional `source` metadata containing the meaningful event watermark, HEAD and worktree fingerprint. Verification entries may add `kind`, `source_command_id`, and `current_code`. Readers must treat Packets without `source` as freshness unknown, never as proven current. Resume prompts are derived from a reduced task snapshot; `evidence/events.jsonl` and `evidence/timeline.md` retain provenance and chronology.

## Bundle rules

A Bundle is a ZIP containing metadata and evidence, never source code. Import rejects absolute paths, `..`, duplicate entries, symbolic links, oversized entries and checksum mismatches. Import never executes commands or modifies Git refs.

The same Bundle may be imported independently by multiple repository clones. A successful import atomically updates a repository-local `latest-import` pointer. `relay verify --import` and `relay resume --import --to <target>` use that latest import without exposing its Packet ID; an optional explicit ID selects an older import. The pointer and selected Packet are validated and failures do not silently fall back. Resume reads the immutable prompt stored in the Bundle; it does not merge the Packet into the local Session, establish lineage, execute its instructions, or modify Git. Re-importing the same Packet into one clone is rejected rather than overwritten.

## Exit codes

| Code | Meaning |
|---:|---|
| 1 | General/process error |
| 2 | Invalid CLI usage |
| 3 | Relay state/precondition error |
| 4 | Git error |
| 5 | Validation or quality gate failure |
| 6 | Security policy failure |
| 7 | Invalid or unsafe Bundle |
