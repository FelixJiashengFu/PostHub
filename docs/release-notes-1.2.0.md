## PostHub v1.2.0

在自己的 Mac 上管理多平台草稿、素材和发布日历。这一版完善了发布日历、全部帖子、素材库与渠道表单的细节，并让创作台在发布前给出更清楚的提示。

### 下载与安装

两个安装包包含同一份 **Universal 应用**，兼容 Apple Silicon 和 Intel，最低系统版本设为 macOS 13.5，已内置 Node.js。任选一种即可。

| 下载 | 安装方式 |
| --- | --- |
| [DMG · 推荐](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/PostHub-v1.2.0-macOS-Universal.dmg) | 打开镜像，把 PostHub 拖入「应用程序」，推出镜像后启动 |
| [PKG · 安装向导](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/PostHub-v1.2.0-macOS-Universal.pkg) | 用系统安装器安装到 `/Applications`，不含安装脚本 |
| [SHA256SUMS.txt](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/SHA256SUMS.txt) | 核对安装包 SHA-256 校验值 |

**签名说明**　应用使用 ad hoc 本机签名，PKG 未使用 Developer ID Installer 签名，两个安装包均未经过 Apple 公证。macOS 可能阻止首次打开或安装。请核对下载来源与校验值，参阅 [Apple 官方说明](https://support.apple.com/zh-cn/102445)。也可以按[源码运行指南](https://github.com/FelixJiashengFu/PostHub/blob/v1.2.0/README.md#快速开始)使用 Node.js 启动。

发布前已运行构建、单元测试与浏览器端到端测试；平台适配器测试使用模拟响应。

### 这一版的变化

- **发布日历**：同一天帖子较多时，右侧议程默认只显示前 6 条，可展开全部或收起，长列表不再拉长页面。
- **全部帖子与素材库**：标签页显示各状态或分类的数量；有搜索或筛选条件时可一键清除；空结果文案区分「筛选无结果」与「确实为空」。
- **渠道管理**：自动发布配置表单的每个字段在中英文界面下都有名称和填写说明，输入框提供占位示例，密钥类字段可切换显示或隐藏。凭据仍保存在本机明文 `~/.posthub/channels.json`（新建时权限 `0600`）。
- **创作台**：所选渠道字数超限时，「发布提示」会列出超出字数的渠道与超出的字数，不阻止先保存草稿；复制文案后，图标或按钮显示已复制反馈；在文本框内按 ⌘/Ctrl+Enter 会触发主按钮（发布、排期或准备网页发布），与点击主按钮一样先弹出确认。未选择可发布渠道或内容为空时，沿用主按钮的校验提示。
- **发布统计**：修正「本地试发成功」的统计口径，现在按所选 7 天统计，与「外部发布成功」和说明文字一致。
- **版本与展示**：版本号统一为 1.2.0（`package.json`、服务健康检查与 MCP 客户端）；「个人工作区」弹窗底部显示当前版本；Mac 应用的帮助菜单新增「查看更新 / Check for Updates」，可打开 [GitHub Releases](https://github.com/FelixJiashengFu/PostHub/releases/latest) 页面。
- 中英文界面、液态玻璃侧栏、本地试发、网页账号核对、Bluesky OAuth、MCP 可选工具、队列并发与补发、HTTP 304 以及 Mac Universal DMG/PKG 安装包与 1.1 一致。[1.1 的性能测试](https://github.com/FelixJiashengFu/PostHub/blob/v1.2.0/docs/performance.md)可作参考，本版未重新测量性能。

自动发布配置表单目前支持以下字段：

| 平台 | 字段 |
| --- | --- |
| X | `X_USER_TOKEN` |
| Bluesky | `BLUESKY_HANDLE`、`BLUESKY_APP_PASSWORD` |
| Mastodon | `MASTODON_URL`、`MASTODON_ACCESS_TOKEN` |
| Telegram | `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID` |
| YouTube | `YOUTUBE_CLIENT_ID`、`YOUTUBE_CLIENT_SECRET`、`YOUTUBE_REFRESH_TOKEN`、`YOUTUBE_PRIVACY_STATUS` |
| Instagram | `INSTAGRAM_USER_ID`、`INSTAGRAM_ACCESS_TOKEN` |
| Facebook | `FACEBOOK_PAGE_ID`、`FACEBOOK_PAGE_TOKEN` |
| Threads | `THREADS_USER_ID`、`THREADS_ACCESS_TOKEN` |
| LinkedIn | `LINKEDIN_PERSON_ID`、`LINKEDIN_ACCESS_TOKEN` |
| Pinterest | `PINTEREST_BOARD_ID`、`PINTEREST_ACCESS_TOKEN` |

已有工作区继续使用 `~/.posthub`。启动时可能补发已到期任务，升级前建议先检查排期。关闭窗口可保持服务运行。按 ⌘Q 退出时，应用会停止自己启动的服务，保留原本就已运行的同版本服务。安装包不包含个人账号、媒体库或平台凭据。

[Mac 使用说明](https://github.com/FelixJiashengFu/PostHub/blob/v1.2.0/packaging/macos/README.md) · [账号关联](https://github.com/FelixJiashengFu/PostHub/blob/v1.2.0/docs/browser.md) · [MCP 配置](https://github.com/FelixJiashengFu/PostHub/blob/v1.2.0/docs/mcp.md)

## English

PostHub 1.2.0 keeps the same local-first workspace and universal Mac installers for Apple Silicon and Intel. This release polishes the Calendar, All posts, Media library, Channels and Studio.

**Calendar** now shows the first six items for a day and lets you expand or collapse the rest. **All posts** and the **Media library** show counts on their tabs, offer a single action to clear an active search or filter, and use empty-state copy that distinguishes “no matches” from an empty workspace. **Channels** now gives every automatic-publishing field a label in both interface languages and guidance, with placeholder examples on text inputs, and lets you reveal or hide secret fields. Credentials remain in plain text at `~/.posthub/channels.json`, with permissions `0600` when the file is created.

**Studio** warns in Publishing tips when selected channels exceed their character limits, naming each affected channel and the overage without blocking a draft save. Copy actions show a copied state, and pressing ⌘/Ctrl+Enter in the caption box triggers the primary action (Publish, Schedule or Prepare post) just like clicking the button: the confirmation dialog opens first, and the same validation applies when no publishable channel or content is selected. **Analytics** now uses the selected seven-day window for Local tests, matching the Sent to platforms metric and the explanatory text. The version is 1.2.0 in `package.json`, the health check and the MCP client; the Personal workspace dialog shows the current version at the bottom, and the Help menu includes Check for Updates, which opens [GitHub Releases](https://github.com/FelixJiashengFu/PostHub/releases/latest).

The bilingual interface, glass sidebar, Local test, browser profile checks, Bluesky OAuth, optional MCP tools, queue concurrency and catch-up, HTTP 304 responses for unchanged workspaces, and the universal DMG/PKG installers remain as in 1.1. Existing workspaces remain in `~/.posthub`; review scheduled posts before launching. Build, unit tests and browser end-to-end tests were run before release; platform adapter tests use simulated responses.

The app is ad hoc signed. The PKG is unsigned. Neither download is notarized by Apple, so macOS may block installation. Verify your download against `SHA256SUMS.txt` and consult [Apple’s guidance](https://support.apple.com/en-us/102445).

[English guide](https://github.com/FelixJiashengFu/PostHub/blob/v1.2.0/docs/README.en.md)
