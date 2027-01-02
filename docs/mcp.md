# 让 Codex 或 Claude Desktop 使用 PostHub

本地 MCP 服务通过标准输入输出（stdio）与客户端通信。默认可以查询渠道、查找素材、查看帖子、创建和修改草稿。**定时发布与立即发布工具默认关闭。**

## 接入

在项目根目录按 [README](../README.md) 启动 PostHub，保持应用服务运行。在另一个终端进入同一目录，用下列命令获取两个绝对路径。

```sh
node -p 'process.execPath'
node -p 'require("node:path").resolve("mcp/index.mjs")'
```

把下方示例中的 Node 路径、脚本路径替换为实际输出。MCP 客户端会自行启动脚本。如果希望服务在首次工具调用时按需启动，请设置下方的 `POSTHUB_AUTOSTART`。无需在终端另开一个常驻的 `npm run mcp` 进程。

### Windows 路径

在 Windows PowerShell 中，可从源码目录运行以下命令取得路径：

```powershell
(Get-Command node).Source
(Resolve-Path .\mcp\index.mjs).Path
```

安装版已经自带 Node.js 和 MCP 脚本，无需另外安装 Node.js。默认路径是 `%LOCALAPPDATA%\Programs\PostHub\runtime\node.exe` 和 `%LOCALAPPDATA%\Programs\PostHub\runtime\mcp\index.mjs`；如果安装时选择了为所有用户安装，则位于 `C:\Program Files\PostHub\runtime\`。配置 Codex 或 Claude Desktop 时请填入展开后的绝对路径；在 TOML 中可使用正斜杠（例如 `C:/Users/you/AppData/Local/Programs/PostHub/runtime/node.exe`），或在 JSON 中转义反斜杠。

使用安装版时，建议先启动 PostHub 桌面应用：它读取 `%APPDATA%\PostHub\.env` 并启动同版本服务，MCP 会复用该服务。只通过 MCP 按需启动服务时，MCP 进程不会读取桌面应用的 `.env`，请在客户端环境变量中设置所需选项（如 `POSTHUB_PORT`、`POSTHUB_CHROME_MCP`）。

### Codex

在 `~/.codex/config.toml` 添加以下设置，并保留其他服务配置。[Codex 官方配置说明](https://developers.openai.com/codex/mcp)

```toml
[mcp_servers.posthub]
command = "/opt/homebrew/bin/node"
args = ["/absolute/path/to/PostHub/mcp/index.mjs"]
default_tools_approval_mode = "prompt"

[mcp_servers.posthub.env]
POSTHUB_PORT = "4783"
POSTHUB_AUTOSTART = "1"
# POSTHUB_BROWSER_HANDOFF = "1"
# POSTHUB_INBOX = "/absolute/path/to/dedicated/inbox"
# POSTHUB_ALLOW_PUBLISH = "1"
```

### Claude Desktop

在「设置 → 开发者 → 编辑配置」中合并下面的 `posthub` 条目。若已有 `mcpServers`，保留原有条目。[本地 MCP 连接指南](https://modelcontextprotocol.io/docs/develop/connect-local-servers)

```json
{
  "mcpServers": {
    "posthub": {
      "command": "/opt/homebrew/bin/node",
      "args": ["/absolute/path/to/PostHub/mcp/index.mjs"],
      "env": { "POSTHUB_PORT": "4783" }
    }
  }
}
```

重启客户端或重新加载 MCP 服务。先试一句「用 PostHub 列出所有渠道及其发帖限制，告诉我是否已启用发布工具」。看到渠道列表和 `allowPublish: false` 即表示默认配置可用。

## 常用操作

| 工具 | 用法 |
| --- | --- |
| `list_channels` | 查看渠道 ID、配置状态、素材类型和限制，核对目标账号。 |
| `list_media` | 用 `query` 搜文件名，或按 `type` 筛选 `image`、`video`。只返回元数据。 |
| `list_posts` | 用 `query` 搜正文，或按 `channelId`、`status` 筛选，返回摘要。 |
| `get_post` | 提供 `postId`，查看完整正文、所附素材 ID、版本和各渠道投递结果。 |
| `create_draft` | 提供 `text`、`channelIds` 和有序的 `mediaIds`，无素材时传 `[]`。 |
| `update_draft` | 以 `postId` 和原始 `updatedAt` 指定草稿版本，完整替换上述三个字段。 |

帖子和素材列表默认每页 10 条，`limit` 可设为 1 到 50。将返回的 `nextOffset` 作为下一次调用的 `offset`，直到值为 `null`。可用状态包括 `draft`、`scheduled`、`publishing`、`published`、`partial`、`failed`。

> 在 PostHub 素材库里找名字含「月食」的图片，选第一张，配一句科普文案存成 Bluesky 草稿。给我查看草稿全文，不要发布。

素材可以在网页中上传。MCP 不提供读取任意本机文件、删除帖子、修改已定时帖子或重试失败投递的工具。

## 可选的本机工具

以下选项在 MCP 进程环境中设置。身份核对还需要按[网页账号指南](browser.md)在主服务中设置 Chrome 连接器。只对可信客户端启用。

| 选项 | 用途 |
| --- | --- |
| `POSTHUB_AUTOSTART=1` | 请求到来时检查服务。若本机端口无监听，启动本项目的服务，等待就绪。服务启动会执行已到期的排期。 |
| `POSTHUB_INBOX` | 指定专用收件目录的绝对路径。启用 `import_media`，仅接受目录内的单个图片或视频文件名，不接受路径、符号链接或多重硬链接。 |
| `POSTHUB_BROWSER_HANDOFF=1` | 启用下列网页核对、回执和视频清单工具。浏览器操作涉及已登录账号。 |

- `check_web_account` 通过官方页面复核某个已关联账号。尚未关联时，先在「渠道管理」操作。
- `prepare_web_post` 需要指定 `postId`、`updatedAt`、`channelId` 和 `expectedHandle`。它检查登录身份并返回创作页面、草稿和本机下载地址，**不会发送内容**。请再次在实际创作页核对发布人及可见性。
- `record_web_receipt` 在上述参数之外还需要 `confirmed: true` 和已发布作品的 `url`。系统检查准备记录、草稿版本和平台链接格式。不要登记尚未确认的帖子。多个目标逐一处理，每次登记后重新取得最新版本。
- `get_video_plan` 和 `prepare_video_drafts` 用于[按画幅生成草稿](browser.md#可复用的视频分发清单)。同一个 `batchId` 用于同一批次，重试时原样传回，避免重复生成。

在代码仓库以外长期使用时，可先运行 `npm run build`，再用 `npm run stage -- /absolute/path/to/new-directory` 生成独立运行目录，指向其中的 `mcp/index.mjs`。Windows PowerShell 中可使用 `npm run stage -- C:\path\to\new-directory`。打包不会复制 `.env`、工作区或任何账号配置。若需要网页核对，在运行目录另行配置 `POSTHUB_CHROME_MCP`。Windows 安装版已经包含这份独立运行目录，位于安装目录的 `runtime\` 下。

## 按需开启发布

只在可信的 MCP 客户端配置中开启。在上面的 TOML 环境变量表中取消注释 `POSTHUB_ALLOW_PUBLISH = "1"`，或在 JSON 的 `env` 中添加 `"POSTHUB_ALLOW_PUBLISH": "1"`。重新加载客户端后会多出两个工具。

| 工具 | 额外必填参数 | 行为 |
| --- | --- | --- |
| `schedule_draft` | `confirmSchedule: true`、`scheduledAt` | 仅接受带时区的未来时间，例如 `2030-06-01T20:00:00-04:00`。 |
| `publish_draft` | `confirmPublishNow: true` | 立即加入发布队列。 |

两者都只接受已保存的草稿。先用 `get_post` 展示完整正文、素材及目标渠道，核实实际账号与发布时间。确认后传入 `postId`、原样的 `updatedAt`、与草稿顺序一致的 `confirmedChannelIds` 以及表中对应的参数。草稿有变时请重新核对，勿自动重试。

**确认参数由调用方填写，不能代替人工审批。** 建议在客户端保留逐次审批。若只需协助撰稿，维持默认配置并在网页手动发布即可。客户端能读到所查询的帖子与素材元数据，内容可能进入模型上下文。社交平台密钥只在 PostHub 应用端配置，勿填入客户端或聊天消息。

MCP 脚本仅访问本机 `127.0.0.1`，端口默认 `4783`，更换端口时请同步修改客户端配置。服务不跟随 HTTP 重定向。上述开关仅控制此 MCP 服务提供的工具，对本机直接访问 PostHub 网页或 API 的程序无效。

提交成功仅表示任务已进入 PostHub。发布时须保持电脑唤醒且应用服务运行。用 `get_post` 复查各渠道结果。若连接中断，先查现有记录，避免重复提交。

## 自检

在项目根目录运行 `node --test tests/mcp*.test.mjs`。测试会用官方 SDK 启动独立的 stdio 子进程，并连接临时本地服务与测试数据库，不使用真实社交账号。
