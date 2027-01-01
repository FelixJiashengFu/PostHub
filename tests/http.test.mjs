import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { crc32 } from 'node:zlib'
import { createApp } from '../server/app.mjs'

const draft = { text: '周末计划', channelIds: ['one'], mediaIds: [], scheduledAt: null }
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

async function fixture(t, publish = async () => ({})) {
  const directory = mkdtempSync(join(tmpdir(), 'posthub-http-'))
  const configured = []
  const destinations = {
    list: () => ['one', 'two', 'offline'].map((id) => ({ id, connected: id !== 'offline' })),
    configure: (id, values) => configured.push({ id, values }),
    validate: (id) => {
      if (id === 'offline') throw new Error('渠道离线')
    },
    publish,
  }
  const { app, store, queue } = createApp({ directory, port: 0, destinations })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await queue.tick()
    store.close()
    rmSync(directory, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const request = (path, options) => fetch(origin + '/api' + path, options)
  async function write(path, data, status, method = 'POST', headers = {}) {
    const multipart = data instanceof FormData
    const res = await request(path, {
      method,
      headers: {
        'x-posthub-client': '1',
        ...(multipart ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      body: multipart ? data : JSON.stringify(data),
    })
    const text = await res.text()
    assert.equal(res.status, status, method + ' ' + path + ' ' + text)
    return JSON.parse(text)
  }
  const state = async () => (await request('/state')).json()
  return { origin, directory, request, write, state, configured, queue }
}

test('HTTP writes require the client header, reject other origins, and restrict channel setup to the local page', async (t) => {
  const { request, write, origin, state, configured } = await fixture(t)
  assert.equal((await request('/state', { headers: { origin: 'https://example.org' } })).status, 403)
  assert.equal((await request('/posts', { method: 'POST' })).status, 403)
  const foreign = await request('/posts', {
    method: 'POST',
    headers: { 'x-posthub-client': '1', 'content-type': 'application/json', origin: 'https://example.org' },
    body: JSON.stringify(draft),
  })
  assert.equal(foreign.status, 403)
  const local = await request('/state', { headers: { origin } })
  assert.equal(local.status, 200)
  assert.match(local.headers.get('cache-control'), /no-store/)
  const values = { label: '测试' }
  await write('/channels/one', { values }, 403, 'PUT')
  assert.deepEqual(configured, [])
  await write('/channels/one', { values }, 200, 'PUT', { origin })
  assert.deepEqual(configured, [{ id: 'one', values }])
  assert.deepEqual((await state()).posts, [])
})

test('HTTP edits guard against stale browser and MCP drafts, and allow cancelling a future schedule', async (t) => {
  const { write, state, origin } = await fixture(t)
  const original = await write('/posts', draft, 201)
  const path = '/posts/' + original.id
  const firstVersion = { 'x-posthub-draft-updated-at': original.updatedAt }
  const edit = await write(path, { ...draft, text: '修订' }, 200, 'PUT', firstVersion)
  await write(path, draft, 409, 'PUT', firstVersion)
  await write(path, draft, 409, 'PUT', { 'if-unmodified-since-post': original.updatedAt })
  assert.deepEqual((await state()).posts, [edit])
  const planned = await write(path, { ...draft, scheduledAt: '2099-01-01T08:30:00-05:00' }, 200, 'PUT', {
    'if-unmodified-since-post': edit.updatedAt,
  })
  assert.equal(planned.scheduledAt, '2099-01-01T13:30:00.000Z')
  await write(path, draft, 409, 'PUT', { 'x-posthub-draft-updated-at': planned.updatedAt })
  await write(path, undefined, 409, 'DELETE')
  await write('/channels/one', { values: {} }, 409, 'PUT', { origin })
  const cancelled = await write(path, draft, 200, 'PUT')
  assert.equal(cancelled.status, 'draft')
  await write(path, undefined, 200, 'DELETE')
  assert.deepEqual((await state()).posts, [])
})

test('HTTP validation allows disconnected drafts but refuses invalid or unavailable destinations on send', async (t) => {
  const { write, state } = await fixture(t)
  const offline = { ...draft, channelIds: ['offline'] }
  const saved = await write('/posts', offline, 201)
  const now = new Date().toISOString()
  const error = await write('/posts/' + saved.id, { ...offline, scheduledAt: now }, 400, 'PUT')
  assert.match(error.error, /渠道离线/)
  for (const patch of [
    { text: '' },
    { channelIds: ['unknown'] },
    { channelIds: ['one', 'one'] },
    { scheduledAt: now, channelIds: [] },
    { scheduledAt: '2027-02-14T12:00:00' },
    { scheduledAt: '2027-02-30T12:00:00Z' },
  ])
    await write('/posts', { ...draft, ...patch }, 400)
  await write('/posts', { ...draft, mediaIds: ['missing'] }, 404)
  assert.deepEqual((await state()).posts, [saved])
})

test('immediate HTTP publishing and explicit retry send to failed destinations only', async (t) => {
  const calls = []
  const { write, state, queue } = await fixture(t, async (id, data) => {
    calls.push({ id, data })
    if (id === 'two' && calls.length === 2) throw new Error('请稍后重试')
    return { remoteId: id, url: 'https://example.org/' + id }
  })
  const post = await write(
    '/posts',
    { ...draft, channelIds: ['one', 'two'], scheduledAt: new Date().toISOString() },
    201,
  )
  const retryPath = '/posts/' + post.id + '/retry'
  await queue.tick()
  const [partial] = (await state()).posts
  assert.equal(partial.status, 'partial')
  assert.equal(partial.deliveries[1].error, '请稍后重试')
  assert.deepEqual(calls[0].data, { text: draft.text, media: [] })
  await write(retryPath, {}, 200)
  await queue.tick()
  const [published] = (await state()).posts
  assert.equal(published.status, 'published')
  assert.equal(published.deliveries[1].url, 'https://example.org/two')
  assert.deepEqual(
    calls.map((c) => c.id),
    ['one', 'two', 'two'],
  )
  await write(retryPath, {}, 409)
})

test('HTTP media upload verifies content, preserves bytes, exports ZIP, and cleans up after unlinking', async (t) => {
  const { directory, request, write, state } = await fixture(t)
  const upload = (bytes, status) => {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type: 'image/png' }), '照片.png')
    return write('/media', form, status)
  }
  await upload('plain text', 400)
  assert.deepEqual(readdirSync(join(directory, 'incoming')), [])
  assert.deepEqual(readdirSync(join(directory, 'media')), [])
  const media = await upload(png, 201)
  assert.equal(media.name, '照片.png')
  assert.equal(media.mime, 'image/png')
  assert.equal(media.size, png.length)
  assert.ok(!('path' in media))
  assert.deepEqual((await state()).media, [media])
  const path = '/media/' + media.id
  const download = await request(path + '?download')
  assert.match(download.headers.get('content-disposition'), /^attachment/)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), png)
  const preview = await request(path, { headers: { range: 'bytes=0-7' } })
  assert.equal(preview.status, 206)
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), png.subarray(0, 8))
  const post = await write('/posts', { ...draft, mediaIds: [media.id] }, 201)
  const postPath = '/posts/' + post.id
  const exported = await request(postPath + '/export')
  assert.equal(exported.status, 200)
  assert.match(exported.headers.get('content-disposition'), /\.zip/)
  const zip = Buffer.from(await exported.arrayBuffer())
  assert.equal(zip.readUInt32LE(), 0x04034b50)
  assert.ok(zip.includes('caption.txt'))
  const captionChecksum = Buffer.alloc(4)
  captionChecksum.writeUInt32LE(crc32(Buffer.from(post.text)))
  assert.ok(zip.includes(captionChecksum))
  assert.ok(zip.includes('01-照片.png'))
  assert.ok(zip.includes(png))
  await write(path, undefined, 409, 'DELETE')
  await write(postPath, undefined, 200, 'DELETE')
  await write(path, undefined, 200, 'DELETE')
  assert.deepEqual((await state()).media, [])
  assert.deepEqual(readdirSync(join(directory, 'media')), [])
  assert.equal((await request(path)).status, 404)
})
