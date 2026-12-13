# Write and revise a chapter with Codex

[Home](../README.en.md) · [简体中文](CODEX.md) · [Technical notes in Chinese](CODEX_AGENT.md)

In *The Tide Post Office*, Xu Cheng finds a letter postmarked tomorrow. What if she questioned Chen before checking the tide table? Try that change as a candidate and compare when each version lets the reader in on the mystery.

## Choose an entry point

| Goal | Entry point |
| --- | --- |
| Compare a revision while writing | Start in 正在创作 (Writing). Novel Studio invokes Codex through the Agent Client Protocol (ACP) and opens the candidate beside your work. |
| Work on a single book in the Codex desktop client | Click the book title, then ⋯ next to the intended book and 准备并打开 Codex 专属任务 (Prepare and open Codex task). This path requires the separate Codex client. The assistant uses the [book-scoped API](external-library-api.md). |

The desktop release bundles the Codex CLI and ACP adapter for in-app tasks. Your library lives on your computer. Model requests send relevant story notes, context, excerpts or prose to the external service. Use material you have permission to share.

## Connect and select a model

1. Open the gear menu. Under 本书创作设置 (Book settings), set 默认执行方式 (Default execution) to **Codex · 创作 Agent**. For a one-off choice, enable 在创作页面显示单次模型选择（所有书） and select Codex when starting the task.
2. In the creative agent section, choose Codex under Agent 提供方 (Provider). Click 登录 ChatGPT (Sign in) or choose 环境 API Key if available. The app checks its process environment for `CODEX_API_KEY` or `OPENAI_API_KEY`. Keep keys out of prompts, manuscripts and issues.
3. Click 测试 Codex ACP (Test connection) and 刷新模型列表 (Refresh models). The diagnostic sends no writing request. Choose an available model and reasoning effort, or use the runtime defaults. Click 保存 Agent 设置 (Save agent settings). The separate 保存并用于全部任务路由 action also changes task routing.
4. Check the execution choice before generating. An existing conversation keeps the model it started with. Select 使用新模型完全重新开始 to start a new conversation with the newly configured model.

## Try a focused edit

Save a version of a test chapter. Select the passage about the postmark and the tide table. Try this instruction.

> Revise only the selection. Have Xu Cheng question Chen before checking the date herself. Keep July 5 on the postmark and July 4 as today's date. Keep the sender's identity a mystery for now.

| Control | Material used |
| --- | --- |
| 生成首稿 / 从规划起稿 (Draft from plan) | Story notes, chapter card, scene plan and earlier context. The task mirror leaves the current chapter’s manuscript file empty for a plan-based draft. |
| 整章重写 (Rewrite chapter) | Includes the existing draft. Specify any lines you want to keep verbatim. |
| 从光标续写 / 选区改稿 (Continue or revise a selection) | The cursor or selection sets the editing boundary. Additional context can still be provided for continuity. |

**Starting a new session and choosing source material are separate decisions.** For a fresh take from the same plan, choose 从规划起稿. A chapter rewrite still uses the existing draft in a new session.

When prompted, 仅批准本次 approves a single request. 本项目会话免审 covers model calls for the current project during this app session. Tool permissions and accepting changes remain separate decisions.

Open 差异对比 (Compare) and check both dates, the order of the reveal and how the passage joins the surrounding paragraphs. Choose 接受候选 (Accept), 手动编辑 (Edit) or 放弃 (Discard). Discarding leaves the manuscript intact. If the source changed, review the latest text before regenerating.

## Use the dedicated book workspace

Open the dedicated task and start with a read-only request such as “Check which book is connected and list the scenes in chapter one. Leave the manuscript unchanged.” To see the available operations, run this command **in the book directory** while Novel Studio is running.

```bash
node .agents/skills/novel-studio-operator/scripts/operate.mjs book.catalog
```

Keep workspace bindings and task mirrors private. Library-wide tools use separate credentials with broader permissions. Keep those credentials out of book assistants.

## Troubleshooting

- **Empty model list.** Check authentication and ACP connectivity, then refresh. A cached model list reflects an earlier connection. Reasoning effort and Fast mode depend on runtime capabilities.
- **Update pending.** Wait for active tasks and sessions to finish. Use 回退上一组件 (Roll back) or 使用内置组件 (Use bundled version) if necessary. Independent updates replace the CLI. The adapter ships with the app.
- **Interrupted output.** Some ACP startup and transport errors can trigger a read-only `codex exec` fallback before output begins. Resolve authentication, quota and approval errors directly. If output has started, inspect the run before retrying.
- **Missing detail.** Check for a context-limit notice in the candidate panel, review the chapter card and earlier text, and specify the facts this scene must carry forward.

## For contributors

Trace a request through the [task mirror](../electron/codex-project-mirror.js), [session and fallback handling](../electron/codex-agent-gateway.js), [candidate panel](../src/components/InlineCodexPanel.vue) and [application of accepted changes](../electron/services/candidate-applicator.js). After [local setup](../CONTRIBUTING.md), run the focused tests.

```bash
node --test tests/codex-project-mirror.test.js tests/codex-agent-gateway.test.js tests/codex-repository.test.js tests/codex-components.test.js
```

[Report a Codex issue](https://github.com/qimiaojiyihou/novel-studio/issues/new?template=02-codex.yml) · [Report a security issue privately](../SECURITY.md)
