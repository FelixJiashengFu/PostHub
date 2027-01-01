import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
const source = process.argv[2]
  ? pathToFileURL(process.argv[2]).href
  : new URL('../server/app.mjs', import.meta.url)
const { createApp } = await import(source)
const root = mkdtempSync(join(tmpdir(), 'posthub-bench-'))
const channels = ['a', 'b', 'c', 'd']
const targets = {
  list: () => channels.map((id) => ({ id, name: id, connected: true })),
  validate: () => {},
  publish: async () => {
    await wait(25)
    return { remoteId: 'ok' }
  },
}
const { app, store, queue } = createApp({ directory: root, port: 0, destinations: targets })
const http = app.listen(0, '127.0.0.1')
await once(http, 'listening')
const url = 'http://127.0.0.1:' + http.address().port + '/api'
const post = { text: 'Benchmark example. '.repeat(12), channelIds: channels, mediaIds: [], scheduledAt: null }
try {
  let latest
  for (let i = 0; i < 3000; i++) latest = store.savePost({ ...post, text: post.text + i })
  const sample = async (path, options) => {
    const timings = []
    let bytes = 0,
      etag
    for (let i = 0; i < 25; i++) {
      if (options === 'changed') latest = store.savePost({ ...post, text: post.text + 'rev' + i }, latest.id)
      const t = performance.now()
      const response = await fetch(url + path, {
        headers: options === 'constant' && etag ? { 'If-None-Match': etag } : {},
      })
      if (![200, 304].includes(response.status)) throw Error('HTTP ' + response.status)
      etag = response.headers.get('etag')
      bytes = (await response.arrayBuffer()).byteLength
      if (i >= 5) timings.push(performance.now() - t)
    }
    timings.sort((a, b) => a - b)
    return { p50_ms: +timings[9].toFixed(2), p95_ms: +timings[18].toFixed(2), bytes }
  }
  console.log('3,000 posts / 12,000 deliveries')
  console.log('unchanged state', await sample('/state', 'constant'))
  console.log('full state', await sample('/state'))
  console.log('state after edit', await sample('/state', 'changed'))
  const detail = await fetch(url + '/posts/' + latest.id)
  await detail.arrayBuffer()
  if (detail.ok) {
    console.log('single post', await sample('/posts/' + latest.id))
    console.log('list 10', await sample('/posts?limit=10'))
    console.log('channels', await sample('/channels'))
  }
  const due = { ...post, scheduledAt: '2020-01-01T00:00:00Z' }
  for (let i = 0; i < 4; i++) store.savePost(due)
  const start = performance.now()
  await queue.tick()
  console.log('16 mock deliveries, 25 ms per call', +(performance.now() - start).toFixed(1), 'ms')
} finally {
  await new Promise((resolve) => http.close(resolve))
  store.close()
  rmSync(root, { recursive: true, force: true })
}
