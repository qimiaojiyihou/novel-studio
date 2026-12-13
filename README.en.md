# Novel Studio

[简体中文](README.md) · **English**

[![CI](https://github.com/qimiaojiyihou/novel-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/qimiaojiyihou/novel-studio/actions/workflows/ci.yml?query=branch%3Amain)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

Novel Studio is a local-first desktop app for writing long-form fiction. Keep the chapter outline beside your manuscript, trace a clue back to an earlier scene, and check which characters know a secret before you write the reveal.

[Download for Apple Silicon Macs](https://github.com/qimiaojiyihou/novel-studio/releases/download/v0.1.1/Novel-Studio-0.1.1-macos-arm64.zip) · [Release notes](https://github.com/qimiaojiyihou/novel-studio/releases/tag/v0.1.1) · [Watch the demo](#from-outline-to-manuscript) · [Run from source](#local-development)

![The Tide Post Office in Novel Studio, with chapters on the left, the manuscript in the center, and the chapter goal, three scenes and style notes on the right](.github/assets/writing.png)

## Get started

The desktop interface is in Simplified Chinese. The Chinese labels below match the controls in the app.

1. **Install the app.** [Release v0.1.1](https://github.com/qimiaojiyihou/novel-studio/releases/tag/v0.1.1) includes a macOS build for Apple Silicon. Unzip the archive and drag `Novel Studio.app` into Applications. The build is ad hoc signed and has not been notarized by Apple. macOS may block the first launch. On other platforms, [run from source](#local-development).
2. **Create a book.** Click the current book title in the left sidebar and select “＋ 新建作品 · 小说 / 短故事” (New project). Choose 小说 (Novel), then add a title and premise. Start typing in 正文 (Manuscript), or open 章节卡 (Chapter card) to decide what should change by the end of the chapter.
3. **Connect a model if you want writing assistance.** You can write and save versions without setting up a model. Choose a provider per book or enable per-request selection in settings.

<details>
<summary>Verify the macOS download</summary>

Run this command in the download directory and compare the digest with [SHA256SUMS.txt](https://github.com/qimiaojiyihou/novel-studio/releases/download/v0.1.1/SHA256SUMS.txt) from the same release.

```bash
shasum -a 256 Novel-Studio-0.1.1-macos-arm64.zip
```

</details>

## From outline to manuscript

> On the day the post office closed, Xu Cheng received a letter postmarked tomorrow.

In *The Tide Post Office*, Xu Cheng has until the last ferry leaves to find out where the postmark came from. The demo follows her goal from 章节卡 (Chapter card) to 场景计划 (Scene plan), then back to 正文 (Manuscript). The postmark reads July 5. She unfolds the tide table and finds today's date.

![A 16-second demo of focus mode showing the chapter card, the first scene plan, and the writer typing “July 4.” at the end of the manuscript and saving a version](.github/assets/demo.gif)

To try a different take, click 保存版本 (Save version) and choose what the model should work from.

| Writing task | What to use |
| --- | --- |
| Try a fresh opening with the same outline | 从规划起稿 (Draft from plan) uses story notes, the plan and earlier chapters. It excludes the current chapter’s prose. |
| Continue a passage | Place the cursor where the new text should start and choose 从光标续写 (Continue from cursor). |
| Keep the key facts but rethink the action and dialogue | 整章重写 (Rewrite chapter) includes the current draft as a reference. |
| Revise a single exchange | Select the passage, describe the change and review the proposed edit. |

Generated prose appears as a candidate. Compare it with your manuscript and decide whether to accept it. Open 版本历史 (Version history) to revisit earlier saves.

## Characters and continuity

Xu Cheng recognizes her father's handwriting. Her childhood friend Gu Zhou knows when her father last set sail. Map their connections in 人物与关系 (Characters and relationships). Use 知识与连续性 (Knowledge and continuity) to track clues, open plot threads and who knew what at each point in the story.

![Five characters in the relationship graph, including Xu Cheng, her childhood friend Gu Zhou, her father Xu Yuanshan and her mentor Chen](.github/assets/graph.png)

The screenshots and GIF were captured in Novel Studio v0.1.1 using a separate library with a fictional demo project, *The Tide Post Office*.

## Storage and integrations

Novel Studio stores manuscripts, plans and versions locally in SQLite. When you use an external model or text detection service, the selected service receives the relevant text. The release does not bundle a local writing model.

The following technical guides are in Chinese.

- [Codex integration](docs/CODEX_AGENT.md) covers Agent Client Protocol (ACP) sessions, component verification, approvals and `codex exec` fallback. Novel Studio also supports Antigravity, Claude Code and OpenAI-compatible APIs.
- [Local APIs](docs/external-library-api.md) distinguish assistants bound to one book from management tools with library-wide access. With the app running, use `node scripts/library-client.mjs catalog` from the repository root to list library operations.
- [Creative Packs](docs/CREATIVE_PACK.md) define prompts, structured outputs, workflows and evaluation cases. See the [general long-form pack](creative-packs/general-longform) for a working example.

## Local development

The desktop app uses Electron, Vue 3 and Vite. Use Node.js 24 and npm to match [CI](.github/workflows/ci.yml). Building the Go service and packaging the app also require [Go 1.26 or later](services/go/go.mod).

```bash
git clone https://github.com/qimiaojiyihou/novel-studio.git
cd novel-studio
npm ci
npm ci --prefix reader-service --ignore-scripts
npm run build:creative-packs
npm run build:codex
npm run build:go
npm run dev
```

### Verify and package

Run these commands from the repository root after the setup above.

```bash
npm run verify:codex
npm run check
npm test
npm run build
```

CI uses Chrome for the reader rendering test on macOS, Ubuntu and Windows. A skipped test fails CI. To run that test locally, set `READER_CHROMIUM_PATH` to the full path of your Chrome or Chromium executable before running `npm test`. Without it, the browser test is skipped locally.

Run `npm run build:app` to package the desktop app for your current platform. Build artifacts appear in `release/`.

## Contributing

When [reporting an issue](https://github.com/qimiaojiyihou/novel-studio/issues), include your operating system, app version, steps to reproduce, and expected and actual behavior. Use a short fictional sample and remove credentials and private manuscripts from logs. In pull requests, describe the change and how you tested it. For library migrations or changes to how candidates are applied, cover existing data and failure recovery.

## License

Novel Studio’s original code, documentation, tests, skills and creative packs are licensed under the [Apache License 2.0](LICENSE). The license excludes authors’ manuscripts, imported reference books and content supplied by external services.

Third-party components and quoted materials retain their own terms. See [Third-party notices](THIRD_PARTY_NOTICES.md) for details on book source configurations, research materials and bundled runtimes.
