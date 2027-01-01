import { setTimeout as delay } from 'node:timers/promises'
import { bearer, blob, json, read, request, required } from './http.mjs'

const api = 'https://api.x.com/2'
const upload = api + '/media/upload'
const chunkSize = 3_000_000

async function uploadVideo(file, token) {
  const init = await read(
    upload + '/initialize',
    json(
      {
        media_type: file.mime,
        media_category: 'tweet_video',
        total_bytes: file.size,
      },
      token,
    ),
    '创建视频上传',
  )
  const id = required(init.data?.id)
  const path = upload + '/' + encodeURIComponent(id)
  const source = await blob(file)
  for (let start = 0; start < source.size; start += chunkSize) {
    const chunk = await source.slice(start, start + chunkSize).arrayBuffer()
    const res = await request(
      path + '/append',
      json(
        {
          segment_index: start / chunkSize,
          media: Buffer.from(chunk).toString('base64'),
        },
        token,
      ),
      '上传视频分段',
      120_000,
    )
    await res.body?.cancel()
  }
  const result = await read(
    path + '/finalize',
    {
      method: 'POST',
      headers: bearer(token),
    },
    '完成视频上传',
  )
  let info = result.data?.processing_info
  const deadline = Date.now() + 300_000
  while (info && info.state !== 'succeeded') {
    required(['pending', 'in_progress'].includes(info.state), '视频处理失败，请检查视频编码与时长')
    const wait = Math.max(1, Number(info.check_after_secs ?? 2)) * 1000
    required(Date.now() + wait < deadline, '等待视频处理超时，帖子尚未发送')
    await delay(wait)
    const status = await read(
      upload + '?media_id=' + encodeURIComponent(id),
      {
        headers: bearer(token),
      },
      '查询视频状态',
    )
    info = required(status.data?.processing_info)
  }
  required(result.data?.id)
  return id
}

async function uploadImage(file, token) {
  const body = new FormData()
  body.set('media_category', 'tweet_image')
  body.set('media', await blob(file), file.name)
  const result = await read(upload, { method: 'POST', headers: bearer(token), body }, '上传图片', 120_000)
  return required(result.data?.id)
}

export async function x({ X_USER_TOKEN }, { text, media }) {
  const ids = []
  for (const file of media) {
    const send = file.mime === 'video/mp4' ? uploadVideo : uploadImage
    ids.push(await send(file, X_USER_TOKEN))
  }
  const result = await read(
    api + '/tweets',
    json(
      {
        text: text || undefined,
        media: ids.length ? { media_ids: ids } : undefined,
      },
      X_USER_TOKEN,
    ),
    '发布帖子',
  )
  const remoteId = required(result.data?.id)
  return { remoteId, url: 'https://x.com/i/status/' + encodeURIComponent(remoteId) }
}
