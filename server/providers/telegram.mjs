import { blob, read, required } from './http.mjs'

function kind(file) {
  return file.mime === 'video/mp4' ? 'video' : 'photo'
}

export async function telegram({ TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID }, { text, media }) {
  const body = new FormData()
  body.set('chat_id', TELEGRAM_CHAT_ID)
  let method
  if (media.length === 0) {
    method = 'sendMessage'
    body.set('text', text)
  } else if (media.length === 1) {
    const file = media[0]
    const type = kind(file)
    method = type === 'video' ? 'sendVideo' : 'sendPhoto'
    body.set(type, await blob(file), file.name)
    if (text) body.set('caption', text)
  } else {
    method = 'sendMediaGroup'
    const album = []
    for (const [i, file] of media.entries()) {
      const key = 'asset' + i
      body.set(key, await blob(file), file.name)
      album.push({ type: kind(file), media: 'attach://' + key, caption: i === 0 ? text : undefined })
    }
    body.set('media', JSON.stringify(album))
  }
  const res = await read(
    `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: 'POST',
      body,
    },
    '发送消息',
    media.length ? 300_000 : 30_000,
  )
  required(res.ok === true, '机器人发送失败，请检查频道及权限')
  const first = Array.isArray(res.result) ? res.result[0] : res.result
  const remoteId = String(required(first?.message_id))
  const handle = first.chat?.username
  const url =
    handle && /^[a-zA-Z0-9_]+$/.test(handle)
      ? `https://t.me/${handle}/${encodeURIComponent(remoteId)}`
      : undefined
  return { remoteId, url }
}
