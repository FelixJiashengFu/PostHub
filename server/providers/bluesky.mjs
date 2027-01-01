import { bearer, blob, json, read, required } from './http.mjs'

const rpc = 'https://bsky.social/xrpc/'

// AT Protocol facet offsets refer to UTF-8 bytes, not JavaScript code units.
function facets(text) {
  const result = []
  for (const match of text.matchAll(
    /https?:\/\/[^\s<>"'，。！？、]+|(?<![\p{L}\p{N}_])#[\p{L}\p{M}\p{N}_]+/gu,
  )) {
    const value = match[0].replace(/[.,!?;:）】]+$/, '')
    const tag = value.startsWith('#')
    if (tag ? value.length > 65 : !URL.canParse(value)) continue
    const byteStart = Buffer.byteLength(text.slice(0, match.index))
    result.push({
      index: { byteStart, byteEnd: byteStart + Buffer.byteLength(value) },
      features: [
        tag
          ? { $type: 'app.bsky.richtext.facet#tag', tag: value.slice(1) }
          : { $type: 'app.bsky.richtext.facet#link', uri: value },
      ],
    })
  }
  return result
}

export async function bluesky({ BLUESKY_HANDLE, BLUESKY_APP_PASSWORD }, { text, media }) {
  const session = await read(
    rpc + 'com.atproto.server.createSession',
    json({
      identifier: BLUESKY_HANDLE.replace(/^@/, ''),
      password: BLUESKY_APP_PASSWORD,
    }),
    '应用密码登录',
  )
  const token = required(session.accessJwt)
  const repo = required(session.did)
  return sendBluesky({ repo, handle: session.handle }, { text, media }, (method, init, step) =>
    read(
      rpc + method,
      { ...init, headers: { ...init.headers, ...bearer(token) } },
      step,
      method.endsWith('uploadBlob') ? 300000 : 30000,
    ),
  )
}

export async function sendBluesky({ repo, handle }, { text, media }, request) {
  const record = {
    $type: 'app.bsky.feed.post',
    text,
    facets: facets(text),
    createdAt: new Date().toISOString(),
  }
  const images = []
  for (const file of media) {
    const data = await request(
      'com.atproto.repo.uploadBlob',
      {
        method: 'POST',
        headers: { 'Content-Type': file.mime },
        body: await blob(file),
      },
      '上传素材',
    )
    const asset = required(data.blob)
    if (file.mime === 'video/mp4') {
      record.embed = { $type: 'app.bsky.embed.video', video: asset }
    } else {
      images.push({ image: asset, alt: file.alt ?? '' })
    }
  }
  if (images.length) record.embed = { $type: 'app.bsky.embed.images', images }
  const result = await request(
    'com.atproto.repo.createRecord',
    json({
      repo,
      collection: record.$type,
      record,
    }),
    '发布帖子',
  )
  const remoteId = required(result.uri)
  const key = required(remoteId.split('/').at(-1))
  const profile = encodeURIComponent(handle || repo).replaceAll('%3A', ':')
  return { remoteId, url: `https://bsky.app/profile/${profile}/post/${encodeURIComponent(key)}` }
}
