# 按需查询互动数据

从已发布的帖子中选择要查询的渠道。PostHub 使用该次发布的回执向平台读取统计值，每次查询只读取一条帖子。服务不会在后台轮询互动数据，也不会向 X 发起统计请求。

| 渠道 | 返回的统计值 | 读取条件 |
| --- | --- | --- |
| Bluesky | 点赞、回复、转发 | 原帖公开可见，并有有效的 AT URI |
| Mastodon | 收藏、回复、转嘟 | 原动态公开可读，原帖链接与当前配置的实例一致 |
| YouTube | 播放、点赞、评论 | 当前 Google 授权能读取目标视频和统计信息 |

查询结果中的 `checkedAt` 是本次读取完成的时间。平台可能存在缓存或延迟。只有平台明确返回零时才显示零。缺少的字段会省略，整条记录不可用时会提示查询失败。各平台的统计口径不同，Bluesky 转发数只包括 repost，未合并引用帖子。

## 授权与接口

- **Bluesky** 使用[公开 AppView](https://bsky.network/docs/category/http-reference/) 的 `app.bsky.feed.getPosts`，无需应用密码。
- **Mastodon** 从[实例动态接口](https://docs.joinmastodon.org/methods/statuses/#get)读取 [Status 统计字段](https://docs.joinmastodon.org/entities/Status/)。查询不发送账号令牌。实例关闭匿名访问、动态仅限关注者可见或切换了实例时，无法获取该动态的公开数据。
- **YouTube** 复用[发布账号的 Google 配置](connections.md#youtube)。若希望同时上传和查看数据，授权时请同时申请 `https://www.googleapis.com/auth/youtube.upload` 和 `https://www.googleapis.com/auth/youtube.readonly`。已有令牌如果仅允许上传，需要重新授权并更新刷新令牌。每次查询调用 [videos.list](https://developers.google.com/youtube/v3/docs/videos/list) 读取 [statistics](https://developers.google.com/youtube/v3/docs/videos#statistics)，会消耗 Google 项目的 API 配额。

可以运行 `node --test tests/metrics.test.mjs` 离线检查查询流程。测试使用模拟平台响应，未连接任何社交账号。
