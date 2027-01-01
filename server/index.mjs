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
  const { app, queue, tick } = createApp({ directory, port })
  server.on('request', app)
  queue.recover()
  tick()
  setInterval(tick, 5000).unref()
  console.log('PostHub  →  http://127.0.0.1:' + port)
})
