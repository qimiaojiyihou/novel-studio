# 安全政策 · Security policy

[私密报告漏洞 · Report a vulnerability privately](https://github.com/qimiaojiyihou/novel-studio/security/advisories/new)

## 中文

请通过上方 GitHub 私密入口报告可能泄露书稿、跨书访问、越权写入、凭据泄露或安装包与组件校验异常的问题。请勿在公开 Issue、讨论或 Pull Request 中披露漏洞细节。普通功能故障请用 [Issue 模板](https://github.com/qimiaojiyihou/novel-studio/issues/new/choose)。

### 报告范围

请注明受影响的发行版本或提交、操作系统和架构。优先说明[最新正式版](https://github.com/qimiaojiyihou/novel-studio/releases/latest)或 `main` 是否受影响。如果只在旧版发现问题，也请提交已有证据，保留原书库即可。涉及 Codex 时请同时注明应用版本、实际启用的 CLI 版本和 ACP 适配器版本。

### 请提供的信息

- 问题发生在哪个入口，预期的权限或数据边界是什么，实际发生了什么。
- 在独立、虚构的测试书库中复现的最少步骤，以及对保密性、数据完整性或可用性的影响。
- 可选的脱敏日志、截图、安装包文件名和 SHA-256。若有临时规避措施，可一并说明。

请勿上传真实书库、未发表正文、导入小说、完整运行镜像、登录文件、API 密钥、请求头或本机接口令牌。提示词和生成记录也可能含有正文。如果发现密钥已公开，请先在签发服务撤销或轮换，再提交脱敏报告。

维护者可在私密报告中与你核对复现条件、影响版本和修复验证。请在公开技术细节前通过该渠道协调披露时间。

## English

Use [GitHub private vulnerability reporting](https://github.com/qimiaojiyihou/novel-studio/security/advisories/new) for manuscript exposure, cross-book access, unauthorized writes, credential leaks, or installer and component integrity issues. Keep sensitive details out of public issues, discussions and pull requests. Use the [issue forms](https://github.com/qimiaojiyihou/novel-studio/issues/new/choose) for ordinary bugs.

### Scope and evidence

Include the affected release or commit, OS and architecture. If known, say whether the [latest stable release](https://github.com/qimiaojiyihou/novel-studio/releases/latest) or `main` is affected. Reports about older versions are welcome. You can submit existing evidence without upgrading your real library. For Codex, include the active CLI and ACP adapter versions in addition to the app version.

- Identify the entry point, expected permission or data boundary, and observed behavior.
- Describe the smallest reproduction in an isolated, fictional library and the impact on confidentiality, integrity or availability.
- Optionally include redacted logs, screenshots, an installer filename and SHA-256, or a temporary workaround.

Omit real databases, unpublished text, imported books, full task mirrors, login files, API keys, request headers and local API tokens. Prompts and generation records may contain private prose. Revoke or rotate exposed credentials at the issuing service before sharing a redacted report.

Use the private report to discuss reproduction, affected versions and fix verification with maintainers. Please coordinate disclosure there before publishing technical details.
