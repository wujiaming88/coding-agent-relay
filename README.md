# AgentRelay

**English** | [简体中文](README.zh-CN.md)

AgentRelay turns in-progress AI coding work into portable, evidence-backed handoff bundles that another teammate or coding agent can resume without rediscovering context.

Git carries code state. AgentRelay carries task context, decisions, failed approaches, verification evidence and the next action.

## Requirements

- macOS or Linux
- Node.js 20+
- Git

Windows and Patch Mode are intentionally unsupported.

## Install

```bash
npm install -g agentrelay
```

The installer best-effort installs the bundled AgentRelay Skill for detected Claude Code, Codex and OpenCode installations. Installation makes the capability available but does **not** activate it in any repository.

## Quick start

```bash
cd your-git-repository
relay start "Fix duplicate payment webhook processing"
relay run --kind test -- npm test -- payment-webhook.test.ts
relay decision "Use a database unique constraint instead of a Redis lock"
relay note "The Redis lock approach was abandoned because tests were nondeterministic"
relay blocker "Check historical duplicate event IDs before migration"
relay create --to claude
relay resume --to claude --copy
```

Only a human should run `relay start`. Until `.agentrelay/config.yml` and an active session exist, installed Agent Skills must not call the CLI.

## Cross-machine handoff

AgentRelay supports Branch Mode only. Commit and push the WIP branch, then:

```bash
relay export --mode branch --to teammate
```

On the receiving machine, clone the same repository, explicitly enable a local session if needed, import, fetch/check out the recorded branch, and verify:

```bash
relay start "Receive handoff"
relay import ~/Downloads/agentrelay-....zip
relay verify --import <packet-id>
relay resume --to claude
```

Import never checks out code, installs dependencies or executes commands from the Bundle.

## Commands

- `relay start <title>` — explicitly enable the repository and start a Session.
- `relay run --kind <test|lint|build|command> [--shell bash|zsh] -- <command...>` — run and record evidence.
- `relay note|decision|blocker <text>` — record durable context.
- `relay create --to <claude|codex|opencode|human>` — create a local Packet draft.
- `relay resume --to <target> [--copy]` — render the latest target prompt.
- `relay export --mode branch --to teammate` — create a portable ZIP after quality and security checks.
- `relay import <bundle.zip>` — validate checksums and safely import metadata.
- `relay verify [--import <packet-id>]` — compare local Git state with a Packet.
- `relay skills install [--target ...]` — install/update managed Skills.
- `relay clear` — interactively and permanently remove `.agentrelay/`; agents must never run this.

## Privacy and quality

AgentRelay is local-first: it has no service, telemetry or automatic upload. Session, Packet and import directories are added to `.gitignore`. Export scans notes, events and Git evidence for common secrets and blocks high-confidence findings. It also blocks an unreproducible remote handoff such as an unpushed or dirty branch. `--force-reason` can acknowledge overridable code-state risks but cannot bypass schema, archive or high-confidence secret protections.

See [the protocol](docs/protocol.md), [the full product design](docs/agentrelay-design.md), and the [cross-host Skill evaluation matrix](docs/skill-eval-matrix.md).
