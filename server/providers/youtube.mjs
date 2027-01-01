import { bearer, blob, json, read, request, required } from './http.mjs'

export function youtubeMetadata(text) {
  const [title, ...rest] = text.trim().split(/\r?\n/)
  const description = rest.join('\n').trim()
  required(title && [...title].length <= 100, '请用文案第一行填写 1–100 字的视频标题')
  required(!/[<>]/.test(text), '视频标题和介绍不能包含尖括号')
  return { title, description }
}

export async function youtubeAccessToken(env) {
  required(
    env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET && env.YOUTUBE_REFRESH_TOKEN,
    '请先配置 YouTube 账号',
  )
  const auth = await read(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: env.YOUTUBE_CLIENT_ID,
        client_secret: env.YOUTUBE_CLIENT_SECRET,
        refresh_token: env.YOUTUBE_REFRESH_TOKEN,
      }),
    },
    '刷新 Google 授权',
  )
  return required(auth.access_token)
}

export async function youtube(env, { text, media: [video] }) {
  const token = await youtubeAccessToken(env)
  const init = json(
    {
      snippet: youtubeMetadata(text),
      status: { privacyStatus: env.YOUTUBE_PRIVACY_STATUS || 'private' },
    },
    token,
  )
  init.headers['X-Upload-Content-Length'] = String(video.size)
  init.headers['X-Upload-Content-Type'] = video.mime
  const session = await request(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    init,
    '初始化视频上传',
  )
  const location = new URL(required(session.headers.get('Location')))
  const hosts = ['www.googleapis.com', 'youtube.googleapis.com', 'upload.googleapis.com']
  required(
    location.protocol === 'https:' &&
      hosts.includes(location.host) &&
      !location.username &&
      !location.password &&
      location.pathname === '/upload/youtube/v3/videos',
    'Google 返回了无法识别的上传地址，已停止发送',
  )
  const data = await read(
    location.href,
    {
      method: 'PUT',
      headers: bearer(token),
      body: await blob(video),
    },
    '上传视频',
    900_000,
  )
  const remoteId = required(data.id)
  return { remoteId, url: 'https://youtu.be/' + encodeURIComponent(remoteId) }
}
