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

### Published npm release

After a release is published, install its explicit version:

```bash
npm install -g agentrelay@<version>
```

### Quick install from the official GitHub source

Until the npm package is published, download and inspect the installer before running it:

```bash
curl -fsSLo /tmp/agentrelay-install.sh \
  https://raw.githubusercontent.com/wujiaming88/coding-agent-relay/main/scripts/install.sh
less /tmp/agentrelay-install.sh
sh /tmp/agentrelay-install.sh
```

For a reproducible install, pin a release tag or commit:

```bash
AGENTRELAY_REF=<tag-or-commit> sh /tmp/agentrelay-install.sh
```

The script requires macOS or Linux, Node.js 20+, npm, tar, and curl or wget. It never uses `sudo`, edits shell profiles, or activates a repository. If the npm global prefix is not user-writable, select one explicitly:

```bash
AGENTRELAY_NPM_PREFIX="$HOME/.local" sh /tmp/agentrelay-install.sh
export PATH="$HOME/.local/bin:$PATH"
```

A trusted local checkout can be installed without downloading source:

```bash
AGENTRELAY_SOURCE_DIR="$PWD" AGENTRELAY_NPM_PREFIX="$HOME/.local" \
  sh scripts/install.sh
```

Verify or refresh managed Skills with `relay --version` and `relay skills install --target all`. Uninstall the CLI with `npm uninstall -g agentrelay` (add `--prefix "$HOME/.local"` when applicable). Managed Skill copies can be removed separately from `~/.claude/skills/agentrelay`, `~/.codex/skills/agentrelay`, and `~/.config/opencode/skills/agentrelay` if desired.

Both installation paths best-effort install the bundled AgentRelay Skill for detected Claude Code, Codex and OpenCode installations. Installation makes the capability available but does **not** activate it in any repository.

## Quick start

```bash
cd your-git-repository
relay start "Fix duplicate payment webhook processing"
relay run --kind test -- npm test -- payment-webhook.test.ts
relay update --objective "Make duplicate delivery idempotent" \
  --current "Constraint implemented; migration precheck remains" \
  --completed "Added the unique constraint" \
  --remaining "Add migration precheck" \
  --next "Run the focused concurrency test"
relay decision "Use a database unique constraint" --because "It is atomic across workers"
relay update --rejected "Redis lock" --because "Lock expiry made tests nondeterministic"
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
relay verify --import
relay resume --import --to claude
```

Import never checks out code, installs dependencies or executes commands from the Bundle. The same Bundle can be imported independently by B, C, or more collaborators, and a later Bundle can be broadcast again. Bare `--import` selects the most recent successful import, so Packet IDs stay hidden unless someone explicitly selects an older import. This is intentionally simple fan-out: AgentRelay does not ask users to maintain Packet lineage or automatically merge Session context or Git state.

## Commands

- `relay start <title>` — explicitly enable the repository and start a Session.
- `relay run --kind <test|lint|build|command> [--shell bash|zsh] -- <command...>` — run and record evidence bound to the current code state.
- `relay update [options]` — batch objective, current/completed/remaining work, scope, rejected approaches and next actions into one structured event.
- `relay note <text>` — record a durable fact.
- `relay decision <text> [--because <rationale>]` — record a technical decision.
- `relay blocker <text>` / `relay blocker --resolve <id> --because <resolution>` — manage blocker lifecycle.
- `relay create --to <claude|codex|opencode|human>` — create a local Packet draft.
- `relay resume --to <target> [--import [packet-id]] [--copy]` — render the latest local prompt, the most recently imported prompt, or an explicitly selected older import.
- `relay export --mode branch --to teammate` — create a portable ZIP after quality and security checks.
- `relay import <bundle.zip>` — validate checksums and safely import metadata.
- `relay verify [--import [packet-id]]` — compare local Git state with the latest local Packet, the most recent import, or a selected import.
- `relay skills install [--target ...]` — install/update managed Skills.
- `relay clear` — interactively and permanently remove `.agentrelay/`; agents must never run this.

## Privacy and quality

AgentRelay is local-first: it has no service, telemetry or automatic upload. Session, Packet and import directories are added to `.gitignore`. Export scans notes, events and Git evidence for common secrets and blocks high-confidence findings. It also blocks an unreproducible remote handoff such as an unpushed or dirty branch. `--force-reason` can acknowledge overridable code-state risks but cannot bypass schema, archive or high-confidence secret protections.

Packets preserve a chronological event timeline, include every recorded verification kind, and bind verification to the Git/worktree fingerprint on which it ran. `relay resume` refuses to serve a stale or legacy Packet whose freshness cannot be established; recreate it after new events or code changes.

See [the protocol](docs/protocol.md), [the full product design](docs/agentrelay-design.md), and the [cross-host Skill evaluation matrix](docs/skill-eval-matrix.md).
