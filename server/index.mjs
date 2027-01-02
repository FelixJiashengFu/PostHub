import { homedir } from 'node:os'
import { join } from 'node:path'
import { existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { createApp } from './app.mjs'

process.umask(0o077)
if (existsSync('.env')) process.loadEnvFile('.env')
const port = Number(process.env.POSTHUB_PORT || 4783)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('POSTHUB_PORT 端口无效。')
const directory = process.env.POSTHUB_DATA_DIR || join(homedir(), '.posthub')
mkdirSync(directory, { recursive: true, mode: 0o700 })

// Recovery must never mark another live worker's in-flight deliveries as failed.
const lock = new DatabaseSync(join(directory, 'worker.sqlite'))
try {
  lock.exec('BEGIN EXCLUSIVE')
} catch {
  console.error('无法独占数据目录。请检查已有的 PostHub 实例和目录权限。')
  process.exit(1)
}
process.on('exit', () => lock.close())
const server = createServer()
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? 'PostHub 端口已被占用，请检查已有实例。' : err.message)
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  const { app, queue, tick, store } = createApp({ directory, port })
  server.on('request', app)
  queue.recover()
  tick()
  const timer = setInterval(tick, 2500).unref()
  let draining = false
  async function stop() {
    if (draining) return
    draining = true
    clearInterval(timer)
    const done = new Promise((resolve) => server.close(resolve))
    const deadline = setTimeout(() => process.exit(1), 30000).unref()
    await Promise.all([done, queue.stop()])
    clearTimeout(deadline)
    store.close()
    process.exit(0)
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  if (process.env.POSTHUB_STDIN_CONTROL === '1') {
    // Used by the Windows tray app. Writing "shutdown" or closing stdin stops this process.
    let pending = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => {
      pending += chunk
      const lines = pending.split(/\r?\n/)
      pending = lines.pop()
      if (lines.some((line) => line.trim() === 'shutdown')) stop()
      if (pending.length > 64) pending = pending.slice(-64)
    })
    process.stdin.on('end', stop)
    process.stdin.on('error', stop)
    process.stdin.resume()
  }
  console.log('PostHub  →  http://127.0.0.1:' + port)
})
