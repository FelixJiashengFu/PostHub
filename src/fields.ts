import { t } from './i18n'

export type FieldMeta = { label: string; hint: string; placeholder?: string }

export function fieldMeta(field: string): FieldMeta {
  const meta: Record<string, FieldMeta> = {
    X_USER_TOKEN: {
      label: t('用户访问令牌', 'User access token'),
      placeholder: t('粘贴 OAuth 2.0 用户令牌', 'Paste an OAuth 2.0 user token'),
      hint: t(
        '在 X 开发者控制台生成，需包含 tweet.read、tweet.write、users.read，上传素材还需 media 权限；不要填写 Bearer 前缀。',
        'Create it in the X developer portal with tweet.read, tweet.write and users.read; add media for uploads. Omit the Bearer prefix.',
      ),
    },
    BLUESKY_HANDLE: {
      label: t('账号名', 'Handle'),
      placeholder: 'name.bsky.social',
      hint: t(
        '使用应用密码登录的完整账号名，例如 writer.bsky.social。',
        'The full handle used with an app password, for example writer.bsky.social.',
      ),
    },
    BLUESKY_APP_PASSWORD: {
      label: t('应用密码', 'App password'),
      placeholder: 'xxxx-xxxx-xxxx-xxxx',
      hint: t(
        '在 Bluesky 设置 → 应用密码中生成专用密码，不要使用登录密码。',
        'Generate an app password in Bluesky settings. Do not use your sign-in password.',
      ),
    },
    MASTODON_URL: {
      label: t('实例地址', 'Instance URL'),
      placeholder: 'https://mastodon.social',
      hint: t(
        '只填写可信实例的 HTTPS 根地址，不要包含账号、路径或查询参数。',
        'Enter the HTTPS origin of your instance only, without an account path or query string.',
      ),
    },
    MASTODON_ACCESS_TOKEN: {
      label: t('访问令牌', 'Access token'),
      placeholder: t('粘贴实例访问令牌', 'Paste the instance access token'),
      hint: t(
        '为当前用户生成，需包含 write:statuses 和 write:media 权限。',
        'Generate it for your account with write:statuses and write:media scopes.',
      ),
    },
    TELEGRAM_BOT_TOKEN: {
      label: t('机器人令牌', 'Bot token'),
      placeholder: '123456789:AA…',
      hint: t(
        '在 Telegram 中通过 BotFather 创建机器人后获得。',
        'Get it from BotFather after creating a bot in Telegram.',
      ),
    },
    TELEGRAM_CHAT_ID: {
      label: t('目标聊天 ID', 'Chat ID'),
      placeholder: '@your_channel',
      hint: t(
        '填写公开频道用户名（如 @your_channel）或目标聊天的数字 ID。',
        'Use a public channel username such as @your_channel, or the numeric chat ID.',
      ),
    },
    YOUTUBE_CLIENT_ID: {
      label: t('OAuth 客户端 ID', 'OAuth client ID'),
      placeholder: t('Google Cloud OAuth 2.0 客户端 ID', 'Google Cloud OAuth 2.0 client ID'),
      hint: t(
        '在 Google Cloud 中启用 YouTube Data API v3，并创建 OAuth 2.0 客户端。',
        'Enable YouTube Data API v3 in Google Cloud and create an OAuth 2.0 client.',
      ),
    },
    YOUTUBE_CLIENT_SECRET: {
      label: t('OAuth 客户端密钥', 'OAuth client secret'),
      placeholder: t('Google Cloud 客户端密钥', 'Google Cloud client secret'),
      hint: t('与客户端 ID 配套使用，请勿泄露。', 'Pairs with the client ID. Keep it private.'),
    },
    YOUTUBE_REFRESH_TOKEN: {
      label: t('刷新令牌', 'Refresh token'),
      placeholder: t('粘贴离线授权取得的刷新令牌', 'Paste the refresh token from offline authorization'),
      hint: t(
        '完成 YouTube 上传权限（youtube.upload）的离线授权后获得。',
        'Obtain it after offline authorization for the youtube.upload scope.',
      ),
    },
    YOUTUBE_PRIVACY_STATUS: {
      label: t('默认可见性', 'Default visibility'),
      hint: t(
        '仅在新建视频时使用；上传后仍可在 YouTube Studio 调整。',
        'Used when uploading. You can still adjust it in YouTube Studio.',
      ),
    },
    INSTAGRAM_USER_ID: {
      label: t('Instagram 账号 ID', 'Instagram account ID'),
      placeholder: t('专业账号的数字 ID', 'Numeric professional account ID'),
      hint: t(
        '需使用关联 Facebook 公共主页的 Instagram 专业账号，不要填写主页 ID。',
        'Use the professional account linked to a Facebook Page, not the Page ID.',
      ),
    },
    INSTAGRAM_ACCESS_TOKEN: {
      label: t('访问令牌', 'Access token'),
      placeholder: t('粘贴 Facebook Login for Business 令牌', 'Paste the Facebook Login for Business token'),
      hint: t(
        '需具备 instagram_basic 与 instagram_content_publish 权限。',
        'Requires the instagram_basic and instagram_content_publish permissions.',
      ),
    },
    FACEBOOK_PAGE_ID: {
      label: t('公共主页 ID', 'Page ID'),
      placeholder: t('数字 ID', 'Numeric ID'),
      hint: t(
        '发布到指定 Facebook 公共主页，不使用个人时间线。',
        'Targets a Facebook Page, not a personal timeline.',
      ),
    },
    FACEBOOK_PAGE_TOKEN: {
      label: t('主页访问令牌', 'Page access token'),
      placeholder: t('粘贴公共主页令牌', 'Paste the Page access token'),
      hint: t(
        '需要 pages_manage_posts 与 pages_read_engagement 权限。',
        'Requires the pages_manage_posts and pages_read_engagement permissions.',
      ),
    },
    THREADS_USER_ID: {
      label: t('Threads 用户 ID', 'Threads user ID'),
      placeholder: t('数字 ID', 'Numeric ID'),
      hint: t(
        '在 Meta 应用中添加 Threads 用例后，目标账号的数字 ID。',
        'The numeric ID of the target profile after adding the Threads use case in your Meta app.',
      ),
    },
    THREADS_ACCESS_TOKEN: {
      label: t('Threads 访问令牌', 'Threads access token'),
      placeholder: t('粘贴 Threads 用户令牌', 'Paste the Threads user token'),
      hint: t(
        '需具备 threads_basic 与 threads_content_publish 权限。',
        'Requires the threads_basic and threads_content_publish permissions.',
      ),
    },
    LINKEDIN_PERSON_ID: {
      label: t('成员 Person ID', 'Member Person ID'),
      placeholder: 'urn:li:person:…',
      hint: t(
        '填写发布者本人的 Person ID，可带 urn:li:person: 前缀；不要填公司 ID 或主页网址。',
        'Use your own Person ID, optionally with the urn:li:person: prefix. Do not use a company ID or profile URL.',
      ),
    },
    LINKEDIN_ACCESS_TOKEN: {
      label: t('访问令牌', 'Access token'),
      placeholder: t('粘贴成员访问令牌', 'Paste the member access token'),
      hint: t('需具备 w_member_social 权限。', 'Requires the w_member_social permission.'),
    },
    PINTEREST_BOARD_ID: {
      label: t('图板 ID', 'Board ID'),
      placeholder: t('目标图板的数字 ID', 'Numeric board ID'),
      hint: t('发布到指定 Pinterest 图板的数字 ID。', 'The numeric ID of the target Pinterest board.'),
    },
    PINTEREST_ACCESS_TOKEN: {
      label: t('访问令牌', 'Access token'),
      placeholder: t('粘贴 Pinterest 访问令牌', 'Paste the Pinterest access token'),
      hint: t(
        '令牌需对目标图板有写入权限（boards:write、pins:write 等）。',
        'The token needs write access to the board, including boards:write and pins:write.',
      ),
    },
  }
  return meta[field] ?? { label: field, hint: '' }
}
