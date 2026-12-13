# Novel Studio

[![CI](https://github.com/qimiaojiyihou/novel-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/qimiaojiyihou/novel-studio/actions/workflows/ci.yml?query=branch%3Amain)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

Novel Studio is a local-first desktop app for long-form fiction. Authors can plan scenes, track continuity, compare drafts and decide which changes enter the manuscript. The app integrates Codex through the Agent Client Protocol (ACP) and exposes local APIs for book-specific assistants and library management.

Novel Studio 是本地优先的长篇小说创作桌面应用。作者可以在同一书库里管理故事设定、场景计划和正文版本，逐章核对人物知情范围、伏笔和前后情节。

## 从章卡到正文

1. 建立作品，整理人物关系、世界观和情节弧，给章节和场景写下目标、转折与收束位置。
2. 选择从规划起稿、基于现稿重写或只修改选区。从规划起稿时，模型读取规划和前文，排除目标章现稿。
3. 对照候选稿与正式正文的差异，确认后采用。通过版本历史回看旧稿，结合连续性审查核对后续章节。

书库使用本机 SQLite 保存。调用外部模型或检测服务时，相关文本会发送给所选服务。可按书选择执行方式，也可在设置中开启单次模型选择。

## 集成与扩展

- [Codex 接入](docs/CODEX_AGENT.md) 介绍 ACP 会话、组件校验、审批和 `codex exec` 回退条件。应用也支持 Antigravity、Claude Code 和 OpenAI 兼容接口等执行方式。
- [本机接口](docs/external-library-api.md) 说明书籍助手如何访问绑定作品，以及管理工具如何跨书操作。应用运行时，在仓库根目录执行 `node scripts/library-client.mjs catalog` 可查看全库操作清单。
- [Creative Pack](docs/CREATIVE_PACK.md) 定义提示词、结构化输出、工作流和评测用例。通用包源码位于 [creative-packs/general-longform](creative-packs/general-longform)。

## 本地开发

桌面端使用 Electron、Vue 3 和 Vite。按 [CI 配置](.github/workflows/ci.yml) 使用 Node.js 24 和 npm。构建 Go 服务和桌面安装包还需要 [Go 1.26](services/go/go.mod) 或更高版本。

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

### 验证与打包

在仓库根目录运行组件校验、语法检查、回归测试和前端构建。

```bash
npm run verify:codex
npm run check
npm test
npm run build
```

三个 CI 平台都使用预装的 Chrome 运行阅读器渲染测试，任何测试被跳过都会导致 CI 失败。本地复现时，将 `READER_CHROMIUM_PATH` 设为 Chrome 或 Chromium 可执行文件的完整路径后运行 `npm test`。未设置该变量时，本地会跳过浏览器测试。

执行 `npm run build:app` 生成当前平台的桌面发行包，产物位于 `release/`。发行包不附带本地正文模型。

## 参与维护

请在 [Issues](https://github.com/qimiaojiyihou/novel-studio/issues) 附上操作系统、应用版本、复现步骤、预期和实际结果。涉及书稿时请使用虚构的最小示例，提交日志前移除凭据和私人正文。提交 Pull Request 时请说明改动及验证方式，涉及书库迁移或候选稿写入时请覆盖旧数据和失败恢复场景。

## 许可证 · License

Novel Studio's original code, documentation, tests and creative packs are licensed under the [Apache License 2.0](LICENSE). Third-party material remains subject to its own terms. This license grants no rights to authors’ manuscripts or imported books.

本项目的原创代码、文档、测试、技能和创作包采用 [Apache-2.0](LICENSE)。项目许可证不涵盖用户书稿、导入的参考小说或外部服务提供的内容。

第三方组件和引用材料沿用各自条款。书源配置、研究资料和随包运行时的具体范围见 [第三方声明](THIRD_PARTY_NOTICES.md)。
