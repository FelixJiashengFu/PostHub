import { textLength } from '../shared/count.mjs'
import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { DeliveryError, bearer, blob, json, read, request, required } from './providers/http.mjs'

const graphVersion = 'v27.0'
const graph = 'https://graph.facebook.com/' + graphVersion

async function submit(url, token, fields, step) {
  const response = await read(
    url,
    {
      method: 'POST',
      headers: bearer(token),
      body: new URLSearchParams(fields),
    },
    step,
  )
  return required(typeof response.id === 'string' && /^\d+(?:_\d+)?$/.test(response.id) && response.id)
}

async function facebook({ account, token }, { text }) {
  const remoteId = await submit(`${graph}/${account}/feed`, token, { message: text }, '主页发帖')
  return { remoteId, url: 'https://www.facebook.com/' + remoteId }
}

async function threads({ account, token }, { text }) {
  const remoteId = await submit(
    `https://graph.threads.com/v1.0/${account}/threads`,
    token,
    {
      media_type: 'TEXT',
      text,
      auto_publish_text: 'true',
    },
    '发布文字',
  )
  return { remoteId }
}

async function linkedin({ account, token }, { text }) {
  const init = json(
    {
      author: 'urn:li:person:' + account,
      // LinkedIn commentary uses Little Text markup. Treat user input as plain text.
      commentary: text.replace(/[|{}@[\]()<>#\\*_~]/g, '\\$&'),
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: 'PUBLISHED',
    },
    token,
  )
  init.headers['LinkedIn-Version'] = '202611'
  init.headers['X-Restli-Protocol-Version'] = '2.0.0'
  const response = await request('https://api.linkedin.com/rest/posts', init, '发布动态')
  const remoteId = response.headers.get('x-restli-id')
  await response.body?.cancel().catch(() => {})
  required(remoteId && /^urn:li:(?:share|ugcPost):\d+$/.test(remoteId))
  return { remoteId, url: 'https://www.linkedin.com/feed/update/' + remoteId + '/' }
}

async function pinterest({ account, token }, { text, media: [image] }) {
  const data = await readFile(image.path, 'base64')
  const pin = await read(
    'https://api.pinterest.com/v5/pins',
    json(
      {
        board_id: account,
        description: text,
        media_source: { source_type: 'image_base64', content_type: image.mime, data },
      },
      token,
    ),
    '发布 Pin',
    120_000,
  )
  const remoteId = required(typeof pin.id === 'string' && /^\d+$/.test(pin.id) && pin.id)
  return { remoteId, url: 'https://www.pinterest.com/pin/' + remoteId + '/' }
}

async function instagram({ account, token }, { text, media: [video] }) {
  const container = await submit(
    `${graph}/${account}/media`,
    token,
    {
      media_type: 'REELS',
      upload_type: 'resumable',
      caption: text,
    },
    '创建 Reels 容器',
  )
  const upload = await read(
    `https://rupload.facebook.com/ig-api-upload/${graphVersion}/${container}`,
    {
      method: 'POST',
      body: await blob(video),
      headers: { Authorization: 'OAuth ' + token, offset: '0', file_size: String(video.size) },
    },
    '上传视频',
    600_000,
  )
  required(upload.success === true, '视频上传未完成，请检查令牌和视频格式')
  for (let attempt = 0; attempt <= 5; attempt++) {
    if (attempt) await wait(60_000)
    const { status_code } = await read(
      `${graph}/${container}?fields=status_code`,
      {
        headers: bearer(token),
      },
      '查询视频处理状态',
    )
    if (status_code === 'FINISHED') {
      const remoteId = await submit(
        `${graph}/${account}/media_publish`,
        token,
        {
          creation_id: container,
        },
        '发布 Reels',
      )
      return { remoteId }
    }
    required(status_code === 'IN_PROGRESS', '视频容器状态异常，请检查素材格式和平台记录')
  }
  throw new DeliveryError('视频仍在转码，本次未提交发布')
}

const channels = [
  {
    id: 'facebook',
    name: 'Facebook',
    send: facebook,
    keys: ['FACEBOOK_PAGE_ID', 'FACEBOOK_PAGE_TOKEN'],
    description: '发布公共主页纯文字帖子，需主页令牌',
    maxChars: 30000,
  },
  {
    id: 'threads',
    name: 'Threads',
    send: threads,
    keys: ['THREADS_USER_ID', 'THREADS_ACCESS_TOKEN'],
    description: '发布纯文字帖子，最多 500 字，表情按字节计',
    maxChars: 500,
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    send: linkedin,
    keys: ['LINKEDIN_PERSON_ID', 'LINKEDIN_ACCESS_TOKEN'],
    description: '在个人动态中公开发布纯文字',
    maxChars: 3000,
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    send: pinterest,
    keys: ['PINTEREST_BOARD_ID', 'PINTEREST_ACCESS_TOKEN'],
    description: '向指定图板发布 1 张 JPEG 或 PNG 图片，最多 20 MB',
    maxChars: 800,
    type: 'image',
    mime: ['image/jpeg', 'image/png'],
    maxBytes: 20_000_000,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    send: instagram,
    keys: ['INSTAGRAM_USER_ID', 'INSTAGRAM_ACCESS_TOKEN'],
    description: '专业账号 Reels，1 个 MP4 或 MOV 视频，最多 300 MB，需 Facebook 商务登录',
    maxChars: 2200,
    type: 'video',
    mime: ['video/mp4', 'video/quicktime'],
    maxBytes: 300_000_000,
  },
]

function configuration({ id, keys }) {
  const [value, token] = keys.map((key) => process.env[key]?.trim() ?? '')
  const account = id === 'linkedin' ? value.replace(/^urn:li:person:/, '') : value
  const format = id === 'linkedin' ? /^[\w-]{1,64}$/ : /^\d{1,30}$/
  const connected = format.test(account) && Boolean(token) && !/\s/.test(token)
  return { account, token, connected }
}

export function getChannels() {
  return channels.map((service) => {
    const { id, name, description, maxChars, type, keys } = service
    const { account, connected } = configuration(service)
    return {
      id,
      name,
      description,
      maxChars,
      connected,
      handle: connected ? account : '',
      accepts: [type ?? 'text'],
      maxFiles: type ? 1 : 0,
      setup: '配置 ' + keys.join('、'),
    }
  })
}

function prepare(channelId, { text, media }) {
  const service = required(
    channels.find((item) => item.id === channelId),
    '未知的发布渠道',
  )
  const { name, maxChars, type, mime, maxBytes } = service
  const config = configuration(service)
  required(config.connected, `${name} · 请检查目标 ID 和令牌配置`)
  required(typeof text === 'string' && Array.isArray(media), `${name} · 正文或素材格式无效`)
  const length = textLength(channelId, text)
  required(length <= maxChars, `${name} · 文案不能超过 ${maxChars} 字`)
  if (!type) {
    required(!media.length && text.trim(), `${name} · 请提供非空纯文字，不支持附件`)
  } else {
    const file = media[0]
    required(media.length === 1 && mime.includes(file?.mime), `${name} · ${service.description}`)
    required(
      Number.isSafeInteger(file.size) && file.size > 0 && file.size <= maxBytes,
      `${name} · 素材大小应在 1 字节至 ${maxBytes / 1_000_000} MB 之间`,
    )
  }
  return { service, config }
}

export function validate(channelId, post) {
  prepare(channelId, post)
}

export async function publish(channelId, post) {
  const { service, config } = prepare(channelId, post)
  try {
    return await service.send(config, post)
  } catch (error) {
    const reason =
      error instanceof DeliveryError ? error.message : '未收到完整响应，请检查网络、素材及平台记录后再重试'
    throw new DeliveryError(`${service.name} · ${reason}`)
  }
}
