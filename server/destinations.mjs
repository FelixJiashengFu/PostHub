import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import * as core from './providers.mjs'
import * as social from './social.mjs'
import { webOnly } from './web-accounts.mjs'

const fields = {
  x: ['X_USER_TOKEN'],
  bluesky: ['BLUESKY_HANDLE', 'BLUESKY_APP_PASSWORD'],
  instagram: ['INSTAGRAM_USER_ID', 'INSTAGRAM_ACCESS_TOKEN'],
  youtube: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN', 'YOUTUBE_PRIVACY_STATUS'],
  threads: ['THREADS_USER_ID', 'THREADS_ACCESS_TOKEN'],
  facebook: ['FACEBOOK_PAGE_ID', 'FACEBOOK_PAGE_TOKEN'],
  telegram: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
  mastodon: ['MASTODON_URL', 'MASTODON_ACCESS_TOKEN'],
  linkedin: ['LINKEDIN_PERSON_ID', 'LINKEDIN_ACCESS_TOKEN'],
  pinterest: ['PINTEREST_BOARD_ID', 'PINTEREST_ACCESS_TOKEN'],
}

const local = {
  id: 'local',
  name: '本地试发',
  connected: true,
  handle: '仅自己可见',
  description: '模拟完整发布流程，只在本机保留记录，不会发送到社交平台。',
  accepts: ['text', 'image', 'video'],
  maxFiles: 10,
  maxChars: 30000,
  setup: '',
}
const bad = (message) => {
  throw Object.assign(new Error(message), { status: 400 })
}

function validateValues(id, values) {
  const keys = fields[id]
  if (typeof values !== 'object' || Array.isArray(values) || !values) bad('请填写渠道配置。')
  const result = {}
  for (const key of keys) {
    const value = values[key]
    if (typeof value !== 'string' || !value.trim() || value.length > 8000 || /[\0\r\n]/.test(value))
      bad('请填写有效的 ' + key)
    result[key] = value.trim()
  }
  if (Object.entries(result).some(([key, value]) => /TOKEN|SECRET/.test(key) && /\s/.test(value)))
    bad('令牌不能包含空白字符。')
  if (['threads', 'instagram', 'facebook', 'pinterest'].includes(id) && !/^\d{1,30}$/.test(result[keys[0]]))
    bad('请输入数字 ID。')
  if (id === 'linkedin' && !/^(?:urn:li:person:)?[\w-]{1,64}$/.test(result.LINKEDIN_PERSON_ID))
    bad('请输入有效的 LinkedIn 个人 ID。')
  if (id === 'youtube' && !['private', 'unlisted', 'public'].includes(result.YOUTUBE_PRIVACY_STATUS))
    bad('视频可见性无效。')
  if (id === 'mastodon') {
    const url = URL.parse(result.MASTODON_URL)
    if (
      !url ||
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/'
    )
      bad('请填写 HTTPS 实例根地址。')
  }
  return result
}

export function makeDestinations(root, oauth) {
  const path = join(root, 'channels.json')
  let saved = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}
  const ids = Object.keys(fields)
  const fromEnv = new Set(ids.filter((id) => fields[id].some((key) => process.env[key])))
  const apiFor = (id) => (core.getChannels().some((c) => c.id === id) ? core : social)
  for (const id of ids) {
    if (saved[id] && !fromEnv.has(id)) Object.assign(process.env, validateValues(id, saved[id]))
  }
  const oauthActive = () => oauth?.handle() && !fromEnv.has('bluesky') && !saved.bluesky
  return {
    list() {
      const all = [...core.getChannels(), ...social.getChannels()]
      return [
        local,
        ...ids.map((id) => ({
          ...all.find((c) => c.id === id),
          fields: fields[id],
          fromEnv: fromEnv.has(id),
          saved: !!saved[id],
          ...(id === 'bluesky' && oauthActive()
            ? { oauth: true, connected: true, handle: '@' + oauth.handle() }
            : {}),
        })),
        ...webOnly,
      ]
    },
    configure(id, values) {
      if (!Object.hasOwn(fields, id)) bad('没有这个渠道。')
      if (id === 'bluesky' && oauthActive()) bad('请先解除 Bluesky 授权。')
      if (fromEnv.has(id)) bad('此渠道由环境变量管理。')
      const next = { ...saved }
      if (values === null) delete next[id]
      else next[id] = validateValues(id, values)
      const temp = path + '.' + randomUUID()
      writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' })
      renameSync(temp, path)
      saved = next
      for (const key of fields[id]) delete process.env[key]
      if (saved[id]) Object.assign(process.env, saved[id])
    },
    validate(id, data) {
      if (webOnly.some((item) => item.id === id)) bad('此渠道需要通过网页辅助发布。')
      if (id === 'bluesky' && oauthActive()) return core.validateBlueskyOAuth(data)
      if (id !== 'local') apiFor(id).validate(id, data)
    },
    async publish(id, data) {
      if (id === 'local') return { remoteId: 'local-' + randomUUID() }
      if (id === 'bluesky' && oauthActive()) return oauth.publish(data)
      return apiFor(id).publish(id, data)
    },
  }
}
