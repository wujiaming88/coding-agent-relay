# AgentRelay 产品与技术设计文档

> 版本：Product Design Draft  
> 日期：2026-08-07  
> 定位：面向 Vibe Coding 团队的 repo-native Agent Handoff 工具  
> 设计原则：以终为始，直接设计 CLI + Skill 的完整产品形态，而不是临时 MVP。

---

## 1. 一句话定义

**AgentRelay 是一个面向 AI 编程工作流的交接工具。它把进行中的 coding agent 工作现场，整理成结构化、有证据、可迁移、可继续执行的 Relay Bundle，让另一个同事或另一个 agent 即使在另一台电脑上，也能快速恢复任务现场。**

英文表达：

> AgentRelay turns in-progress AI coding work into portable, evidence-backed handoff bundles that another teammate or coding agent can resume without rediscovering context.

---

## 2. 背景与问题

团队正在越来越多地使用 vibe coding 工具完成编程任务，例如：

- Claude Code
- OpenAI Codex / Codex CLI
- OpenCode
- Cursor Agent
- Gemini CLI
- GitHub Copilot Agent
- Devin / Factory Droid 等

这些工具显著提升了单人编程效率，但在多人协作中暴露出新的问题：

### 2.1 上下文被困在单个工具或单个会话里

一个 agent 在执行任务时会积累大量隐性上下文：

- 它读过哪些文件
- 它为什么选择某个方案
- 哪些方案已经失败
- 当前测试失败的原因是什么
- 哪些文件不能动
- 下一步应该先做什么

这些信息通常只存在于某个 Claude Code / Codex / OpenCode 的聊天窗口或本地会话里。

当任务需要交给另一个人或另一个 agent 时，这些上下文很难完整迁移。

### 2.2 Git diff 只能说明“改了什么”，不能说明“为什么这么改”

团队交接通常依赖：

- Git branch
- Git diff
- PR
- Slack / 飞书里的一句话说明

但这些信息不足以回答：

- 当前任务目标是什么？
- 方案为什么这么选？
- 还有哪些坑没有处理？
- 哪些失败路径不要重复尝试？
- 下一个人/agent 应该从哪里开始？

### 2.3 跨机器交接缺少统一现场恢复机制

很多交接并不发生在同一台电脑上。

典型情况：

- A 在自己电脑上用 Claude Code 做了一半
- A 下班或转去其他任务
- B 在另一台电脑上继续
- B 需要同时恢复代码状态和任务上下文

这时仅有本地 `.agentrelay/` 或聊天摘要是不够的。必须同时解决：

```txt
代码状态交接：branch / commit
上下文状态交接：任务目标 / 决策 / 失败尝试 / 测试结果 / 下一步
```

---

## 3. 核心设计判断

AgentRelay 不应该做成新的 coding agent，也不应该做成新的 IDE、Kanban 或项目管理平台。

它应该是一个嵌入现有 vibe coding 工作流的轻量层：

```txt
Git        负责代码状态
AgentRelay 负责任务上下文和交接质量
Slack/飞书 负责传递入口
Coding Agent 负责继续执行
```

因此终态产品形态采用：

```txt
repo-native CLI + AgentRelay Skill + Relay Protocol + Portable Bundle + Agent Resume Prompt
```

---

## 4. 产品边界

### 4.1 产品终态做什么

AgentRelay 的终态产品范围聚焦做 6 件事：

1. 捕获当前 repo 的代码现场
2. 记录人类或 agent 的关键判断
3. 记录重要命令与测试结果
4. 生成结构化 Relay Packet
5. 生成面向不同接收方的 Resume Prompt
6. 导出可跨机器传递的 Relay Bundle

### 4.2 产品终态不做什么

明确不做：

- 不做新的 coding agent
- 不替代 Claude Code / Codex / OpenCode
- 不做 IDE
- 不做 Kanban / Jira / Linear 替代品
- 不做团队权限系统
- 不默认上传代码或日志
- 不默认提交 `.agentrelay/packets/` 到 git
- 不承诺完整读取各 agent 的私有会话数据库
- 不做实时多人协同编辑
- 不做长期团队知识库
- 不要求所有项目从开始就接入 AgentRelay

### 4.3 使用边界

AgentRelay 不是每个 coding 项目的默认必需品。

如果一个项目从开始就是单人或单 agent 独立研发，并且预计不发生换人、换机器、换 agent 或跨天交接，那么不需要使用 AgentRelay。

AgentRelay 的价值只在“执行权可能转移”时成立：

```txt
有人/agent 已经做了一段工作
  ↓
上下文已经形成
  ↓
另一个人/agent/机器需要接手
```

因此它应该是一个 **handoff-triggered tool**，而不是 always-on project framework。

即使用户安装了 AgentRelay CLI 和 AgentRelay Skill，也不代表 agent 可以在所有项目里自动调用 `relay`。只有当用户在某个 repo 中主动执行 `relay start` 后，该 repo 的当前任务才被视为启用 AgentRelay。

---

## 5. 核心概念

### 5.1 Relay Session

一次进行中的任务记录。

例如：

```bash
relay start "修复 payment webhook 重复扣款"
```

创建一个本地任务会话，用于记录：

- 任务目标
- 当前 branch / commit
- 后续 note / decision / blocker
- 关键命令和测试结果

---

### 5.2 Relay Packet

结构化交接包。

它回答 7 个问题：

1. 任务到底要完成什么？
2. 现在做到哪里了？
3. 当前代码现场是什么？
4. 哪些决策已经确定？
5. 哪些路已经试过，不要重复？
6. 当前验证状态是什么？
7. 下一步怎么做？

Relay Packet 同时服务两类读者：

- 人类同事
- coding agent

---

### 5.3 Resume Prompt

从 Relay Packet 派生出的可直接粘贴给 agent 的继续执行提示词。

例如：

```bash
relay resume --to codex --copy
relay resume --to claude --copy
relay resume --to opencode --copy
relay resume --to human
```

不同目标接收方可以有不同表达方式，但共享同一个事实来源。

---

### 5.4 Relay Bundle

跨机器可移植交接包。

例如：

```bash
relay export --mode branch --to teammate
```

生成：

```txt
agentrelay-payment-webhook-2026-08-07.zip
```

里面包含：

- summary.md
- resume.claude.md
- resume.codex.md
- resume.opencode.md
- packet.yml
- code-state/
- evidence/

Relay Bundle 的目标是：

> 即使接收方不在同一台电脑上，也能恢复任务现场。

---

## 6. 典型使用场景

## 6.1 场景一：同一人从 Claude Code 切到 Codex

### 场景描述

开发者先用 Claude Code 修 bug，Claude Code 已经：

- 读了一批文件
- 做了一部分改动
- 跑了测试
- 放弃了某个方案
- 确定了当前方向

但开发者想切换到 Codex 继续。

### 使用方式

```bash
relay start "修复 payment webhook 重复扣款"

# 工作中记录关键命令和判断
relay run --kind test -- pnpm test payment-webhook.test.ts
relay decision "采用 payment_event_id unique constraint 做幂等"
relay note "Redis lock 方案已放弃，原因是测试不稳定且依赖 Redis 可用性"
relay blocker "migration 前需要检查历史重复 event_id"

# 生成给 Codex 的接手 prompt
relay create --to codex
relay resume --to codex --copy
```

### 价值

Codex 接手后不需要重新探索：

- 不会重新尝试 Redis lock
- 不会重构整个 payment service
- 会优先处理 migration precheck 和测试

---

## 6.2 场景二：A 工程师交给 B 工程师，不在同一台电脑上

### 场景描述

A 用 Claude Code 做了一半任务，需要交给 B。B 在另一台电脑上。

这里必须同时交接：

- 代码现场
- 任务上下文

### 推荐方式：Branch Mode

A：

```bash
relay start "修复 payment webhook 重复扣款"
relay decision "采用 DB unique constraint，而不是 Redis lock"
relay note "当前测试失败是 fixture isolation 问题，不要重写业务逻辑"
relay blocker "migration 前需要确认历史重复 event_id"

# 提交 WIP 分支
git checkout -b fix/payment-webhook-idempotency
git add .
git commit -m "WIP: payment webhook idempotency"
git push origin fix/payment-webhook-idempotency

# 导出远程交接包
relay export --mode branch --to teammate
```

B：

```bash
git clone git@github.com:company/payment-service.git
cd payment-service

relay import ~/Downloads/agentrelay-payment-webhook.zip
relay verify --import

git fetch origin
git checkout fix/payment-webhook-idempotency

relay resume --import --to claude --copy
```

B 打开 Claude Code 后粘贴 Resume Prompt，即可继续。

同一 Bundle 也可以分别发给 B、C 或更多参与者；每个 clone 独立 import 和 resume。某位参与者继续工作后可以导出新的 Bundle，再发送给其他人。AgentRelay 不要求用户维护 Packet 血缘，也不会自动合并 Session 上下文或 Git 状态；多人并行产生的冲突仍由参与者和 Git/PR 流程协调。

### 价值

- Git branch 负责代码状态
- Relay Bundle 负责上下文状态
- 接收方可以验证本地环境是否匹配交接包

---

## 7. 使用形态

## 7.1 CLI 是第一入口

推荐 CLI 名称：

```bash
relay
```

而不是：

```bash
agentrelay
handoff
```

原因：

- 短
- 有“接力”语义
- 适合作为日常命令

---

## 7.2 终态命令集

### `relay start`：启用并开始任务会话

产品不保留 `relay init`。`relay start` 同时承担两个职责：

```txt
relay start = 显式启用当前 repo 的 AgentRelay + 开始一次具体任务的 Relay Session
```

这样可以避免用户困惑：到底应该先 `init` 还是 `start`。

```bash
relay start "修复 payment webhook 重复扣款"
```

首次执行 `relay start` 时生成：

```txt
.agentrelay/config.yml
.agentrelay/README.md
.agentrelay/sessions/<session-id>/
```

并建议加入 `.gitignore`：

```gitignore
.agentrelay/sessions/
.agentrelay/packets/
.agentrelay/imports/
```

`relay start` 的产品含义：

- 这是人类对当前 repo 和当前任务的显式授权。
- 未执行 `relay start` 的 repo，即使安装了 CLI 和 Skill，agent 也不能调用 `relay`。
- 它只在当前任务存在交接风险时需要执行。
- 一个 repo 可以有多个 Relay Session。
- 后续 `relay run / note / decision / blocker / create / export` 都归属到当前 active session。

---

### `relay clear`：彻底清除 AgentRelay 状态

`relay clear` 用于彻底清除当前 repo 下的 AgentRelay 状态。

```bash
relay clear
```

它应该删除或重置：

```txt
.agentrelay/config.yml
.agentrelay/README.md
.agentrelay/sessions/
.agentrelay/packets/
.agentrelay/imports/
```

`relay clear` 的产品含义：

- 让当前 repo 回到“未启用 AgentRelay”的状态。
- 清除后，即使安装了 CLI 和 Skill，agent 也不能再调用 `relay`。
- 这是高风险/破坏性操作，必须由用户主动执行并二次确认。
- agent 不允许自动执行 `relay clear`。

建议交互：

```txt
This will remove all AgentRelay state from this repository.
Type "clear" to confirm:
```

---

### 记录关键命令

```bash
relay run --kind test -- pnpm test payment-webhook.test.ts
relay run --kind lint -- pnpm lint
relay run --kind build -- pnpm build
```

---

### 记录事实

```bash
relay note "当前测试失败是 fixture isolation 问题"
```

---

### 记录决策

```bash
relay decision "采用 DB unique constraint，而不是 Redis lock"
```

---

### 记录卡点

```bash
relay blocker "migration 前需要确认历史数据是否存在重复 event_id"
```

---

### 创建交接包

```bash
relay create --to codex
relay create --to claude
relay create --to human
```

---

### 输出 Resume Prompt

```bash
relay resume --to codex
relay resume --to claude --copy
relay resume --to human
```

---

### 导出跨机器 Bundle

```bash
relay export --mode branch --to teammate
```

---

### 导入 Bundle

```bash
relay import agentrelay-payment-webhook.zip
```

---

### 验证本地状态

```bash
relay verify
```

---

## 8. 与 Vibe Coding 工作流的结合

## 8.1 原始 Vibe Coding 工作流

```txt
提出任务
  ↓
打开 Claude Code / Codex / OpenCode
  ↓
agent 读代码、改代码、跑测试
  ↓
人类 review / steer
  ↓
继续迭代
  ↓
提交 / PR
```

## 8.2 加入 AgentRelay 后

```txt
提出任务
  ↓
relay start
  ↓
agent 工作
  ↓
AgentRelay Skill 引导 agent 调用 relay run / note / decision 记录关键过程
  ↓
出现断点：换工具 / 换人 / 下班 / 跨机器交接
  ↓
relay create
  ↓
relay resume 或 relay export
  ↓
下一个 agent / 人接手
```

AgentRelay 的定位不是主驾驶，而是：

```txt
黑匣子 + 交接单 + 质量门
```

---

## 8.3 什么时候应该用

适合使用 AgentRelay 的情况：

1. 一个任务已经积累明显上下文
2. 任务要从一个 agent 切到另一个 agent 继续
3. 任务要从 A 工程师交给 B 工程师继续
4. 任务需要跨天、跨机器恢复
5. 代码状态和决策状态都需要同时保留

不建议使用的情况：

- 从开始就是独立研发、没有交接预期的项目
- 5 分钟能完成的小改动
- 没有交接风险的连续单人开发
- 纯问答
- 只是普通任务管理
- 没有代码现场的讨论
- 不需要别人或另一个 agent 继承上下文的任务

---

## 9. Agent 集成方式：CLI + Skill

AgentRelay 的终态集成方式不是 MCP Server，也不是把一段说明散落到 AGENTS.md / CLAUDE.md 里，而是采用：

```txt
AgentRelay CLI   负责本地执行、采集、生成、导入、验证
AgentRelay Skill 负责教 agent 何时、如何调用 relay CLI
```

### 9.1 CLI 的职责

CLI 是唯一落地执行层，负责：

- 捕获 git branch / commit / diff / status
- 包装关键测试、lint、build 命令
- 记录 note / decision / blocker
- 生成 packet.yml / summary.md / resume.md
- 导出 Branch Mode Relay Bundle
- 导入并验证接收方本地状态
- 执行质量检查与敏感信息扫描

### 9.2 Skill 的职责

AgentRelay Skill 是给 coding agent 使用的操作手册，负责让 agent 在正确时机调用 CLI，而不是让用户充当书记员。

但 Skill 必须遵守一个前置条件：

> **只有当前 repo 已经执行过 `relay start`，并存在 active Relay Session 时，agent 才能调用 relay CLI。**

安装 CLI 和 Skill 只表示能力可用，不表示默认启用。`relay start` 是人类对当前 repo 和当前任务的显式授权与启用信号。

Skill 应该教会 agent：

- 如果当前 repo 未启用 AgentRelay，不要调用任何 `relay` 命令。
- 如果当前 repo 已启用 AgentRelay，在非平凡 coding 任务中，关键验证命令要用 `relay run --kind <type> -- <command>` 包装执行。
- 做出重要技术判断时，用 `relay decision "..."` 记录决策和原因。
- 发现坑、失败路径、关键事实时，用 `relay note "..."` 记录。
- 遇到阻塞、缺少信息或高风险假设时，用 `relay blocker "..."` 记录。
- 准备交接时，可以生成 `relay create --to <target>` 草稿，但跨机器导出必须等待用户确认。
- 不要把 secrets、token、客户数据、生产日志写入 relay note / decision / blocker。

### 9.3 启用模型：installed but inactive by default

AgentRelay 采用显式启用模型：

```txt
安装 CLI + Skill
  ↓
能力可用，但默认不介入任何项目
  ↓
用户在目标 repo 执行 relay start
  ↓
repo 出现 .agentrelay/config.yml 和 active session
  ↓
agent 才允许依据 Skill 调用 relay CLI
```

这个设计避免 AgentRelay 变成全局自动记录器，也避免独立研发项目被不必要地打扰。

---

### 9.4 Agent-first capture, human-owned handoff

AgentRelay 的使用责任分工：

```txt
Agent 负责留下工作痕迹
Human 负责决定何时交接、交给谁
Relay 负责把痕迹整理成可恢复现场
```

也就是：

- `relay run`：主要由 agent 执行。
- `relay note`：agent 记录事实，用户补充人类约束。
- `relay decision`：agent 记录技术判断，用户记录最终裁决。
- `relay blocker`：谁发现阻塞谁记录。
- `relay create`：agent 可生成草稿，用户确认。
- `relay export`：必须由用户执行或确认。

### 9.5 Skill 分发形态

AgentRelay CLI 安装器负责自动安装 AgentRelay Skill 到已支持工具的正确目录。

终态首批支持三类 vibe coding 工具：

- Claude Code
- Codex / Codex CLI
- OpenCode

安装流程：

```txt
用户安装 AgentRelay CLI
  ↓
安装器检测本机是否存在 Claude Code / Codex / OpenCode
  ↓
找到对应 skill 目录
  ↓
写入或更新 AgentRelay Skill
  ↓
输出安装结果和未检测到的工具
```

示例输出：

```txt
AgentRelay installed.

Skill installation:
✅ Claude Code: installed to <claude-skill-dir>
✅ Codex: installed to <codex-skill-dir>
✅ OpenCode: installed to <opencode-skill-dir>

Not supported:
- Cursor Agent
- Gemini CLI
- GitHub Copilot Agent
```

设计原则：

- CLI 和 Skill 一起安装，避免用户手动复制 Skill。
- Skill 安装只是让 agent 学会 AgentRelay 用法，不代表任何 repo 自动启用。
- repo 仍然必须由用户主动执行 `relay start` 后才允许 agent 调用 `relay`。
- 其他 vibe coding 工具暂不支持，避免分发面过宽。

### 9.6 系统支持范围：macOS / Linux

AgentRelay 当前产品范围只支持 macOS 和 Linux。

原因：这两个环境覆盖当前主要 CLI coding agent 使用场景，也能显著降低安装器、Skill 目录探测、shell 执行、剪贴板适配和测试矩阵复杂度。

#### 支持范围

```txt
macOS    支持
Linux    支持
Windows  暂不支持
WSL      暂不作为独立支持目标
```

#### macOS / Linux 设计原则

1. **Repo 内状态统一**
   - 所有项目状态统一放在 `.agentrelay/`。
   - 不依赖系统级 daemon。
   - 不依赖平台专有数据库。

2. **交接包尽量平台无关**
   - Relay Bundle 使用 zip。
   - 文本文件统一 UTF-8。
   - 结构化数据使用 YAML / JSONL。
   - 路径在 packet 中优先使用 repo-relative path，避免写死 `/Users/...`、`/home/...` 等绝对路径。

3. **命令执行兼容主流 Unix shell**
   - `relay run -- <command>` 在 macOS/Linux 默认走当前 shell。
   - 对复杂命令，允许用户显式指定 shell。

   示例：

   ```bash
   relay run --kind test -- pnpm test
   relay run --shell bash --kind test -- pnpm test
   relay run --shell zsh --kind test -- pnpm test
   ```

4. **剪贴板能力适配 macOS / Linux**
   - macOS：`pbcopy`
   - Linux：优先 `wl-copy`，fallback 到 `xclip` / `xsel`
   - 如果剪贴板不可用，`relay resume --to <target> --copy` 应 fallback 为打印文件路径和内容。

5. **Skill 安装目录需要平台检测**
   - Claude Code / Codex / OpenCode 的 skill 目录在 macOS、Linux 下可能不同。
   - 安装器必须检测工具是否存在、版本是否支持 skill、skill 目录是否可写。
   - 检测失败时不应中断 CLI 安装，只输出明确提示。

6. **Git 是唯一强依赖**
   - Branch Mode 依赖 git。
   - macOS / Linux 都要求可执行 `git`。
   - 如果未检测到 git，`relay start / export / verify` 应给出明确错误。

#### 暂不支持 Windows 的原因

Windows native 会引入额外复杂度：

- PowerShell / cmd / Git Bash 多 shell 行为差异
- 路径分隔符与 quoting 差异
- 剪贴板调用差异
- skill 目录约定不稳定
- zip 路径、换行、权限位等边界需要额外测试

因此当前产品范围先不支持 Windows。未来如果出现明确用户需求，再单独设计 Windows 支持。

---

## 10. 系统架构

## 10.1 总体架构

```txt
┌─────────────────────────────────────┐
│              Developer              │
└─────────────────┬───────────────────┘
                  │
                  ▼
┌─────────────────────────────────────┐
│             relay CLI               │
├─────────────────────────────────────┤
│ start / run / note / decision       │
│ create / resume / export / import   │
└─────────────────┬───────────────────┘
                  │
                  ▼
┌─────────────────────────────────────┐
│          Local Repo Workspace        │
├─────────────────────────────────────┤
│ Git state                            │
│ .agentrelay sessions                    │
│ .agentrelay packets                     │
│ evidence logs                        │
└─────────────────┬───────────────────┘
                  │
                  ▼
┌─────────────────────────────────────┐
│          Relay Packet Engine         │
├─────────────────────────────────────┤
│ Git collector                        │
│ Command collector                    │
│ Notes collector                      │
│ Test parser                          │
│ Secret scanner                       │
│ Quality validator                    │
│ Resume prompt generator              │
└─────────────────┬───────────────────┘
                  │
                  ▼
┌─────────────────────────────────────┐
│          Outputs                     │
├─────────────────────────────────────┤
│ summary.md                           │
│ resume.<target>.md                   │
│ packet.yml                           │
│ evidence/                            │
│ relay bundle zip                     │
└─────────────────────────────────────┘
```

---

## 10.2 本地目录结构

```txt
.agentrelay/
  config.yml
  README.md

  sessions/
    2026-08-07T120300Z-payment-webhook/
      session.yml
      events.jsonl
      notes.md
      commands.jsonl
      tests.jsonl
      artifacts/
        logs/
        screenshots/
        junit/

  packets/
    2026-08-07T123000Z-payment-webhook/
      packet.yml
      summary.md
      resume.claude.md
      resume.codex.md
      resume.opencode.md
      resume.human.md
      quality.json
      redactions.json
      evidence/
        git-status.txt
        git-diff.patch
        git-diff-stat.txt
        git-log.txt
        changed-files.json
        commands.jsonl
        tests.jsonl
        notes.md
        decisions.md
        blockers.md
        artifacts-manifest.json

  imports/
    2026-08-07T130000Z-payment-webhook/
      packet.yml
      summary.md
      resume.md
      code-state/
      evidence/
```

---

## 11. 数据结构设计

## 11.1 Event JSONL

原始事件流，适合 append。

```json
{
  "schema": "agentrelay.event.v1",
  "id": "evt_01HXYZ",
  "ts": "2026-08-07T12:03:00+08:00",
  "session_id": "2026-08-07T120300Z-payment-webhook",
  "actor": {
    "type": "human",
    "name": "optional"
  },
  "source": "cli",
  "kind": "decision.recorded",
  "summary": "Use DB unique constraint instead of Redis lock",
  "body": "采用 payment_event_id unique constraint 做幂等，不采用 Redis lock。",
  "tags": ["decision", "payment", "idempotency"]
}
```

事件类型：

```txt
task.started
task.updated
note.added
decision.recorded
blocker.recorded
command.started
command.finished
test.finished
file.changed
packet.created
packet.validated
bundle.exported
bundle.imported
```

---

## 11.2 Packet YAML

```yaml
schema: agentrelay.packet.v1
packet_id: 2026-08-07T123000Z-payment-webhook
created_at: 2026-08-07T12:30:00+08:00
created_by: local

repo:
  url: git@github.com:company/payment-service.git
  root_hint: payment-service
  vcs: git
  base_branch: main
  handoff_branch: fix/payment-webhook-idempotency
  base_commit: abc123
  head_commit: def456
  dirty: false

task:
  title: 修复 payment webhook 重复扣款
  objective: >
    Ensure duplicate payment webhook events are processed idempotently.
  status: in_progress
  confidence: medium
  done_definition:
    - Duplicate webhook events do not create duplicate charges or order transitions.
    - Migration precheck exists.
    - Payment webhook tests pass.
  out_of_scope:
    - Full payment service refactor
    - Changing webhook response contract

transfer:
  mode: branch
  branch_pushed: true
  pr_url: null
  patch_included: false

worktree:
  changed_files:
    - path: app/webhooks/payment.ts
      status: modified
      additions: 42
      deletions: 11
    - path: tests/payment-webhook.test.ts
      status: modified
      additions: 88
      deletions: 5

handoff:
  current_state: >
    Root cause identified. Current implementation is partially complete.
    Migration precheck and Paddle duplicate event test remain unfinished.
  completed:
    - Located duplicate event processing path.
    - Added failing duplicate webhook test.
    - Started DB unique constraint implementation.
  not_completed:
    - Migration precheck SQL.
    - Paddle duplicate webhook test.
    - Full payment webhook test pass.
  decisions:
    - decision: Use payment_event_id unique constraint for idempotency.
      rationale: More deterministic than Redis lock and easier to validate with tests.
  rejected_attempts:
    - attempt: Redis lock around webhook handler.
      reason: Local tests unstable and runtime behavior depends on Redis availability.
  blockers:
    - Need confirm historical data does not contain duplicate payment_event_id before migration.
  next_steps:
    - Add migration precheck SQL.
    - Run payment webhook test.
    - Add Paddle duplicate event coverage.
  first_action: Inspect current git diff, then implement migration precheck.

verification:
  commands:
    - command: pnpm test payment-webhook.test.ts
      exit_code: 1
      summary: Fails on duplicate event test before migration precheck.
  next_verification_command: pnpm test payment-webhook.test.ts

receiver_setup:
  commands:
    - git fetch origin
    - git checkout fix/payment-webhook-idempotency
    - pnpm install
  required_runtime:
    node: "20.x"
    pnpm: "9.x"
  env:
    required:
      - DATABASE_URL
      - STRIPE_WEBHOOK_SECRET
    included: false
    note: "Secrets are not included. Use .env.example."

privacy:
  redaction_applied: true
  redaction_report: redactions.json
  contains_secrets: unknown
```

---

## 12. Relay Bundle 设计

## 12.1 Bundle 目录

```txt
agentrelay-payment-webhook-2026-08-07/
  README.md
  summary.md
  resume.claude.md
  resume.codex.md
  resume.opencode.md
  resume.human.md
  packet.yml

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
    logs/

  quality.json
  redactions.json
```

---

## 12.2 导出模式

产品只支持 **Branch Mode**。

Branch Mode 适合团队日常交接，也是工程师最熟悉、最可靠的方式。

要求：

- 当前任务在一个明确的 git branch 上
- 交接前创建 WIP commit
- branch 已 push 到 remote
- packet 记录 repo URL、branch、base commit、head commit

```bash
relay export --mode branch --to teammate
```

产品不支持 Patch Mode，也不支持 PR Review 专项交接。原因：

- Patch Mode 会引入额外冲突、遗漏 untracked 文件、覆盖本地改动等风险，不符合工程师熟悉的 branch 工作流。
- PR Review 交接不是当前产品要解决的主线场景。
- 产品聚焦打穿“WIP branch + Relay Bundle + Resume Prompt”的团队交接闭环。

---

## 13. 质量校验设计

AgentRelay 不能只是文档生成器，还要做交接质量门。

创建或导出时输出：

```txt
Relay Quality Check

Context:
✅ Goal exists
✅ Current state exists
✅ Next step exists
✅ Decisions recorded
⚠️ No explicit out-of-scope section
⚠️ No rejected attempts recorded

Code state:
✅ Git repo detected
✅ Branch name recorded
✅ Base commit recorded
✅ Git diff captured
⚠️ Worktree has uncommitted changes
❌ Untracked files exist but are not included

Verification:
✅ Test command recorded
⚠️ Last test failed
⚠️ No successful verification command after latest change

Security:
✅ Secret scan passed
⚠️ Logs contain environment-like strings
```

导出远程交接包时，如果存在严重问题，应默认阻止：

```txt
❌ Remote handoff is unsafe: branch is not pushed.

Options:
- git push origin <branch>
- commit current changes and push the branch
- relay export --force
```

---

## 14. 安全与隐私设计

默认原则：

- 不上传任何代码或日志
- 不自动外发 bundle
- 不默认提交 `.agentrelay/sessions` 或 `.agentrelay/packets`
- 不记录完整环境变量
- 对命令行、日志、diff 证据做基础 secret scan

需要扫描的风险：

- API key
- token
- password
- private key
- `.env` 内容
- 客户数据
- 生产日志

导出前展示：

```txt
Security Review

✅ No obvious API keys found
⚠️ Possible secret-like string in evidence/logs/test.log: line 42

Open redaction report? [Y/n]
```

---

## 15. 产品实现范围

## 15.1 终态必备能力

命令：

```bash
relay start
relay run
relay update
relay note
relay decision
relay blocker
relay create
relay resume
relay export --mode branch
relay import
relay verify
relay clear
```

能力：

- git capture
- command capture
- notes / decisions / blockers
- summary.md 生成
- resume prompt 生成
- packet.yml 生成
- branch bundle 导出
- receiver verify
- AgentRelay Skill 安装与模板
- 基础 secret scan
- 基础质量检查

---

## 16. 端到端验证 Demo

推荐第一轮 demo：

# Claude Code → Codex 跨机器接力修 bug

### Step 1：A 开始任务

```bash
relay start "修复 webhook 重复处理 bug"
```

### Step 2：A 用 Claude Code 工作 20 分钟

产生：

- diff
- 一个失败测试
- 一个被放弃方案
- 一个技术决策

### Step 3：A 记录关键过程

```bash
relay run --kind test -- pnpm test webhook
relay decision "采用 payment_event_id unique constraint"
relay note "Redis lock 方案已放弃"
relay blocker "migration 前需要 precheck 历史重复数据"
```

### Step 4：A 推 branch 并导出 bundle

```bash
git checkout -b fix/webhook-idempotency
git add .
git commit -m "WIP: webhook idempotency"
git push origin fix/webhook-idempotency

relay export --mode branch --to teammate
```

### Step 5：B 导入并验证

```bash
git clone git@github.com:company/payment-service.git
cd payment-service
relay import ~/Downloads/agentrelay-webhook.zip
relay verify
git checkout fix/webhook-idempotency
```

### Step 6：B 交给 Codex

```bash
relay resume --to codex --copy
```

观察 Codex 是否：

- 直接进入正确文件
- 不重复 Redis lock
- 先补 migration/precheck
- 跑正确测试
- 产出最终 patch

---

## 17. 成功指标

### 17.1 接手启动时间

定义：接收方从拿到 Relay Bundle 到能开始正确执行的时间。

目标：

> 80% 核心交接场景在 5 分钟内启动。

---

### 17.2 上下文补问率

定义：接收方接手后需要向原执行者追问关键信息的比例。

目标：

> 相比无 Relay Packet，补问率下降 50%。

---

### 17.3 Agent 偏航率

定义：接手 agent 是否出现以下行为：

- 重复尝试已失败方案
- 改了明确不要改的文件
- 忽略第一步建议
- 重新做无意义探索
- 过度重构

目标：

> 使用 Resume Prompt 后，首轮执行偏航明显下降。

---

## 18. 命名体系

产品名：

```txt
AgentRelay
```

CLI：

```bash
relay
```

核心概念：

```txt
Relay Session    一次任务记录
Relay Packet     结构化交接包
Relay Bundle     跨机器可移植包
Relay Prompt     给 agent 的恢复提示词
Relay Check      交接质量检查
Relay Trail      执行证据链
```

---

## 19. 最终总结

AgentRelay 的核心价值不是“管理多个 agent”，而是解决 vibe coding 时代新的协作断点：

> 一个 agent 或工程师已经推进了一段任务，但下一个人/agent 无法完整继承上下文。

因此 AgentRelay 的终态产品应该克制地做成：

```txt
repo-native CLI
+ 结构化 Relay Packet
+ 可移植 Relay Bundle
+ 目标 agent Resume Prompt
+ 交接质量检查
```

最重要的产品原则：

```txt
平时轻记录
断点强整理
接手强执行
```

只要它能证明：

> 一个 agent 做到一半，另一个同事或另一个 agent 能在另一台电脑上快速、准确、少重复地接手，

这个产品方向就成立。
