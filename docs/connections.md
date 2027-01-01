# 将 PostHub 连接到社交平台

本页介绍 Bluesky、X、Mastodon、Telegram 和 YouTube。其他渠道请查看 [Instagram、Facebook、Threads、LinkedIn 和 Pinterest 连接指南](social.md)。

第一次使用时建议先选择 **本地试发**。本地试发只推进本机队列，可以检查草稿、定时任务和发布记录。它不会上传素材，也无法验证远端账号权限。

## 如何配置

每个渠道使用一个账号。先在对应平台取得自己的开发者凭据，再选择以下一种方式配置。

- **在界面中填写**。服务端会把配置以明文保存在数据目录的 `channels.json`。默认位置为 `~/.posthub/channels.json`，新文件权限为 `0600`。请妥善保护本机账号和备份。
- **通过环境变量提供**。可以在启动服务前设置环境变量，也可以在仓库根目录创建 `.env`，修改后重启 PostHub。只要该渠道有任一非空环境变量，整组配置就由环境变量管理。如果希望改用界面，请移除这个渠道的所有环境变量并重启。

下面是空白配置示例。只需填入准备使用的渠道。请勿提交含凭据的文件，也不要把令牌发到聊天、Issue 或日志中。

```dotenv
BLUESKY_HANDLE=
BLUESKY_APP_PASSWORD=

X_USER_TOKEN=

MASTODON_URL=
MASTODON_ACCESS_TOKEN=

TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=

YOUTUBE_CLIENT_ID=
YOUTUBE_CLIENT_SECRET=
YOUTUBE_REFRESH_TOKEN=
YOUTUBE_PRIVACY_STATUS=
```

渠道显示已配置，仅代表本机有相应参数。平台在发送时检查授权、额度和素材。定时发布依赖本机服务运行，执行时使用**当时生效的账号**。变更配置前请检查尚未发布的任务，重试时也要再次确认目标账号。请勿把凭据填入公开显示的账号、实例网址或聊天 ID 栏。

## 本地检查范围

下表列出 PostHub 提交前的检查。MB 按 1,000,000 字节计算。所有素材均按原文件上传，不会自动转码、压缩或清除照片位置信息。请在上传前检查文件元数据。

| 渠道 | 文案 | 可附素材 |
| --- | --- | --- |
| Bluesky | 最多 300 个字素，且不超过 3000 个 UTF-8 字节 | 最多 4 张图，每张 1 MB 以内，或 1 个 100 MB 以内的 MP4 |
| X | 估算 280 个加权字符 | 最多 4 张图，每张 5 MB 以内，或 1 个 512 MB 以内的 MP4 |
| Mastodon | 最多 500 字 | 最多 4 张图或 1 个 MP4，实例有自己的大小上限 |
| Telegram | 纯文字 4096 字，带素材 1024 字 | 最多 10 项，可混合图片和 MP4，单图 10 MB，单视频 50 MB |
| YouTube | 首行标题最多 100 字，标题和介绍合计最多 5000 字 | 需要 1 个 MP4、MOV 或 WebM 视频 |

图片支持 JPEG、PNG，除 Telegram 外也支持 WebP。平台可能按账号、视频时长、编码、尺寸或发布频率另设限制。发布成功代表平台接受了请求。审核、转码和公开可见性仍由平台决定。

## Bluesky

1. 在 [Bluesky 应用密码设置](https://bsky.app/settings/app-passwords) 中创建一个专用应用密码。
2. 将账号名填入 `BLUESKY_HANDLE`，例如 `writer.bsky.social`。把新建的应用密码填入 `BLUESKY_APP_PASSWORD`，请勿使用日常登录密码。
3. 当前适配器通过 `bsky.social` 为官方托管账号创建会话。文案内的常用 HTTP(S) 链接和话题标签会添加可点击标记。视频直接上传到账户的数据服务器，可能需要等转码完成后才能播放。

官方参考包括 [Bluesky API 入门](https://bsky.network/docs/bluesky-api/) 和 [视频上传说明](https://bsky.network/docs/about-bluesky-content/video/)。官方托管账号上传视频前需要验证邮箱。

## X

1. 在 [X 开发者控制台](https://developer.x.com/) 中准备有写入权限的应用，检查账户的 API 访问资格和费用。
2. 按照 [OAuth 2.0 授权码流程](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code) 获取**用户访问令牌**，授权范围包括 `tweet.read`、`tweet.write` 和 `users.read`。上传素材还需要 `media` 权限。
3. 将令牌本身填入 `X_USER_TOKEN`，省略 `Bearer ` 前缀。当前适配器不自动刷新 X 令牌。安排远期任务前请先确认有效期。

PostHub 对常见中文和表情按 2 个字符估算，对显式 HTTP(S) 链接按 23 个字符估算。特殊字符和链接的最终计数以 [X 规则](https://docs.x.com/fundamentals/counting-characters) 为准。图片直接上传，视频分段上传并等待处理完成，然后调用 [创建帖子接口](https://docs.x.com/x-api/posts/create-post)。

## Mastodon

将可信实例的 HTTPS 根地址填入 `MASTODON_URL`，例如 `https://mastodon.social`。请勿包含账号路径、查询参数或密码。为当前用户生成包含 `write:statuses` 和 `write:media` 权限的访问令牌，填入 `MASTODON_ACCESS_TOKEN`。先确认实例和账号的默认可见性，PostHub 提交时不覆盖该设置。

参阅 [访问令牌](https://docs.joinmastodon.org/client/token/)、[媒体上传](https://docs.joinmastodon.org/methods/media/) 和 [发布动态](https://docs.joinmastodon.org/methods/statuses/)。

## Telegram

通过 [BotFather 创建机器人](https://core.telegram.org/bots/tutorial)，将令牌填入 `TELEGRAM_BOT_TOKEN`。向频道投稿时，请把机器人设为有发帖权限的管理员。将公开频道用户名（如 `@your_channel`）或目标聊天的数字 ID 填入 `TELEGRAM_CHAT_ID`。

多项素材会作为一个媒体组发送，文案附在第一项上。只有 API 返回公开用户名时才提供可点击的消息链接。详见 [Telegram Bot API](https://core.telegram.org/bots/api#sendmediagroup)。

## YouTube

1. 在 Google Cloud 项目中启用 YouTube Data API v3，创建自己的 OAuth 2.0 客户端，将 ID 和密钥分别填入 `YOUTUBE_CLIENT_ID` 和 `YOUTUBE_CLIENT_SECRET`。
2. 按照 [Google 离线授权流程](https://developers.google.com/identity/protocols/oauth2/web-server#offline) 为目标频道授权 `https://www.googleapis.com/auth/youtube.upload`，把取得的刷新令牌填入 `YOUTUBE_REFRESH_TOKEN`。
3. 选择视频可见性。`private` 为私享，`unlisted` 为知道链接即可观看，`public` 为公开。使用环境变量时，未设置 `YOUTUBE_PRIVACY_STATUS` 则默认为 **private**。
4. 在正文第一行填写视频标题，其余部分作为视频介绍。两者均不能含有 `<` 或 `>`。上传后在 YouTube Studio 中检查可见性、受众及其他需要声明的设置。

上传时会刷新访问令牌，申请 [上传会话](https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol) 后以一次 PUT 发送文件。目前不会自动续传中断的上传。参阅 [YouTube 发布接口和项目限制](https://developers.google.com/youtube/v3/docs/videos/insert)。

## 发送失败时

- **401 或 403** 通常需要检查用户授权、访问范围、应用资格和令牌有效期。
- **413 或 422** 请检查素材大小、格式、时长及文案。
- **429** 请等待平台限流解除。
- **超时或缺少回执** 时，平台可能已收到请求。请先打开目标平台核实是否已经发布，以免重复发送。

可用 `node --test tests/providers.test.mjs` 离线运行这五个适配器的模拟测试。测试不需要真实账号，也不会发送帖子。
