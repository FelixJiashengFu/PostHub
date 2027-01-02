import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const serverScript = join(root, 'server', 'index.mjs')

async function freePort() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}

async function startServer(t) {
  const directory = mkdtempSync(join(tmpdir(), 'posthub-runtime-'))
  const port = await freePort()
  const child = spawn(process.execPath, [serverScript], {
    cwd: directory,
    env: { ...process.env, POSTHUB_PORT: String(port), POSTHUB_DATA_DIR: directory, POSTHUB_STDIN_CONTROL: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  child.stdout.resume()
  child.stderr.resume()
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill()
      await once(child, 'exit').catch(() => {})
    }
    rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
  })
  const url = 'http://127.0.0.1:' + port
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('server exited before becoming ready: ' + child.exitCode)
    try {
      const response = await fetch(url + '/api/health')
      if (response.ok) return { child, url }
    } catch {}
    await wait(50)
  }
  throw new Error('server did not become ready')
}

test('server stops cleanly when stdin control requests shutdown or closes', async (t) => {
  for (const mode of ['line', 'end']) {
    const { child, url } = await startServer(t)
    const exited = once(child, 'exit')
    if (mode === 'line') child.stdin.write('shutdown\n')
    else child.stdin.end()
    const result = await Promise.race([exited, wait(15000).then(() => { throw new Error('server did not stop after ' + mode) })])
    assert.equal(result[0], 0, 'expected clean exit for ' + mode)
    await assert.rejects(fetch(url + '/api/health'))
  }
})
