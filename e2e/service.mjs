import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server/app.mjs'
const directory = mkdtempSync(join(tmpdir(), 'posthub-ui-'))
process.env = {}
const { app, store } = createApp({ directory, port: 14873, browser: { probe: async () => '123456' } })
const server = app.listen(14873, '127.0.0.1')
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => {
    server.close()
    store.close()
    rmSync(directory, { recursive: true, force: true })
    process.exit(0)
  })
