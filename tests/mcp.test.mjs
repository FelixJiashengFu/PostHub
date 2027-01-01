import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const draft = {
  id: 'p1',
  text: 'Launch',
  channelIds: ['test'],
  mediaIds: ['image1'],
  updatedAt: '2025-05-17T06:00:00.000Z',
  status: 'draft',
  scheduledAt: null,
  deliveries: [],
}
const version = { postId: draft.id, updatedAt: draft.updatedAt }
const fields = { text: 'Hello', channelIds: ['test'], mediaIds: [] }

async function fixture(t, allowPublish = false) {
  const writes = []
  const state = {
    posts: [draft, { ...draft, id: 'p2', status: 'published' }],
    media: [
      { id: 'image1', mime: 'image/png', name: 'Moon.png', size: 500, path: '/local' },
      { id: 'video1', mime: 'video/mp4', name: 'Moon.mp4', size: 800 },
    ],
    channels: [{ id: 'test', name: 'Test', connected: true, accepts: ['image', 'text'] }],
  }
  const api = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://127.0.0.1')
      if (url.pathname === '/api/channels') return res.end(JSON.stringify({ channels: state.channels }))
      const post = state.posts.find((p) => '/api/posts/' + p.id === url.pathname)
      if (post) return res.end(JSON.stringify(post))
      const key = url.pathname === '/api/posts' ? 'posts' : url.pathname === '/api/media' ? 'media' : ''
      if (!key) {
        res.statusCode = 404
        return res.end(JSON.stringify({ error: 'missing' }))
      }
      const { status, type, query = '', channelId, offset, limit } = Object.fromEntries(url.searchParams)
      const results = state[key].filter(
        (v) =>
          (!status || status === v.status) &&
          (!type || v.mime.startsWith(type + '/')) &&
          (!channelId || v.channelIds.includes(channelId)) &&
          (v.text || v.name).toLowerCase().includes(query.toLowerCase()),
      )
      const end = Number(offset) + Number(limit)
      return res.end(
        JSON.stringify({
          [key]: results.slice(Number(offset), end),
          nextOffset: end < results.length ? end : null,
          total: results.length,
        }),
      )
    }
    let body = ''
    for await (const chunk of req) body += chunk
    const input = JSON.parse(body)
    writes.push({ url: req.url, method: req.method, headers: req.headers, input })
    if (input.text === 'stale') {
      res.statusCode = 409
      return res.end(JSON.stringify({ error: '草稿版本冲突' }))
    }
    res.end(JSON.stringify({ ...draft, ...input, status: input.scheduledAt ? 'scheduled' : 'draft' }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => api.close())
  const client = new Client({ name: 'posthub-test', version: '1.0.0' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../mcp/index.mjs', import.meta.url))],
    env: {
      POSTHUB_PORT: String(api.address().port),
      ...(allowPublish ? { POSTHUB_ALLOW_PUBLISH: '1' } : {}),
    },
  })
  t.after(() => client.close())
  await client.connect(transport)
  const call = (name, args = {}) => client.callTool({ name, arguments: args })
  return { client, writes, call }
}

test('MCP over stdio: defaults to list and draft tools, searches and pages results', async (t) => {
  const { client, call, writes } = await fixture(t)
  const tools = (await client.listTools()).tools
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    'create_draft',
    'get_post',
    'list_channels',
    'list_media',
    'list_posts',
    'update_draft',
  ])
  const channels = (await call('list_channels')).structuredContent
  assert.equal(channels.allowPublish, false)
  assert.deepEqual(channels.channels[0].accepts, ['image', 'text'])
  const media = (await call('list_media', { query: 'moon', type: 'image' })).structuredContent
  assert.equal(media.total, 1)
  assert.equal(media.media[0].id, 'image1')
  assert.equal('path' in media.media[0], false)
  const page = (await call('list_posts', { limit: 1, query: 'LAUNCH', channelId: 'test' })).structuredContent
  assert.equal(page.total, 2)
  assert.equal(page.nextOffset, 1)
  assert.equal((await call('list_posts', { offset: page.nextOffset })).structuredContent.posts[0].id, 'p2')
  assert.equal((await call('list_posts', { status: 'draft' })).structuredContent.total, 1)
  assert.deepEqual((await call('get_post', { postId: 'p1' })).structuredContent.post, draft)
  assert.equal((await call('get_post', { postId: 'missing' })).isError, true)
  assert.equal(writes.length, 0)
})

test('MCP over stdio: draft edits require the current revision and never schedule', async (t) => {
  const { call, writes } = await fixture(t)
  assert.equal(
    (await call('create_draft', { ...fields, scheduledAt: new Date().toISOString() })).isError,
    true,
  )
  assert.equal((await call('update_draft', { ...fields, ...version, postId: 'p2' })).isError, true)
  assert.equal(
    (await call('update_draft', { ...fields, ...version, updatedAt: '2024-01-01T00:00:00Z' })).isError,
    true,
  )
  assert.equal(writes.length, 0)
  assert.equal((await call('create_draft', fields)).structuredContent.post.status, 'draft')
  assert.equal((await call('update_draft', { ...fields, ...version })).structuredContent.post.status, 'draft')
  assert.deepEqual(
    writes.map((w) => [w.method, w.url]),
    [
      ['POST', '/api/posts'],
      ['PUT', '/api/posts/p1'],
    ],
  )
  for (const write of writes) {
    assert.equal(write.headers['x-posthub-client'], '1')
    assert.deepEqual(write.input, { ...fields, scheduledAt: null })
  }
  assert.equal(writes[1].headers['x-posthub-draft-updated-at'], version.updatedAt)
  const conflict = await call('update_draft', { ...fields, ...version, text: 'stale' })
  assert.equal(conflict.isError, true)
  assert.match(conflict.content[0].text, /版本冲突/)
})

test('MCP over stdio: publishing requires opt-in, exact channels and explicit action confirmation', async (t) => {
  const { call, writes } = await fixture(t, true)
  assert.equal((await call('list_channels')).structuredContent.allowPublish, true)
  const confirmed = { ...version, confirmedChannelIds: ['test'] }
  const now = { ...confirmed, confirmPublishNow: true }
  const later = { ...confirmed, confirmSchedule: true, scheduledAt: '2099-05-10T16:00:00-04:00' }
  for (const input of [
    confirmed,
    { ...now, confirmPublishNow: false },
    { ...now, confirmedChannelIds: ['other'] },
    { ...now, postId: 'p2' },
    { ...now, scheduledAt: later.scheduledAt },
    { ...now, text: 'changed' },
  ]) {
    assert.equal((await call('publish_draft', input)).isError, true)
  }
  for (const input of [
    { ...later, confirmSchedule: false },
    { ...later, scheduledAt: '2099-05-10T16:00:00' },
    { ...later, scheduledAt: '2020-01-01T00:00:00Z' },
  ]) {
    assert.equal((await call('schedule_draft', input)).isError, true)
  }
  assert.equal(writes.length, 0)
  assert.equal((await call('schedule_draft', later)).structuredContent.post.status, 'scheduled')
  assert.equal(writes[0].input.scheduledAt, '2099-05-10T20:00:00.000Z')
  const start = Date.now()
  assert.equal((await call('publish_draft', now)).structuredContent.post.status, 'scheduled')
  const time = Date.parse(writes[1].input.scheduledAt)
  assert.ok(start <= time && time <= Date.now())
  for (const write of writes) {
    assert.equal(write.headers['x-posthub-draft-updated-at'], version.updatedAt)
    assert.deepEqual(write.input.channelIds, draft.channelIds)
    assert.deepEqual(write.input.mediaIds, draft.mediaIds)
    assert.equal(write.input.text, draft.text)
  }
})
