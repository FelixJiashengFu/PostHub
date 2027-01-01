# 连接 Instagram、Facebook、Threads、LinkedIn 和 Pinterest

在网页中填写对应渠道的 ID 和令牌，或将下方需要的字段填入项目根目录的 `.env` 后重启。每个渠道使用一个目标账号或图板。有关配置优先级、明文保存位置和其他平台，请查看[连接指南](connections.md)。

**请核对 ID 栏和令牌栏。** 目标 ID 会显示在网页和 MCP 的渠道列表中。请把令牌放在指定的令牌栏。配置状态仅反映本机已填写参数，实际权限由平台在请求时检查。令牌失效后需要自行更新。

```dotenv
INSTAGRAM_USER_ID=
INSTAGRAM_ACCESS_TOKEN=

FACEBOOK_PAGE_ID=
FACEBOOK_PAGE_TOKEN=

THREADS_USER_ID=
THREADS_ACCESS_TOKEN=

LINKEDIN_PERSON_ID=
LINKEDIN_ACCESS_TOKEN=

PINTEREST_BOARD_ID=
PINTEREST_ACCESS_TOKEN=
```

| 渠道 | PostHub 的本地检查 | 发布目标 |
| --- | --- | --- |
| Instagram | 1 个 MP4 或 MOV，最多 300 MB，文案最多 2,200 字 | 专业账号 Reels |
| Facebook | 纯文字，最多 30,000 字 | 公共主页 |
| Threads | 纯文字，最多 500 字，表情按 UTF-8 字节估算 | 指定 Threads 用户 |
| LinkedIn | 纯文字，最多 3,000 字 | 个人动态，公开可见 |
| Pinterest | 1 张 JPEG 或 PNG，最多 20 MB，描述最多 800 字 | 指定图板 |

本页的大小限制以 1 MB 等于 1,000,000 字节计算。平台可能因账号、格式、语言或政策另有限制。需要品牌合作、AI 内容披露等额外选项时，请在原平台完成发布。

## Instagram Reels

1. 使用关联 Facebook 公共主页的 Instagram 专业账号。Meta 应用需要支持 **Facebook Login for Business**。此处使用该登录流程的本地视频上传能力，直接使用 Instagram Login 获得的令牌不适配这条上传路径。
2. 确保账号具有主页的内容创建或管理权限。按 [Meta 发布指南](https://developers.facebook.com/documentation/instagram-platform/content-publishing) 申请 `instagram_basic`、`instagram_content_publish`、`pages_read_engagement` 等所需权限。部分业务管理角色需要额外授权。
3. 将专业账号的数字 ID 填入 `INSTAGRAM_USER_ID`，把具备该账号发布权限的 Facebook 登录流程访问令牌填入 `INSTAGRAM_ACCESS_TOKEN`。请区分 Instagram 账号 ID 和 Facebook 主页 ID。

PostHub 使用 Meta Graph API v27.0 创建容器，按 [Meta 本地视频上传协议](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media) 将文件直接上传到 Meta，无需先把视频放在公网。视频建议为 9∶16，时长 3 秒至 15 分钟，使用 H.264 或 HEVC 编码。应用不会转码或检测时长。

上传完成后，PostHub 查询容器状态。若仍在处理，会每分钟再查一次，最多重查 5 次。只有收到 `FINISHED` 才会请求发布。上传中断后不会自动续传。平台回执包含媒体 ID，未额外查询公开链接。

## Facebook 公共主页

使用主页的数字 ID 和相应的 **Page Access Token**。申请令牌的用户需能在主页创建内容，应用需具备 `pages_manage_posts` 和 `pages_read_engagement` 等权限。通过 [Page Feed](https://developers.facebook.com/docs/graph-api/reference/page/feed/) 发布主页文字，此渠道不用于个人时间线。

## Threads

在 Meta 应用中添加 Threads 用例，获取目标账号的 Threads 数字 ID 和具有 `threads_basic`、`threads_content_publish` 授权的用户令牌。未获得高级访问权限时，请留意[测试账号限制](https://developers.facebook.com/documentation/threads/posts)。此处使用[文字自动发布参数](https://developers.facebook.com/documentation/threads/reference/publishing) 一次提交。应用记录平台返回的 ID，不推测帖子网址。

## LinkedIn 个人动态

为 LinkedIn 开发者应用开通 [Share on LinkedIn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin)，让发布者授予 `w_member_social` 权限。填入同一成员的 Person ID，可使用 `urn:li:person:` 前缀。主页自定义网址或公司 ID 不适用。

PostHub 使用 [Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api) 的 `202611` 版本，按[纯文本规则](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/little-text-format)转义特殊字符。发布内容公开可见。版本到期前请按 [LinkedIn 迁移表](https://learn.microsoft.com/en-us/linkedin/marketing/integrations/migrations) 更新。

## Pinterest 图板

取得目标图板的数字 ID，以及对该图板有发布权限的访问令牌。根据 [Pinterest 官方 OpenAPI 定义](https://github.com/pinterest/api-description/blob/main/v5/openapi.yaml)，请核实应用具备 `boards:read`、`boards:write`、`pins:read` 和 `pins:write` 权限。

[创建 Pin](https://developers.pinterest.com/docs/api/v5/pins-create/) 使用本地图片的 Base64 数据，正文作为图片描述，图板决定可见范围。请只发布自己创作的内容。要收藏他人的作品，请使用 Pinterest 的保存功能。

## 验证范围

执行 `node --test tests/social.test.mjs` 可检查请求格式、回执、错误处理和本地校验。测试使用模拟响应，不会联系平台，也不验证实际账号的权限。正式发布前请先核对目标账号和可见性。若响应不完整，重试前请查看平台记录，防止重复发布。
