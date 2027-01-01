import { setTimeout as delay } from 'node:timers/promises'
import { bearer, blob, json, read, required } from './http.mjs'

export async function mastodon({ MASTODON_URL, MASTODON_ACCESS_TOKEN }, { text, media }) {
  const origin = new URL(MASTODON_URL).origin
  const headers = bearer(MASTODON_ACCESS_TOKEN)
  const ids = []
  for (const file of media) {
    const body = new FormData()
    body.set('file', await blob(file), file.name)
    if (file.alt) body.set('description', file.alt)
    let attachment = await read(
      origin + '/api/v2/media',
      {
        method: 'POST',
        headers,
        body,
      },
      '上传素材',
      300_000,
    )
    const id = required(attachment.id)
    const deadline = Date.now() + 180_000
    while (!attachment.url) {
      required(Date.now() < deadline, '等待媒体处理超时，帖子尚未发送')
      await delay(2000)
      attachment = await read(origin + '/api/v1/media/' + encodeURIComponent(id), { headers }, '查询媒体状态')
    }
    ids.push(id)
  }
  const status = await read(
    origin + '/api/v1/statuses',
    json(
      {
        status: text,
        media_ids: ids,
      },
      MASTODON_ACCESS_TOKEN,
    ),
    '发布帖子',
  )
  const link = URL.canParse(status.url) && new URL(status.url)
  const url = link && link.origin === origin ? origin + link.pathname : undefined
  return { remoteId: required(status.id), url }
}
