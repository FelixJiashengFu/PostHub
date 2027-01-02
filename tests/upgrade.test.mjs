import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { createApp } from '../server/app.mjs'
import { makeWebAccounts, probeAccount, webReceipt } from '../server/web-accounts.mjs'
import { makeBlueskyOAuth } from '../server/bluesky-oauth.mjs'
import { openStore } from '../server/store.mjs'
import { createQueue } from '../server/queue.mjs'

const draft = { text: 'Studio', mediaIds: [], channelIds: ['x'], scheduledAt: null }
const due = '2026-01-01T00:00:00.000Z'
const folder = () => mkdtempSync(join(tmpdir(), 'posthub-upgrade-'))
const cleanup = (path) => rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
async function fixture(t, options = {}) {
  const directory = folder()
  const env = process.env
  process.env = {}
  let app, store, queue, server
  try {
    ;({ app, store, queue } = createApp({ directory, port: 0, ...options }))
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
  } catch (error) {
    if (server) await new Promise((r) => server.close(r))
    if (queue) await queue.stop()
    if (store) store.close()
    process.env = env
    cleanup(directory)
    throw error
  }
  t.after(async () => {
    await new Promise((r) => server.close(r))
    await queue.stop()
    store.close()
    process.env = env
    cleanup(directory)
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  async function api(path, method = 'GET', data, expected = 200, headers = {}) {
    const res = await fetch(origin + '/api' + path, {
      method,
      headers: { origin, 'Content-Type': 'application/json', 'X-PostHub-Client': '1', ...headers },
      body: JSON.stringify(data),
    })
    const body = res.status === 304 ? '' : await res.json()
    assert.equal(res.status, expected, method + ' ' + path + ' ' + JSON.stringify(body).slice(0, 130))
    return { body, tag: res.headers.get('etag') }
  }
  return { api, store, queue, directory }
}

test('conditional requests skip hydration on a hit and update on content, queue and account changes', async (t) => {
  const { api, store, queue } = await fixture(t, { browser: { probe: async () => 'example' } })
  const empty = await api('/state')
  const original = store.listPosts
  store.listPosts = () => {
    throw Error('cache should avoid queries')
  }
  await api('/state', 'GET', undefined, 304, { 'If-None-Match': empty.tag })
  assert.deepEqual((await api('/state')).body, empty.body)
  store.listPosts = original
  await api('/web-accounts/x/check', 'POST', { link: true })
  const account = await api('/state', 'GET', undefined, 200, { 'If-None-Match': empty.tag })
  assert.equal(account.body.channels.find((c) => c.id === 'x').webAccount.handle, 'example')
  const { id } = store.savePost({ ...draft, channelIds: ['local'], scheduledAt: due })
  const queued = await api('/state')
  await queue.tick()
  const sent = await api('/state', 'GET', undefined, 200, { 'If-None-Match': queued.tag })
  assert.equal(sent.body.posts[0].status, 'published')
  store.deletePost(id)
  const removed = await api('/state')
  assert.notEqual(removed.tag, sent.tag)
  assert.equal(removed.body.posts.length, 0)
})

test('paged MCP reads match sorted SQLite records without loading the workspace', async (t) => {
  const { api, store } = await fixture(t)
  for (let i = 0; i < 65; i++)
    store.savePost({ ...draft, text: 'Summer 海岸 ' + i, channelIds: ['bluesky', 'x'] })
  const file = store.addMedia({ name: 'Poster.JPG', mime: 'image/jpeg', size: 12 })
  store.addMedia({ name: 'film.mp4', mime: 'video/mp4', size: 30 })
  const first = store.savePost({ ...draft, text: '💡'.repeat(170), mediaIds: [file.id] })
  store.listPosts = () => {
    throw Error('no full snapshot')
  }
  store.listMedia = () => {
    throw Error('no full snapshot')
  }
  assert.equal((await api('/posts/' + first.id)).body.text, first.text)
  const list = await api('/posts?limit=1')
  assert.equal([...list.body.posts[0].preview].length, 160)
  assert.deepEqual(list.body.posts[0].mediaIds, [file.id])
  const result = await api('/posts?query=SUMMER&channelId=x&offset=60&limit=5')
  assert.equal(result.body.total, 65)
  assert.equal(result.body.nextOffset, null)
  assert.equal(result.body.posts.at(-1).preview, 'Summer 海岸 0')
  assert.deepEqual(result.body.posts[0].channelIds, ['bluesky', 'x'])
  assert.equal((await api('/media?query=poster&type=image')).body.total, 1)
  assert.equal((await api('/channels')).body.channels.length, 16)
  for (const url of ['/posts?limit=0', '/posts?offset=-2', '/media?limit=51', '/posts?query=a&query=b'])
    await api(url, 'GET', undefined, 400)
})

test('same request key returns one post and refuses to silently change it', async (t) => {
  const { api, queue, store } = await fixture(t)
  const headers = { 'Idempotency-Key': 'example-request-657852' }
  const payload = { ...draft, channelIds: ['local'], scheduledAt: due }
  const first = await api('/posts', 'POST', payload, 201, headers)
  await queue.tick()
  const again = await api('/posts', 'POST', payload, 201, headers)
  assert.equal(again.body.id, first.body.id)
  assert.equal(again.body.status, 'published')
  assert.equal(store.listPosts().length, 1)
  await api('/posts', 'POST', { ...payload, text: 'Different content' }, 409, headers)
  await api('/posts', 'POST', { ...draft, channelIds: ['local', 'x'] }, 400)
})

test('queue overlaps independent channels, caps concurrency, serializes a channel and honors new arrivals', async (t) => {
  const store = openStore(':memory:')
  t.after(store.close)
  const order = []
  const running = new Set()
  const gate = Promise.withResolvers()
  let peak = 0
  const queue = createQueue(
    store,
    async (id, post) => {
      assert.equal(running.has(id), false)
      running.add(id)
      peak = Math.max(peak, running.size)
      order.push(id + post.text)
      if (id === 'a' && post.text === '1') await gate.promise
      else await wait(3)
      running.delete(id)
      return { remoteId: id }
    },
    2,
  )
  const first = store.savePost({ ...draft, text: '1', channelIds: ['a', 'b', 'c'], scheduledAt: due })
  const drain = queue.tick()
  await wait(50)
  assert.deepEqual(order, ['a1', 'b1', 'c1'])
  const second = store.savePost({ ...draft, text: '2', channelIds: ['a', 'd'], scheduledAt: due })
  const next = queue.tick()
  await wait(10)
  assert.deepEqual(order, ['a1', 'b1', 'c1', 'd2'])
  gate.resolve()
  await Promise.all([drain, next])
  assert.equal(peak, 2)
  assert.equal(order.at(-1), 'a2')
  for (const item of [first, second]) assert.equal(store.getPost(item.id).status, 'published')
})

test('draining a worker never claims new jobs until restart', async (t) => {
  const store = openStore(':memory:')
  t.after(store.close)
  const gate = Promise.withResolvers()
  const queue = createQueue(store, () => gate.promise, 1)
  const job = store.savePost({ ...draft, channelIds: ['a', 'b'], scheduledAt: due })
  queue.tick()
  const done = queue.stop()
  gate.resolve({ remoteId: 'first' })
  await done
  assert.deepEqual(
    store.getPost(job.id).deliveries.map((d) => d.status),
    ['published', 'pending'],
  )
  const sent = []
  const next = createQueue(store, async (id) => {
    sent.push(id)
  })
  next.recover()
  await next.tick()
  assert.deepEqual(sent, ['b'])
})

test('browser verification stores only identity and time, rejects account switches and clears on unlink', async (t) => {
  const root = folder()
  t.after(() => cleanup(root))
  let user = 'example'
  const web = makeWebAccounts(root, { probe: async () => user })
  await assert.rejects(web.verify('x'), { status: 409 })
  const saved = await web.verify('x', true)
  assert.deepEqual(Object.keys(saved).sort(), ['checkedAt', 'handle'])
  user = 'someone_else'
  await assert.rejects(web.verify('x', true), { status: 409 })
  assert.equal(web.account('x').handle, 'example')
  const file = join(root, 'browser-accounts.json')
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
  const restored = makeWebAccounts(root)
  assert.equal(restored.account('x').handle, 'example')
  restored.unlink('x')
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {})
})

test('browser connector reads only a fixed UI attribute and closes only its own temporary tab', async () => {
  const calls = []
  const invoke = async (tool, args) => {
    calls.push({ tool, args })
    if (tool === 'tabs' && args.action === 'new') return 'opened [7001]'
    if (tool === 'eval') return '<page-content untrusted="true">\n"example"\n\n(metadata)\n</page-content>'
    return 'ok'
  }
  assert.equal(await probeAccount('x', invoke, 1), 'example')
  assert.deepEqual(
    calls.map((c) => c.tool),
    ['status', 'learnings', 'tabs', 'eval', 'tabs'],
  )
  assert.equal(calls[3].args.tabId, 7001)
  assert.match(calls[3].args.expr, /location.origin/)
  assert.doesNotMatch(calls[3].args.expr, /cookie|localStorage|sessionStorage|fetch\(/)
  assert.deepEqual(calls[4].args, { action: 'close', tabId: 7001 })
  await assert.rejects(
    probeAccount('x', async (tool, args) => (tool === 'eval' ? 'null' : invoke(tool, args)), 1),
    { status: 409 },
  )
  assert.deepEqual(calls.at(-1).args, { action: 'close', tabId: 7001 })
})

test('web preparation validates an existing draft, preserves the pending state and records explicit receipts only', async (t) => {
  const { api, store } = await fixture(t, {
    browser: { probe: async (id) => (id === 'x' ? 'example' : 'demo.bsky.social') },
  })
  for (const id of ['x', 'bluesky']) await api('/web-accounts/' + id + '/check', 'POST', { link: true })
  const post = store.savePost({ ...draft, channelIds: ['x', 'bluesky'] })
  const base = '/posts/' + post.id
  const path = base + '/web/x'
  const args = { expectedHandle: 'example', updatedAt: post.updatedAt }
  await api(path + '/prepare', 'POST', { ...args, expectedHandle: 'wrong' }, 409)
  const check = await api(path + '/prepare', 'POST', args)
  assert.equal(check.body.sent, false)
  assert.equal(store.getPost(post.id).status, 'draft')
  await api(base, 'PUT', { ...draft, scheduledAt: due }, 400)
  const receipt = { ...args, url: 'https://x.com/example/status/123?s=20', confirmed: true }
  await api(path + '/receipt', 'POST', { ...receipt, confirmed: false }, 409)
  await api(path + '/receipt', 'POST', { ...receipt, url: 'https://x.com/someone/status/123' }, 409)
  const first = await api(path + '/receipt', 'POST', receipt)
  assert.equal(first.body.status, 'draft')
  assert.equal(first.body.deliveries[0].url, 'https://x.com/example/status/123')
  await api(path + '/receipt', 'POST', receipt, 409)
  await api(base, 'PUT', draft, 409)
  await api(path + '/prepare', 'POST', { ...args, updatedAt: first.body.updatedAt }, 409)
  const rest = { updatedAt: first.body.updatedAt, expectedHandle: 'demo.bsky.social' }
  await api(base + '/web/bluesky/prepare', 'POST', rest)
  const done = await api(base + '/web/bluesky/receipt', 'POST', {
    ...rest,
    url: 'https://bsky.app/profile/demo.bsky.social/post/xyz',
    confirmed: true,
  })
  assert.equal(done.body.status, 'published')
  assert.equal(
    done.body.deliveries.every((d) => d.status === 'published'),
    true,
  )
})

test('web receipts reject drafts, arbitrary domains and mismatched authors', () => {
  for (const url of [
    'https://x.com/home',
    'https://x.com/example/status/create',
    'https://example.com/example/status/1',
    'https://x.com/other/status/1',
  ])
    assert.throws(() => webReceipt('x', url, 'example'))
  assert.equal(
    webReceipt('youtube', 'https://www.youtube.com/watch?v=0123456789a&feature=x', 'example'),
    'https://www.youtube.com/watch?v=0123456789a',
  )
  assert.throws(() => webReceipt('tiktok', 'https://www.tiktok.com/@other/video/23', 'example'))
  assert.throws(() => webReceipt('bluesky', 'https://bsky.app/profile/user.test/post/2', 'example'))
})

test('Bluesky OAuth callback binds only its own subject, persists and revokes without exposing grant data', async (t) => {
  const root = folder()
  t.after(() => cleanup(root))
  let expected = 'did:plc:example'
  const stateHandle = 'demo.example'
  const create = ({ stores, metadata }) => {
    const session = {
      sessionId: 'grant',
      did: 'did:plc:example',
      getTokenInfo: async () => ({ scope: ['atproto', ...metadata.scope].join(' ') }),
      signOut: async () => stores.sessions.delete('grant'),
    }
    return {
      callback: async () => {
        stores.sessions.set('grant', { auth: 'fake-offline-value' })
        return { session, state: { handle: stateHandle, did: expected } }
      },
      revoke: async (id) => stores.sessions.delete(id),
    }
  }
  const oauth = makeBlueskyOAuth(root, 4783, create)
  const params = new URLSearchParams({ state: 'ok' })
  await assert.rejects(oauth.finish(params, 'wrong', () => true))
  await assert.rejects(oauth.finish(params, 'ok', () => false))
  expected = 'did:plc:different'
  await assert.rejects(oauth.finish(params, 'ok', () => true))
  assert.equal(oauth.handle(), undefined)
  expected = 'did:plc:example'
  await oauth.finish(params, 'ok', () => true)
  const file = join(root, 'bluesky-oauth.json')
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
  const restored = makeBlueskyOAuth(root, 4783, create)
  assert.equal(restored.handle(), stateHandle)
  await restored.disconnect()
  assert.equal(existsSync(file), false)
})

test('video plans split formats into separate drafts, validate inputs and reuse a batch on retry', async (t) => {
  const { copyFileSync } = await import('node:fs')
  const { store, directory, api } = await fixture(t)
  const file = join(directory, 'video-plan.json')
  assert.deepEqual((await api('/video-plan')).body.targets, [])
  copyFileSync(new URL('../docs/video-plan.example.json', import.meta.url), file)
  const info = (await api('/video-plan')).body.targets
  assert.equal(info.length, 10)
  assert.equal(info.filter((c) => c.channelId === 'wechat').length, 2)
  const video = (name) => store.addMedia({ name, mime: 'video/mp4', size: 200 }).id
  const files = {
    landscape: video('wide'),
    portrait: video('tall'),
    portraitCanvas: video('with-background'),
  }
  const payload = { text: 'Demo', batchId: 'first-local-batch', captions: { x: 'X caption' }, files }
  await api('/video-drafts', 'POST', { ...payload, files: { portrait: files.portrait } }, 400)
  await api('/video-drafts', 'POST', { ...payload, files: { ...files, portrait: files.landscape } }, 400)
  assert.equal(store.listPosts().length, 0)
  const group = (await api('/video-drafts', 'POST', payload)).body
  assert.equal(group.drafts.length, 10)
  for (const result of group.drafts) {
    const entry = store.getPost(result.id)
    assert.equal(entry.scheduledAt, null)
    assert.equal(entry.status, 'draft')
    assert.deepEqual(entry.channelIds, [result.channelId])
    assert.equal(entry.text, result.channelId === 'x' ? 'X caption' : 'Demo')
    assert.deepEqual(entry.mediaIds, [files[result.variant]])
  }
  assert.deepEqual((await api('/video-drafts', 'POST', payload)).body, group)
  await api('/video-drafts', 'POST', { ...payload, text: 'Changed' }, 409)
  assert.equal(store.listPosts().length, 10)
  const xhs = (
    await api('/video-drafts', 'POST', {
      ...payload,
      batchId: 'rednote-only-1',
      channelIds: ['xiaohongshu'],
      files: { landscape: files.landscape, portrait: files.portrait },
    })
  ).body
  assert.deepEqual(
    xhs.drafts.map((d) => d.variant),
    ['landscape', 'portrait'],
  )
})

test('batches stay atomic if a file disappears', (t) => {
  const store = openStore(':memory:')
  t.after(store.close)
  assert.throws(() => store.createBatch('broken-batch', [draft, { ...draft, mediaIds: ['missing'] }]))
  assert.equal(store.listPosts().length, 0)
})

test('no web delivery can be recorded before the browser identity was checked for that revision', async (t) => {
  const { api, store } = await fixture(t, { browser: { probe: async () => 'example' } })
  await api('/web-accounts/x/check', 'POST', { link: true })
  const post = store.savePost(draft)
  const path = '/posts/' + post.id + '/web/x/'
  const input = {
    expectedHandle: 'example',
    updatedAt: post.updatedAt,
    url: 'https://x.com/example/status/3456',
    confirmed: true,
  }
  await api(path + 'receipt', 'POST', input, 409)
  await api(path + 'prepare', 'POST', input)
  const edit = store.savePost({ ...draft, text: 'edited' }, post.id)
  await api(path + 'receipt', 'POST', { ...input, updatedAt: edit.updatedAt }, 409)
  assert.equal(store.getPost(post.id).status, 'draft')
})
