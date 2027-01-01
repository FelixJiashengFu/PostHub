import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { openAsBlob } from 'node:fs'
import { lstat, realpath } from 'node:fs/promises'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
let startup
export function ensureReady(api, port) {
  if (process.env.POSTHUB_AUTOSTART !== '1') return
  if (!startup)
    startup = start(api, port).finally(() => {
      startup = null
    })
  return startup
}

async function check(api) {
  try {
    const res = await fetch(api + '/health', { signal: AbortSignal.timeout(1800), redirect: 'error' })
    if (res.ok) {
      const body = await res.json()
      if (body?.app === 'PostHub' && body.ready === true && body.version) return true
    }
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false
    throw new Error('无法验证 PostHub 服务。')
  }
  throw new Error('端口已被占用或 PostHub 版本过旧，未执行请求。')
}

async function start(api, port) {
  if (await check(api)) return
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, POSTHUB_PORT: port },
  })
  child.unref()
  let failed = false
  child.once('error', () => {
    failed = true
  })
  for (let i = 0; i < 30 && !failed; i++) {
    await wait(120)
    if (await check(api)) return
  }
  throw new Error('PostHub 启动失败，请检查端口、数据目录及应用安装。')
}

export async function importMedia(inbox, name, api) {
  if (
    !name ||
    name.startsWith('.') ||
    /[\\/\u0000-\u001f]/.test(name) ||
    !/^.+\.(?:png|jpe?g|webp|mp4|webm|mov)$/i.test(name)
  )
    throw new Error('仅允许收件目录中的媒体文件名。')
  const root = await realpath(inbox)
  const path = join(root, name)
  const stat = await lstat(path)
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    stat.size === 0 ||
    stat.size > 1024 ** 3 ||
    (await realpath(path)) !== path
  )
    throw new Error('仅允许收件目录内的普通媒体文件。')
  const data = new FormData()
  data.append('name', name)
  data.append('file', await openAsBlob(path), name)
  const res = await fetch(api + '/media', {
    method: 'POST',
    headers: { 'X-PostHub-Client': '1' },
    redirect: 'error',
    body: data,
    signal: AbortSignal.timeout(300000),
  })
  const media = await res.json()
  if (!res.ok) throw new Error(media.error)
  return { media }
}
