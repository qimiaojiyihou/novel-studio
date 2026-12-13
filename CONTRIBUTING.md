# 参与 Novel Studio · Contributing

[中文](#中文) · [English](#english) · [报告问题 / Open an issue](https://github.com/qimiaojiyihou/novel-studio/issues/new/choose) · [安全报告 / Security](SECURITY.md)

## 中文

欢迎改进写作流程、文档、翻译和测试。先[搜索已有 Issue](https://github.com/qimiaojiyihou/novel-studio/issues)，相同问题可补充复现条件。选用故障、Codex 集成或功能建议模板。可能暴露书稿、凭据或跨书权限的问题请走[私密报告](SECURITY.md)。

### 从源码开始

1. Fork 仓库，从最新的 `main` 创建主题分支。按[本地开发](README.md#本地开发)安装 Node.js 24、npm、Go 1.26 或更新版本，并构建创作包、Codex 运行时和 Go 服务。
2. **先隔离书库。** 应用会打开本机数据目录。用本文下方的命令替代普通的 `npm run dev`，在临时目录里放入虚构的测试作品。该变量仅隔离应用数据，外部 CLI 仍可能使用你的账号并产生费用。自动化测试优先使用本地模拟服务。
3. 提交前从仓库根目录运行[验证命令](#checks)。CI 在 macOS、Ubuntu 和 Windows 上使用真实 Chrome，要求零跳过。先将 `READER_CHROMIUM_PATH` 设为 Chrome 或 Chromium 可执行文件的绝对路径。

### 提交 Pull Request

- 描述读者或作者遇到的问题、改动范围、复现和验证步骤，明确哪些平台已测。界面变动可附脱敏截图。
- 修复缺陷时增加能重现原问题的回归测试。书库迁移要验证旧数据和中断恢复。候选稿变动要覆盖接受、放弃和来源已变更。涉及接口时核对单书与全库的权限范围。
- 保持改动集中。排除本机书库、导出文件、登录配置、组件缓存、生成包和私人素材。只提交有权贡献的内容，遵守 [Apache-2.0](LICENSE) 和[第三方声明](THIRD_PARTY_NOTICES.md)。

## English

Contributions to writing workflows, documentation, translations and tests are welcome. [Search existing issues](https://github.com/qimiaojiyihou/novel-studio/issues) before opening a bug, Codex integration report or feature request. Report potential data exposure, credential leaks and access-control issues [privately](SECURITY.md).

### Run a development copy

1. Fork the repository and branch from the latest `main`. Follow [Local development](README.en.md#local-development) for Node.js 24, npm, Go 1.26 or later, the creative packs, the Codex runtime and the Go service.
2. **Use an isolated library.** Replace the usual `npm run dev` step with one of the commands below. Use fictional data. The temporary directory isolates app data only. External CLIs can still use your account and incur charges. Prefer local stubs for automated tests.
3. Run the [checks](#checks) from the repository root. Set `READER_CHROMIUM_PATH` to the absolute path of a Chrome or Chromium executable first. CI requires zero skipped tests on macOS, Ubuntu and Windows.

### Pull requests

- Explain the user-visible problem, scope, reproduction steps, tests and platforms covered. Include redacted screenshots for UI changes where helpful.
- Add regression coverage for bug fixes. For migrations, test older data and interrupted upgrades. For candidate changes, cover acceptance, rejection and a stale source. For API changes, verify book and library permissions separately.
- Keep the diff focused. Exclude personal libraries, exports, credentials, component caches, builds and private material. Contribute work you have the right to share under [Apache-2.0](LICENSE) and respect the [third-party notices](THIRD_PARTY_NOTICES.md).

## Isolated development

**macOS / Linux**

```bash
demo_dir="$(mktemp -d)" && NOVEL_STUDIO_TEST_USER_DATA="$demo_dir" npm run dev
```

**Windows PowerShell**

```powershell
$demo = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString())) -ErrorAction Stop
$previous = $env:NOVEL_STUDIO_TEST_USER_DATA
try {
  $env:NOVEL_STUDIO_TEST_USER_DATA = $demo.FullName
  npm run dev
} finally {
  $env:NOVEL_STUDIO_TEST_USER_DATA = $previous
}
```

## Checks

```bash
npm run verify:codex
npm run check
npm test
npm run build
```

Go 服务改动还应运行以下命令。For Go service changes, also run the following command.

```bash
go -C services/go test ./...
```

[CI](.github/workflows/ci.yml) · [Codex 集成](docs/CODEX.md) · [Codex guide](docs/CODEX.en.md) · [Local APIs](docs/external-library-api.md)

## Windows 发布 · Windows releases

维护者在 `main` 手动运行 [Windows installer](.github/workflows/windows-installer.yml)，传入与 `package.json` 版本一致的发行标签。核对检出的提交、静默安装和启动结果。对已有 `SHA256SUMS.txt` 的可更新 Release，运行 [Publish tested Windows installer](.github/workflows/publish-windows.yml)，填入相同标签、构建运行 ID 和安装步骤输出的 **EXE** 的 SHA-256。Actions 压缩包另有摘要。发布后核对附件并更新发行说明。

Maintainers can dispatch **Windows installer** on `main` with a release tag matching the package version. Check the resolved commit, installation and startup results. For an existing mutable release with `SHA256SUMS.txt`, dispatch **Publish tested Windows installer** with the same tag, build run ID and the **EXE** SHA-256 from the installation step. The artifact ZIP has a separate digest. Verify the assets and update the release notes.

## Privacy before publishing

Use a GitHub noreply address for commits. Keep manuscripts, database copies, credentials, local deployment notes and test recordings outside the checkout. Use fictional data for tests and screenshots. Only the two public reader fixtures in `exports/` are tracked. Run `node scripts/check-privacy.mjs` and `gitleaks git --redact=100 --log-opts="--all --full-history -m" .` before publishing.

The optional reading service requires your own `READER_ORIGIN` (an HTTPS origin without a path) and a random `READER_ADMIN_TOKEN`. Enter the same address and token in the desktop reading settings. Keep both in local configuration.
