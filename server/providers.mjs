import { textLength } from '../shared/count.mjs'
import { bluesky } from './providers/bluesky.mjs'
import { mastodon } from './providers/mastodon.mjs'
import { telegram } from './providers/telegram.mjs'
import { x } from './providers/x.mjs'
import { youtube, youtubeMetadata } from './providers/youtube.mjs'
import { DeliveryError, required } from './providers/http.mjs'

const privacy = new Map([
  ['private', '私享'],
  ['unlisted', '不公开列出'],
  ['public', '公开'],
])
const formats = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4']
const mb = 1_000_000

function instance(value) {
  if (!URL.canParse(value)) return null
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    return null
  return url
}

const services = [
  {
    id: 'bluesky',
    name: 'Bluesky',
    send: bluesky,
    keys: ['BLUESKY_HANDLE', 'BLUESKY_APP_PASSWORD'],
    label: (env) => '@' + env.BLUESKY_HANDLE.replace(/^@/, ''),
    description: '公开发布文字、最多 4 张图片或 1 个 MP4 视频',
    maxChars: 300,
    maxFiles: 4,
    photoMB: 1,
    videoMB: 100,
  },
  {
    id: 'x',
    name: 'X',
    send: x,
    keys: ['X_USER_TOKEN'],
    label: () => 'OAuth 2.0',
    description: '文字、最多 4 张图片或 1 个 MP4 视频，需用户级写入权限',
    maxChars: 280,
    maxFiles: 4,
    photoMB: 5,
    videoMB: 512,
  },
  {
    id: 'mastodon',
    name: 'Mastodon',
    send: mastodon,
    keys: ['MASTODON_URL', 'MASTODON_ACCESS_TOKEN'],
    label: (env) => instance(env.MASTODON_URL)?.host,
    description: '文字、最多 4 张图片或 1 个 MP4 视频，以实例限制为准',
    maxChars: 500,
    maxFiles: 4,
  },
  {
    id: 'telegram',
    name: 'Telegram',
    send: telegram,
    keys: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
    label: (env) => env.TELEGRAM_CHAT_ID,
    description: '发送到指定聊天或频道，带媒体时文案最多 1024 字',
    maxChars: 4096,
    maxFiles: 10,
    photoMB: 10,
    videoMB: 50,
  },
  {
    id: 'youtube',
    name: 'YouTube',
    send: youtube,
    keys: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'],
    optional: ['YOUTUBE_PRIVACY_STATUS'],
    label: (env) => privacy.get(env.YOUTUBE_PRIVACY_STATUS || 'private'),
    description: '上传 1 个视频，第一行作为标题，其余为介绍，默认私享',
    maxChars: 5000,
    maxFiles: 1,
  },
]

function credentials(service) {
  return Object.fromEntries(
    [...service.keys, ...(service.optional ?? [])].map((key) => [key, process.env[key]?.trim() ?? '']),
  )
}

function label(service, env) {
  return service.keys.every((key) => env[key]) ? service.label(env) || '' : ''
}

export function getChannels() {
  return services.map((service) => {
    const { id, name, description, maxChars, maxFiles, keys } = service
    const handle = label(service, credentials(service))
    return {
      id,
      name,
      description,
      maxChars,
      maxFiles,
      handle,
      connected: Boolean(handle),
      accepts: id === 'youtube' ? ['video'] : ['text', 'image', 'video'],
      setup: '配置 ' + keys.join('、') + (service.optional ? '，可选 ' + service.optional.join('、') : ''),
    }
  })
}

function check(service, env, { text, media }, oauth = false) {
  const { id, maxFiles } = service
  required(oauth || label(service, env), '请检查渠道配置后再发布')
  required(typeof text === 'string' && Array.isArray(media), '正文或素材格式无效')
  required(text.trim() || media.length, '请添加文案或素材')
  const max = id === 'telegram' && media.length ? 1024 : service.maxChars
  if (id === 'bluesky') required(Buffer.byteLength(text) <= 3000, '文案不能超过 3000 个 UTF-8 字节')
  if (id === 'x') {
    required(textLength(id, text) <= max, '文案估算超过 280 个加权字符，中文通常按 2 个计算')
  } else {
    const count = textLength(id, text)
    required(count <= max, `文案不能超过 ${max} 字`)
  }
  required(media.length <= maxFiles, `最多可以添加 ${maxFiles} 个素材`)
  if (id === 'youtube') {
    required(
      ['video/mp4', 'video/quicktime', 'video/webm'].includes(media[0]?.mime),
      '请添加 1 个 MP4、MOV 或 WebM 视频',
    )
    youtubeMetadata(text)
  }
  for (const file of media) {
    required(Number.isSafeInteger(file.size) && file.size > 0, '素材大小无效')
    if (id === 'youtube') continue
    required(formats.includes(file.mime), '请使用 JPEG、PNG、WebP 图片或 MP4 视频')
    required(id !== 'telegram' || file.mime !== 'image/webp', '频道图片请使用 JPEG 或 PNG')
    const video = file.mime === 'video/mp4'
    required(id === 'telegram' || !video || media.length === 1, '视频需要单独发布，一次只能添加 1 个')
    const limit = video ? service.videoMB : service.photoMB
    if (limit) required(file.size <= limit * mb, `${video ? '视频' : '每张图片'}不能超过 ${limit} MB`)
  }
}

function prepare(channelId, post) {
  const service = required(
    services.find((item) => item.id === channelId),
    '未知的发布渠道',
  )
  const env = credentials(service)
  try {
    check(service, env, post)
  } catch (error) {
    const reason = error instanceof DeliveryError ? error.message : '帖子格式无效'
    throw new DeliveryError(`${service.name} · ${reason}`)
  }
  return { service, env }
}

export function validate(channelId, post) {
  prepare(channelId, post)
}

export async function publish(channelId, post) {
  const { service, env } = prepare(channelId, post)
  try {
    return await service.send(env, post)
  } catch (error) {
    const reason =
      error instanceof DeliveryError ? error.message : '请求未完成，请检查网络、素材及平台记录后再重试'
    throw new DeliveryError(`${service.name} · ${reason}`)
  }
}

export function validateBlueskyOAuth(post) {
  check(
    services.find((s) => s.id === 'bluesky'),
    {},
    post,
    true,
  )
}
