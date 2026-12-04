# Novel Studio 外部接口

Novel Studio 运行时提供两个本机 HTTP 入口。Codex、Antigravity 和其他本机进程都可以调用。升级后从作品菜单再打开一次本书项目，即可刷新书籍助手脚本。

| 使用者 | 获取操作清单 | 权限 |
| --- | --- | --- |
| 专属书籍助手 | 在书籍目录执行 `node .agents/skills/novel-studio-operator/scripts/operate.mjs book.catalog` | 当前绑定书的资料、参考书、版本、候选、审稿与定稿 |
| 全库管理工具 | 在应用资源目录执行 `node scripts/library-client.mjs catalog` | 跨书管理、导入导出、创作任务、模型配置和阅读站发布 |

macOS 正式安装的管理脚本在 `/Applications/Novel Studio.app/Contents/Resources/scripts/library-client.mjs`。Windows 安装目录下为 `resources/scripts/library-client.mjs`。脚本自动查找运行中实例的本机配置。管理凭据只供可信的本机管理程序使用，权限覆盖整个书库。书籍工作区只分发本书绑定。

## 全库操作

运行 `node scripts/library-client.mjs projects:list` 获取项目 ID。命令中 `--input` 指向 JSON 文件。参数沿用桌面业务接口；按 ID 的接口接收 JSON 字符串（如 `project:archive`、`project:backup-data`），多字段操作接收 JSON 对象。以脚本输出的操作清单为准。

例如把以下 JSON 存为 `book.json`，再执行 `node scripts/library-client.mjs project:create --input book.json --request-id create-book-001 --confirm`。

```json
{"title":"新作品","genre":"悬疑","idea":"一封迟到的信"}
```

自动化导入正文用 `project:import-document`，传 `{"format":"txt","title":"书名","text":"正文"}`。DOCX 用 base64 字段传文件内容。导出用 `project:export-document`，传 projectId 和 format，响应含 text 或 base64。完整作品备份走 `project:backup-data`，将返回的 JSON 原样交给 `project:restore-data` 会创建独立副本。带 `-file` 的操作仍使用系统文件对话框。阅读站发布和下架沿用应用内确认。

通过 HTTP 调用时，用管理目录 `library.json` 指向的 serverFile 获取当前回环地址，将管理 token 放在 Bearer 请求头，向 `/v1/library` POST JSON。请求含 operation、可选 input；写操作另需 confirm 为 true 和稳定 requestId。首次成功返回 result 和 receipt。超时后用同一 ID 查询 `receipt`；提交相同请求会返回已有回执。应用重启前尚未完成的请求标记为 interrupted，核对书库现状后再决定是否重试。回执只保存操作名、请求摘要与状态。

单书 HTTP 入口是 `/v1/call`，凭据由作品菜单绑定。使用 `book.read` 和 `book.edit` 时在 input 中传 action、data，并遵循本书来源摘要和确认要求。详见书籍助手的 references/workflows.md。本机管理请求体上限为 128 MiB，单书入口为 2 MiB，更大的文件可以使用桌面文件选择流程。

章节从规划起稿时，`run.start-inline` 或全库的 `agent:start-inline` 输入包含 `task:"chapter"`、`sourceMode:"plan"`、章节 ID 和 `target:{"kind":"manuscript","targetId":"章节ID"}`。此模式独立启动会话并排除本章现稿。`freshStart` 控制会话是否复用，与使用现稿的写作方式分别设置。常规整章重写传 `intent:"rewrite"`，选区改稿沿用 `task:"rewrite"`。

## 导入参考小说、送检和读回结果

全库工具使用同一个 projectId 定位书籍，检测操作还需 chapterId。以下命令在应用资源目录下运行。ref.json 放 projectId，可选 analyzeWith 为 codex 或 app_model；chapter.json 放 projectId 和 chapterId。

```sh
node scripts/library-client.mjs references:import-document --input ref.json --file "/路径/参考书.docx" --confirm --request-id import-reference-001
node scripts/library-client.mjs zhuque:detect --input chapter.json --confirm --request-id detect-chapter-001
node scripts/library-client.mjs zhuque:result --input chapter.json
```

书籍助手对应 `references.import`、`zhuque.detect`、`zhuque.get`。专用上传路由为 `POST /v1/book-import`，使用原有单书凭据和请求信封，只接收 references.import。文件内容为 base64，请求体上限 16 MiB，解码后的单文件上限 10 MiB。TXT、Markdown 和 DOCX 沿用桌面解析器。导入报告含 added、skipped；有分析但模型调用失败时查看 analysisError。

送检时使用应用已配置的朱雀密钥和目标章节的已保存正文。读取返回最近一次检测的比例、分段文本和标签、检测时间、正文摘要及 stale；从未检测时返回 null。修改正文后，先前结果标记为 stale，读取操作本身不会消费检测额度。

### 人工检测与本稿状态

书籍助手用 `zhuque.status`，全库工具用 `zhuque:status`。顶层 `passed` 表示当前正文已完成人工或朱雀检测，`sources` 列出当前稿实际完成的方式（`manual`、`zhuque`）。旧稿报告仍可读取，其 `stale` 为 true。

确认人工核对的正文版本后，用状态中的 `manualCheck.currentDigest` 作为 `expectedDigest`。书籍助手调用 `zhuque.mark-manually-checked`，传 chapterId、expectedDigest、confirm:true 和 reason，并附请求 ID。全库工具的 mark.json 填 projectId、chapterId 和 expectedDigest：

```sh
node scripts/library-client.mjs zhuque:status --input chapter.json
node scripts/library-client.mjs zhuque:mark-manually-checked --input mark.json --confirm --request-id manual-check-001
```

人工标记只在本机记录对应正文版本。再次读取状态即可核对结果。

## 书籍模型与任务路由

书籍助手用 `book.read` 调用 `models:book-load` 读取当前书的有效模型、独立审稿和所有任务槽位，用 `models:book-options` 查询本机 Agent 的模型及推理强度，用 `book.edit` 调用 `models:book-save` 更新。全库工具支持同名操作，输入中显式提供 projectId。详见书籍助手 references/workflows.md 中的“本书模型与任务路由”。已有全局模型设置仍可通过全库工具管理。
