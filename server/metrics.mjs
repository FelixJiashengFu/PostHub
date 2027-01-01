import { bearer, DeliveryError, read, required } from './providers/http.mjs'
import { youtubeAccessToken } from './providers/youtube.mjs'

const timeout = 12_000
const unavailable = '平台暂未返回这条帖子的互动数据，请稍后重试或检查可见性'

async function bluesky({ remoteId }) {
  required(
    /^at:\/\/did:(plc|web):[a-zA-Z0-9.:-]{1,253}\/app\.bsky\.feed\.post\/[\w~:-]{1,512}$/.test(remoteId),
    'Bluesky 回执缺少有效的帖子地址',
  )
  const query = new URLSearchParams({ uris: remoteId })
  const data = await read(
    'https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?' + query,
    {},
    '查询 Bluesky 互动数据',
    timeout,
  )
  const post = required(
    data.posts?.find((item) => item.uri === remoteId),
    unavailable,
  )
  return { likes: post.likeCount, comments: post.replyCount, shares: post.repostCount }
}

async function youtube({ remoteId }) {
  required(/^[A-Za-z0-9_-]{11}$/.test(remoteId), 'YouTube 视频 ID 无效')
  const token = await youtubeAccessToken(process.env)
  const query = new URLSearchParams({ part: 'statistics', id: remoteId })
  const data = await read(
    'https://youtube.googleapis.com/youtube/v3/videos?' + query,
    { headers: bearer(token) },
    '查询 YouTube 互动数据（需 youtube.readonly 权限）',
    timeout,
  )
  const stats = required(data.items?.find((item) => item.id === remoteId)?.statistics, unavailable)
  return { views: stats.viewCount, likes: stats.likeCount, comments: stats.commentCount }
}

async function mastodon({ remoteId, url }) {
  required(/^\d{1,30}$/.test(remoteId), 'Mastodon 动态 ID 无效')
  const instance = URL.parse(process.env.MASTODON_URL)
  const post = URL.parse(url)
  required(
    instance?.protocol === 'https:' &&
      instance.pathname === '/' &&
      !instance.username &&
      !instance.password &&
      !instance.search &&
      !instance.hash &&
      post?.origin === instance.origin &&
      post.pathname.endsWith('/' + remoteId),
    '请检查 Mastodon 实例是否与原帖一致',
  )
  const data = await read(
    instance.origin + '/api/v1/statuses/' + remoteId,
    {},
    '查询 Mastodon 公开动态',
    timeout,
  )
  required(data.id === remoteId, unavailable)
  return { likes: data.favourites_count, comments: data.replies_count, shares: data.reblogs_count }
}

const readers = new Map(Object.entries({ bluesky, youtube, mastodon }))

export async function fetchMetrics(channelId, delivery) {
  try {
    const lookup = required(readers.get(channelId), '该渠道暂不支持查询互动数据')
    required(typeof delivery?.remoteId === 'string' && delivery.remoteId.length, '缺少发布回执')
    const values = await lookup(delivery)
    const metrics = {}
    for (const [key, raw] of Object.entries(values)) {
      const value = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw
      if (Number.isSafeInteger(value) && value >= 0) metrics[key] = value
    }
    required(Object.keys(metrics).length, unavailable)
    return { ...metrics, checkedAt: new Date().toISOString() }
  } catch (error) {
    if (error instanceof DeliveryError) throw error
    throw new DeliveryError('查询互动数据失败，请检查网络连接后重试')
  }
}
