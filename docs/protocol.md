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

## Bundle rules

A Bundle is a ZIP containing metadata and evidence, never source code. Import rejects absolute paths, `..`, duplicate entries, symbolic links, oversized entries and checksum mismatches. Import never executes commands or modifies Git refs.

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
