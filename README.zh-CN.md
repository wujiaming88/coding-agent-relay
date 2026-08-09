# AgentRelay

[English](README.md) | **简体中文**

AgentRelay 是一个面向 AI 编程工作流的交接工具。它把进行中的 Coding Agent 工作现场整理成结构化、有证据、可迁移、可继续执行的交接包，让另一位同事或另一个 Coding Agent 无需重新探索上下文即可接手任务。

> Git 负责传递代码状态；AgentRelay 负责传递任务目标、技术决策、失败尝试、验证证据和下一步行动。

## 适用场景

AgentRelay 适用于执行权可能发生转移的任务，例如：

- 从 Claude Code 切换到 Codex 或 OpenCode；
- 从一位工程师交接给另一位工程师；
- 跨天或跨机器继续尚未完成的工作；
- 同时需要保留代码状态与决策上下文。

以下场景通常不需要使用 AgentRelay：

- 五分钟即可完成的小改动；
- 没有交接预期的连续单人开发；
- 纯问答或普通任务管理；
- 不涉及代码现场的讨论。

## 系统要求

- macOS 或 Linux；
- Node.js 20 或更高版本；
- Git。

目前有意不支持 Windows Native、Patch Mode、服务端同步和遥测。

## 安装

### 已发布的 npm 版本

正式发布后建议安装明确版本：

```bash
npm install -g agentrelay@<version>
```

### 从官方 GitHub 源码快速安装

在 npm 包发布前，先下载并审阅安装脚本，再执行：

```bash
curl -fsSLo /tmp/agentrelay-install.sh \
  https://raw.githubusercontent.com/wujiaming88/coding-agent-relay/main/scripts/install.sh
less /tmp/agentrelay-install.sh
sh /tmp/agentrelay-install.sh
```

需要可复现安装时，应固定 release tag 或 commit：

```bash
AGENTRELAY_REF=<tag-or-commit> sh /tmp/agentrelay-install.sh
```

脚本要求 macOS 或 Linux、Node.js 20+、npm、tar，以及 curl 或 wget。它不会使用 `sudo`、修改 shell 配置或启用任何仓库。若 npm 全局目录不可由当前用户写入，可显式选择用户目录：

```bash
AGENTRELAY_NPM_PREFIX="$HOME/.local" sh /tmp/agentrelay-install.sh
export PATH="$HOME/.local/bin:$PATH"
```

也可以从可信的本地 checkout 安装，不再下载源码：

```bash
AGENTRELAY_SOURCE_DIR="$PWD" AGENTRELAY_NPM_PREFIX="$HOME/.local" \
  sh scripts/install.sh
```

使用 `relay --version` 和 `relay skills install --target all` 验证或刷新 Skill。卸载 CLI 使用 `npm uninstall -g agentrelay`；若安装到 `$HOME/.local`，同时传入 `--prefix "$HOME/.local"`。如需移除 Skill，可另外删除 `~/.claude/skills/agentrelay`、`~/.codex/skills/agentrelay` 和 `~/.config/opencode/skills/agentrelay`。

安装器会尽力探测本机的 Claude Code、Codex 和 OpenCode，并安装随包提供的 AgentRelay Skill。某个工具未安装或 Skill 目录不可写时，不会影响 CLI 本身的安装。

也可以稍后手动安装或更新 Skill：

```bash
relay skills install --target all
relay skills install --target claude
relay skills install --target codex
relay skills install --target opencode
```

> **安装不等于启用。** AgentRelay 默认不介入任何仓库。只有用户在目标 Git 仓库中主动执行 `relay start` 后，该仓库的当前任务才会启用 AgentRelay。

## 快速开始

```bash
cd your-git-repository

# 由用户显式启用当前仓库并开始任务
relay start "修复 payment webhook 重复处理"

# 记录关键验证命令
relay run --kind test -- npm test -- payment-webhook.test.ts

# 记录交接所需的事实、决策和阻塞项
relay update --objective "让重复 webhook 投递保持幂等" \
  --current "唯一约束已实现，迁移预检尚未完成" \
  --completed "添加唯一约束" \
  --remaining "添加迁移预检" \
  --next "运行定向并发测试"
relay decision "使用数据库唯一约束" --because "它能跨 worker 原子生效"
relay update --rejected "Redis 锁" --because "锁过期让并发测试不稳定"
relay blocker "迁移前需要检查历史数据中的重复 event ID"

# 生成交接草稿和恢复提示词
relay create --to claude
relay resume --to claude --copy
```

在 `.agentrelay/config.yml` 和有效 Session 存在之前，已安装的 AgentRelay Skill 不得调用任何 `relay` 命令。`relay start` 应由人类用户主动执行。

## 核心概念

### Relay Session

一次进行中的任务记录，由 `relay start` 创建。Session 持续保存任务目标、Git 起始状态、事件、关键命令、测试结果和日志。

### Relay Packet

面向交接的结构化快照，包含当前状态、技术决策、失败尝试、阻塞项、验证结果和下一步行动。`summary.md` 与各种 Resume Prompt 都由同一个 Packet 派生。

### Resume Prompt

可以直接交给目标接收方的恢复提示词。目前支持：

```bash
relay resume --to claude
relay resume --to codex
relay resume --to opencode
relay resume --to human
```

### Relay Bundle

用于跨机器传递的 ZIP 交接包。Bundle 包含 Packet、摘要、Resume Prompt、Git 状态、命令和测试记录、事实与决策、日志、质量报告及脱敏报告，但不包含源代码本身。

## 跨机器交接

AgentRelay 只支持 **Branch Mode**。Git 分支负责代码现场，Relay Bundle 负责上下文现场。

### 发送方

先把当前工作提交并推送到明确的 WIP 分支：

```bash
git checkout -b fix/payment-webhook-idempotency
git add .
git commit -m "WIP: payment webhook idempotency"
git push -u origin fix/payment-webhook-idempotency
```

然后导出交接包：

```bash
relay export --mode branch --to teammate
```

导出前会重新执行质量检查和敏感信息扫描。未推送分支、脏工作区或高置信度 Secret 等问题会阻止导出。

### 接收方

在另一台机器上克隆同一个仓库并导入 Bundle：

```bash
git clone <repository-url>
cd <repository>

# 为接收端本地状态显式启用 AgentRelay
relay start "接收 payment webhook 交接"

relay import ~/Downloads/agentrelay-....zip
relay verify --import
```

按照验证结果获取并切换到交接分支后，生成目标 Agent 的提示词：

```bash
git fetch origin
git checkout fix/payment-webhook-idempotency
relay verify --import
relay resume --import --to claude --copy
```

同一 Bundle 可以分别由 B、C 或更多参与者独立导入；任何参与者后续导出的新 Bundle 也可以再次广播。默认的 `--import` 会选择最近一次成功导入，用户不需要感知 Packet ID；只有需要选择更早的导入时才传入显式 ID。这是刻意保持简单的多人分发模型：用户不需要维护 Packet 血缘，AgentRelay 也不会自动合并 Session 上下文或 Git 状态。

导入过程永远不会自动执行以下操作：

- 切换 Git 分支；
- 安装依赖；
- 执行 Bundle 中的命令；
- 修改源码或 Git refs。

## 命令参考

### 启用与清理

```bash
relay start <title>
relay clear
```

- `start`：显式启用当前仓库并创建 Relay Session。
- `clear`：永久删除当前仓库的 `.agentrelay/` 状态，必须在交互式终端中输入精确的 `clear` 二次确认；Agent 不得自动执行此命令。

### 过程记录

```bash
relay run --kind <test|lint|build|command> [--shell bash|zsh] -- <command...>
relay update [--objective ...] [--current ...] [--completed ...] [--remaining ...] [--next ...]
relay note <text>
relay decision <text> [--because <rationale>]
relay blocker <text>
relay blocker --resolve <blocker-id> --because <resolution>
```

`relay run` 会保留命令、起止时间、退出码、输出摘要、经过脱敏的日志，以及执行时的 HEAD/worktree 指纹。子命令失败时，Relay 仍会记录失败证据并返回非零状态。

`relay update` 是唯一新增的聚合式上下文命令。可在一次调用中批量记录目标、当前状态、完成/未完成工作、完成标准、范围边界、下一步和失败方案，避免为每个字段增加独立命令，也避免时间线被低价值更新淹没。

### 创建与恢复

```bash
relay create --to <claude|codex|opencode|human>
relay resume --to <claude|codex|opencode|human> [--import [packet-id]] [--copy]
relay quality
```

如果 Linux 环境中没有 `wl-copy`、`xclip` 或 `xsel`，`--copy` 会安全降级为打印提示词路径和内容。

### 导出、导入与验证

```bash
relay export --mode branch --to teammate [--output <directory>]
relay import <bundle.zip>
relay verify [--import [packet-id]]
```

`relay export` 只支持 Branch Mode。对于允许人工接受的代码状态风险，可以使用 `--force-reason "<reason>"` 留下明确的覆盖原因；该选项不能绕过 Schema 损坏、ZIP 安全问题或高置信度 Secret 阻断。

## 本地目录结构

```text
.agentrelay/
  config.yml
  README.md
  sessions/
    <session-id>/
      session.yml
      events.jsonl
      commands.jsonl
      tests.jsonl
      notes.md
      decisions.md
      blockers.md
      artifacts/logs/
  packets/
    <packet-id>/
      packet.yml
      summary.md
      resume.*.md
      quality.json
      redactions.json
      evidence/
  imports/
    <packet-id>/
```

Session、Packet 和 import 目录会被加入 `.gitignore`。`config.yml` 与 `.agentrelay/README.md` 可以作为仓库已启用 AgentRelay 的信号保留。

## Bundle 内容

```text
agentrelay-<packet-id>.zip
  README.md
  packet.yml
  summary.md
  resume.claude.md
  resume.codex.md
  resume.opencode.md
  resume.human.md
  code-state/
    repo.txt
    branch.txt
    base-commit.txt
    head-commit.txt
    git-status.txt
    git-diff.patch
    git-diff-stat.txt
    untracked-files.json
  evidence/
    commands.jsonl
    tests.jsonl
    notes.md
    decisions.md
    blockers.md
    changed-files.json
    artifacts-manifest.json
    logs/
  quality.json
  redactions.json
  manifest.json
```

`manifest.json` 保存所有导出文件的 SHA-256 校验值。导入会拒绝路径穿越、绝对路径、重复条目、符号链接、超出大小限制的内容以及校验和不匹配。

## 质量检查

AgentRelay 在创建 Packet 和导出 Bundle 时检查四类问题：

1. **Context**：任务目标、当前状态、下一步、技术决策、范围外事项和失败尝试；
2. **Code state**：Git 分支、remote、commit、push 状态、脏工作区和 untracked 文件；
3. **Verification**：是否记录验证命令、最近一次验证是否成功；
4. **Security**：命令、事件、日志和 Git evidence 中是否存在敏感信息。

查看最新报告：

```bash
relay quality
```

## 安全与隐私

AgentRelay 坚持 local-first：

- 没有服务端、遥测或自动上传；
- 不会自动提交 `.agentrelay/` 中的 Session、Packet 或 import；
- 不记录完整环境变量；
- 不在 Bundle 中包含源码或 Secret；
- 导出前扫描私钥、常见 API Token、Access Key、URL 凭据和密码型赋值；
- 脱敏报告只记录类型、位置和指纹，不回显 Secret 原文；
- 导入 Bundle 时验证 Schema、路径安全、大小限制和 SHA-256 Manifest。

请勿在 `relay note`、`relay decision`、`relay blocker` 或命令参数中输入 Token、密码、客户数据、`.env` 内容和生产日志。

## 开发与验证

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
npm pack --dry-run
```

测试包含真实临时 Git 仓库和双 clone Branch Mode 交接流程，不依赖网络或真实远端服务。

## 更多文档

- [英文 README](README.md)
- [协议与 Schema](docs/protocol.md)
- [完整产品与技术设计](docs/agentrelay-design.md)
- [跨宿主 Skill 行为评测矩阵](docs/skill-eval-matrix.md)

## License

[MIT](LICENSE)
