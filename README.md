<div align="center">
  <img src="public/mark.svg" width="72" height="72" alt="PostHub" />
  <h1>PostHub</h1>
  <p><strong>把草稿、素材和发布日历放在自己的电脑上。</strong></p>
  <p>A local-first social publishing studio with a calendar, a persistent queue and optional MCP tools.</p>
  <p>
    <a href="https://github.com/FelixJiashengFu/PostHub/actions/workflows/checks.yml"><img alt="Checks" src="https://github.com/FelixJiashengFu/PostHub/actions/workflows/checks.yml/badge.svg" /></a>
    <img alt="Node.js 24+" src="https://img.shields.io/badge/Node.js-24%2B-177654" />
    <img alt="SQLite" src="https://img.shields.io/badge/storage-SQLite-2457DB" />
    <img alt="MCP" src="https://img.shields.io/badge/MCP-stdio-19233B" />
  </p>
  <p><a href="#快速开始">快速开始</a> · <a href="#平台能力">平台能力</a> · <a href="docs/mcp.md">连接 AI 助手</a> · <a href="docs/README.en.md">English</a></p>
</div>

![PostHub 中文创作台，编辑一篇海洋科普图文并查看预览](docs/images/studio.png)

PostHub 是一款给个人创作者使用的中英文 Web 应用。你可以把同一篇图文发往多个渠道，也可以从一篇帖子复制出不同版本，分别调整标题、文案、横竖版视频和时间。每个渠道独立记录结果，部分失败时只重试失败项。

截图中的文章与排期是本地演示数据。全新工作区没有预置帖子、社交账号或发布任务。

## 1.2 版

- **发布日历**：同一天帖子较多时，右侧议程默认只显示前 6 条，可展开全部或收起，长列表不再拉长页面。
- **全部帖子与素材库**：标签页显示各状态或分类的数量；有搜索或筛选条件时可一键清除；空结果会区分「筛选无结果」与「确实为空」。
- **渠道管理**：自动发布配置表单的每个字段在中英文界面下都有名称和填写说明，输入框提供占位示例（placeholder），密钥类字段可切换显示或隐藏。支持字段包括 X（`X_USER_TOKEN`）、Bluesky（`BLUESKY_HANDLE`、`BLUESKY_APP_PASSWORD`）、Mastodon（`MASTODON_URL`、`MASTODON_ACCESS_TOKEN`）、Telegram（`TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`）、YouTube（`YOUTUBE_CLIENT_ID`、`YOUTUBE_CLIENT_SECRET`、`YOUTUBE_REFRESH_TOKEN`、`YOUTUBE_PRIVACY_STATUS`）、Instagram（`INSTAGRAM_USER_ID`、`INSTAGRAM_ACCESS_TOKEN`）、Facebook（`FACEBOOK_PAGE_ID`、`FACEBOOK_PAGE_TOKEN`）、Threads（`THREADS_USER_ID`、`THREADS_ACCESS_TOKEN`）、LinkedIn（`LINKEDIN_PERSON_ID`、`LINKEDIN_ACCESS_TOKEN`）和 Pinterest（`PINTEREST_BOARD_ID`、`PINTEREST_ACCESS_TOKEN`）。凭据仍保存在本机明文 `~/.posthub/channels.json`（新建时权限 `0600`）。
- **创作台**：所选渠道字数超限时，「发布提示」会列出超出字数的渠道与超出的字数，不阻止先保存草稿；复制文案后，图标或按钮显示已复制反馈；在文本框内按 ⌘/Ctrl+Enter 会触发主按钮（发布、排期或准备网页发布），与点击主按钮一样先弹出确认。未选择可发布渠道或内容为空时，沿用主按钮的校验提示。
- **发布统计**：修正「本地试发成功」的统计口径，现在按所选 7 天统计，与「外部发布成功」和说明文字一致。
- **版本与展示**：版本号统一为 1.2.0（`package.json`、服务健康检查与 MCP 客户端）；「个人工作区」弹窗底部显示当前版本；Mac 应用的帮助菜单新增「查看更新 / Check for Updates」，可打开 [GitHub Releases](https://github.com/FelixJiashengFu/PostHub/releases/latest) 页面。
- 中英文界面、液态玻璃侧栏、本地试发、发帖前的[网页账号核对](docs/browser.md)（检测到切号时中止）与 Bluesky OAuth 保持不变；[MCP 工具](docs/mcp.md)仍支持按需启动、受限目录素材导入、分平台视频草稿和网页回执，每项能力独立开启。
- 队列并发与补发沿用 1.1：不同渠道最多 3 路并行、同一渠道按顺序发送，休眠、关机或停止服务期间错过的任务会在恢复后补发；HTTP 304 与 Mac Universal DMG/PKG 安装包同样保留。[1.1 的性能测试](docs/performance.md)可作参考，本版未重新测量性能。

## 快速开始

**Mac 版** · [下载 DMG](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/PostHub-v1.2.0-macOS-Universal.dmg) · [下载 PKG](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/PostHub-v1.2.0-macOS-Universal.pkg) · [SHA-256](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/SHA256SUMS.txt)

适用于 macOS 13.5 及以上版本，包含 Apple Silicon 和 Intel 两种架构，已内置 Node.js。任选一种格式即可。打开 DMG 后，将 PostHub 拖到「应用程序」，推出镜像，再打开应用。也可以用 PKG 安装到 `/Applications`。

应用采用 ad hoc 本机签名，PKG 未签名，两个安装包均未经过 Apple 公证，系统可能拦截。请先核对文件校验值，并参考 [Apple 官方说明](https://support.apple.com/zh-cn/102445)。关闭窗口后仍会运行，按 ⌘Q 退出。应用会复用已有的同版本本机服务，数据保留在 `~/.posthub`。详见 [Mac 版使用与构建](packaging/macos/README.md)。

**从源码运行**需要 [Node.js](https://nodejs.org/) 24 或更新版本及 npm。无需注册 PostHub 账号或部署云数据库。

```sh
git clone https://github.com/FelixJiashengFu/PostHub.git
cd PostHub
npm ci
npm run build
npm start
```

打开 [127.0.0.1:4783](http://127.0.0.1:4783)。在 macOS 上也可以双击项目里的 **PostHub.command**，它会在缺少依赖或构建产物时准备环境并打开浏览器。

1. **试发一条图文。** 保留默认的「本地试发」，输入一段文字，点示例图上的「使用此图」。点击「本地试发」并确认后，可在「全部帖子」看到本机回执。这个过程不向社交平台发送任何内容。
2. **接入账号。** 在「渠道管理」填写平台签发的开发者凭据，或参考 [.env.example](.env.example) 使用环境变量。配置状态只表示参数已填写，平台会在请求时核验授权。每个平台支持一个目标账号、频道或图板。
3. **排期或发布。** 选中目标平台。可以先存为草稿，再在编辑器底部设置时间。确认前核对账号、素材和可见性。草稿不会自动发送。
4. **复核结果。** 帖子详情按渠道显示状态和回执。若连接中断或结果未知，先在平台确认是否已发出，再决定是否重试。删除本地记录不会撤回远端帖子。

## 平台能力

| 渠道 | 自动发布内容 | 需要留意 |
| --- | --- | --- |
| X、Bluesky、Mastodon | 文字、最多 4 张图片或 1 个 MP4 | 字数、文件大小、账号权限各异 |
| Telegram | 文字、图片、视频或媒体组 | 机器人需拥有目标聊天或频道的发送权限 |
| YouTube | 单条视频 | 首行作为标题，默认私享 |
| Instagram | 单条 Reels 视频 | 专业账号，需关联 Facebook 公共主页 |
| Facebook、Threads、LinkedIn | 文字 | 分别面向公共主页、Threads 账号和个人动态 |
| Pinterest | 单张图片及描述 | 发布至指定图板 |

- [X、Bluesky、Mastodon、Telegram、YouTube 接入步骤](docs/connections.md)
- [Instagram、Facebook、Threads、LinkedIn、Pinterest 接入步骤](docs/social.md)
- [按需查询 Bluesky、Mastodon、YouTube 的互动数据](docs/metrics.md)

**网页辅助渠道**包括小红书、抖音、哔哩哔哩、微信视频号和 TikTok。在「渠道管理」关联网页账号后，可先保存草稿，再通过帖子详情核对身份并前往官方页面发布。未配置浏览器连接器时，仍可复制文案、导出 ZIP 并自行上传。ZIP 内包含按顺序编号的素材和 UTF-8 格式的 `caption.txt`。

素材库支持 JPG、PNG、WebP、MP4、MOV 和 WebM，单文件最大 1 GiB，每篇最多 10 份。各渠道有更严格的上传限制。PostHub 保留原文件，发布前请自行确认尺寸、编码和元数据。需要 AI 内容披露、品牌合作标记等选项时，使用平台原生发布界面。

## 发布日历

![按日期查看待发布的本地演示帖子](docs/images/calendar.png)

- 点日期查看安排，点具体条目查看内容。可以将尚未开始发送的任务改期，或取消排期并转回草稿。
- 页面使用浏览器本地时间，数据库存储 UTC 时间。后台约每 2.5 秒检查一次任务。不同渠道最多 3 路并行，同一渠道保持顺序。
- **定时发布依赖本机服务运行。** 可以关掉网页。休眠、关机或停止服务期间错过的任务会在恢复后补发。请勿在有待发任务时更换环境变量中的目标账号。
- 「发布统计」按所选 7 天区分本地试发与外部成功投递。单帖互动数据需在详情页手动查询，只有平台实际返回的字段才会显示。

## 连接 AI 助手

按 [MCP 配置指南](docs/mcp.md) 将 `mcp/index.mjs` 接入 Codex 或 Claude Desktop。AI 助手可以读取授权给它的工作区内容、挑选已有素材并撰写草稿。默认关闭定时和立即发布工具。需要按画幅批量准备草稿时，可参考[视频分发清单](docs/browser.md#可复用的视频分发清单)。

> 用 PostHub 找到文件名包含「海岸」的图片，给 X 和 Bluesky 写一条不超过 100 个汉字的科普草稿。保存后让我预览，不要发布。

## 数据与运行边界

| 内容 | 默认位置 |
| --- | --- |
| 帖子、排期、发布结果 | `~/.posthub/posthub.sqlite` |
| 上传的素材 | `~/.posthub/media/` |
| 在页面保存的渠道配置 | `~/.posthub/channels.json` |
| 网页账号标识与核对时间 | `~/.posthub/browser-accounts.json` |
| Bluesky 授权文件 | `~/.posthub/bluesky-oauth.json` |
| 自定义视频分发清单 | `~/.posthub/video-plan.json` |

此版本面向可信的个人电脑，只监听 `127.0.0.1`，没有多用户登录隔离。本机程序可以访问本地 API。请勿将端口转发或代理到公网。界面保存的凭据是本机明文文件，在 macOS 和 Linux 上新建时权限为 `0600`。也可使用环境变量。不要将数据目录、凭据、素材或带有私密内容的截图提交到仓库。

设置 `POSTHUB_PORT` 可更换端口，`POSTHUB_DATA_DIR` 可指定仓库之外的绝对路径。每个数据目录只运行一个实例。按 Control+C 停止服务后，备份整个数据目录。恢复旧备份前请确认其中没有已在其他设备发过的排期。

## 开发与验证

前端采用 React、TypeScript 和 Vite，服务端使用 Node.js、Express 和内置 SQLite。发布适配器位于 [server/providers](server/providers) 和 [server/social.mjs](server/social.mjs)，调度逻辑位于 [server/queue.mjs](server/queue.mjs)。

```sh
npm run dev      # 构建并启动
npm run watch    # 可选，在另一个终端监听前端修改并重新构建
npm test         # 队列、HTTP、MCP、配置、平台请求和互动数据
npm run test:ui  # 对已构建的应用运行浏览器测试
npm run check    # 构建并运行上述两组测试
npm run bench    # 隔离工作区合成性能测试
npm run stage -- /path/to/new-folder  # 构建后将运行文件和生产依赖放入新目录
```

本机界面测试使用已安装的 Chrome。CI 使用 Playwright 安装的 Chromium。浏览器测试使用临时数据目录。平台适配器测试使用模拟响应，无法证明某个真实账号已具备发布权限，也不依赖真实凭据。

## 组件与致谢

侧栏采用 [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) 的 GlassLens，按[上游 MIT 许可](src/components/liquid-glass/LICENSE)保留原始文件和版权声明。字体为 Manrope，图标来自 Lucide 与 Simple Icons。平台名称及标识归各自权利人所有。

## English

[Read the English setup and usage guide](docs/README.en.md) · [Preview the English interface](docs/images/studio-en.png)
