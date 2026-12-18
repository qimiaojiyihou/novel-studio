# Novel Studio

**简体中文** · [English](README.en.md)

[![CI](https://github.com/qimiaojiyihou/novel-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/qimiaojiyihou/novel-studio/actions/workflows/ci.yml?query=branch%3Amain)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

Novel Studio 是一款本地优先的长篇小说创作桌面应用。写到第两百章时，你可以查清一封信最早出现在何处、谁读过它、还有哪条伏笔没收。写新章时，把场景计划放在正文旁边，随时对照人物目标和上一场留下的线索。

[Windows x64](https://github.com/qimiaojiyihou/novel-studio/releases/download/v0.1.2/Novel-Studio-0.1.2-windows-x64.exe) · [macOS Apple Silicon](https://github.com/qimiaojiyihou/novel-studio/releases/download/v0.1.2/Novel-Studio-0.1.2-macos-arm64.zip) · [发行说明](https://github.com/qimiaojiyihou/novel-studio/releases/tag/v0.1.2) · [写作演示](#从章卡到正文) · [Codex 专题](docs/CODEX.md) · [从源码运行](#本地开发)

![《潮汐邮局》的正文编辑器，左侧是章节目录，右侧的写作镜头列出本章目标、三场计划和文风要求](.github/assets/writing.png)

## 开始使用

1. **安装应用。** 在 [v0.1.2 发行页](https://github.com/qimiaojiyihou/novel-studio/releases/tag/v0.1.2) 选择对应的安装包。其他平台可[从源码运行](#本地开发)。
   - **Windows x64** 下载并核对 `.exe` 后运行安装程序。该版本没有 Windows 代码签名，系统可能提示发布者未知。
   - **macOS Apple Silicon** 解压 ZIP，将 `Novel Studio.app` 拖入“应用程序”。此包采用临时签名，未经 Apple 公证，首次打开时 macOS 可能会拦截。
2. **新建作品。** 点击左侧当前作品的书名，选择“＋ 新建作品 · 小说 / 短故事”。选“小说”，填入书名和故事想法。可以直接在“正文”动笔，也可以先打开“章节卡”，写下这一章结束时发生了什么变化。
3. **按需接入模型。** 手动写作和保存版本无需配置模型。使用 AI 辅助时，可按书选择执行方式，也可在设置中开启单次模型选择。

<details>
<summary>校验 Windows 和 macOS 下载包</summary>

在下载目录运行对应平台的命令，将 SHA-256 与同一版本的 [SHA256SUMS.txt](https://github.com/qimiaojiyihou/novel-studio/releases/download/v0.1.2/SHA256SUMS.txt) 核对。摘要不同请停止安装。

**Windows PowerShell**

```powershell
Get-FileHash .\Novel-Studio-0.1.2-windows-x64.exe -Algorithm SHA256
```

**macOS**

```bash
shasum -a 256 Novel-Studio-0.1.2-macos-arm64.zip
```

</details>

## 从章卡到正文

> 邮局关门的那天，许澄收到一封明天寄来的信。

在演示作品《潮汐邮局》里，许澄得赶在末班渡船开走前查清邮戳的来历。打开**章节卡**看她的目标，切到**场景计划**核对她发现了什么，再回到**正文**。信上盖的是七月五日，她摊开潮汐表，找到今天的日期。

![约 16 秒的实机演示，在专注写作中查看章节卡和第一场计划，回到正文末尾输入“七月四日。”并点击保存版本](.github/assets/demo.gif)

想试另一种写法时，可以先点**保存版本**，再选择模型要读的材料。

| 想做什么 | 操作方式 |
| --- | --- |
| 同一份规划，换一种开场 | **从规划起稿**会带入设定、规划和前文，排除本章现稿。 |
| 接着眼前这段往下写 | 把光标放在想接续的位置，选择**从光标续写**。 |
| 保留这版的关键事实，重新安排动作和对白 | **整章重写**会把本章现稿交给模型参考。 |
| 只调整一段对话 | 选中原文，说明要改的地方，再核对选区修改。 |

生成的正文先进入候选区。对照差异后，由你决定是否采用。需要找回之前保存的稿子时，打开**版本历史**。

## 人物与连续性

许澄认识父亲的笔迹，顾舟知道他最后一次出海的时间。两人从小一起长大，知道的事却不同。在**人物与关系**里查看两人的联系，在**知识与连续性**里记录线索、知情人和伏笔，审稿时就能核对角色何时得知了关键信息。

![《潮汐邮局》五人关系图，许澄与顾舟是发小，与许远山是父女，与陈伯是师徒](.github/assets/graph.png)

截图和动图均来自 Novel Studio v0.1.1 的独立演示书库。《潮汐邮局》为演示用虚构作品。

## 用 Codex 试写另一个版本

在“本书创作设置”里选择 **Codex · 创作 Agent**。比如，选中许澄核对日期的段落，让她先追问陈伯，再看潮汐表。打开“差异对比”，核对邮戳和当天的日期，最后决定是否接受候选。想在 Codex 客户端里继续处理这本书，可以从作品菜单打开专属任务。

[阅读 Codex 集成专题](docs/CODEX.md) · [会话、审批与组件更新](docs/CODEX_AGENT.md) · [报告集成问题](https://github.com/qimiaojiyihou/novel-studio/issues/new?template=02-codex.yml)

## 书库与集成

书稿、规划和版本保存在本机 SQLite 书库中。调用外部模型或检测服务时，相关文本会发送给所选服务。发行包不附带本地正文模型。

- 应用通过 Agent Client Protocol（ACP）接入 Codex，也支持 Antigravity、Claude Code 和 OpenAI 兼容接口等执行方式。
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

打包成功后，默认输出目录及其提交哈希、`build-*` 子目录按平台、架构和格式保留最新安装包。仅清理此前构建登记过且校验值未变的旧包和对应的 blockmap。生成 macOS ZIP 或 DMG 后会移除本次打包的临时应用。需要直接运行应用时可用 `npm run build:app -- --dir`。设置 `NOVEL_STUDIO_KEEP_BUILD=1` 可跳过本次清理。`release/v*/` 中的正式发布包和 `release/rollback/` 中的回滚备份独立保留。

## 参与维护

请从 [Issue 模板](https://github.com/qimiaojiyihou/novel-studio/issues/new/choose) 选择故障报告、Codex 集成或功能建议。[贡献指南](CONTRIBUTING.md) 介绍如何隔离测试书库、运行测试和提交 Pull Request。涉及书稿泄露、凭据或越权访问时，请按[安全政策](SECURITY.md)私密报告。

## 许可证 · License

本项目的原创代码、文档、测试、技能和创作包采用 [Apache-2.0](LICENSE)。项目许可证不涵盖用户书稿、导入的参考小说或外部服务提供的内容。

第三方组件和引用材料沿用各自条款。书源配置、研究资料和随包运行时的具体范围见 [第三方声明](THIRD_PARTY_NOTICES.md)。
