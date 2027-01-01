import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from '../server/app.mjs'

const channels = {
  bluesky: { BLUESKY_HANDLE: 'writer.example', BLUESKY_APP_PASSWORD: 'offline-secret-app' },
  x: { X_USER_TOKEN: 'offline-secret-x' },
  mastodon: { MASTODON_URL: 'https://social.example', MASTODON_ACCESS_TOKEN: 'offline-secret-m' },
  telegram: { TELEGRAM_CHAT_ID: '@sample', TELEGRAM_BOT_TOKEN: 'offline-secret-bot' },
  youtube: {
    YOUTUBE_CLIENT_ID: 'sample-client',
    YOUTUBE_CLIENT_SECRET: 'offline-secret-client',
    YOUTUBE_REFRESH_TOKEN: 'offline-secret-refresh',
    YOUTUBE_PRIVACY_STATUS: 'private',
  },
  instagram: { INSTAGRAM_USER_ID: '123', INSTAGRAM_ACCESS_TOKEN: 'offline-secret-ig' },
  facebook: { FACEBOOK_PAGE_ID: '321', FACEBOOK_PAGE_TOKEN: 'offline-secret-fb' },
  threads: { THREADS_USER_ID: '567', THREADS_ACCESS_TOKEN: 'offline-secret-th' },
  linkedin: { LINKEDIN_PERSON_ID: 'person_42', LINKEDIN_ACCESS_TOKEN: 'offline-secret-in' },
  pinterest: { PINTEREST_BOARD_ID: '987', PINTEREST_ACCESS_TOKEN: 'offline-secret-pin' },
}

async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'posthub-config-'))
  const file = join(directory, 'channels.json')
  const environment = process.env
  const loopback = globalThis.fetch
  const external = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Offline test attempted an external request')
  })
  let close, origin, queue
  t.after(async () => {
    try {
      await close?.()
    } finally {
      process.env = environment
      rmSync(directory, { recursive: true, force: true })
    }
    assert.equal(external.mock.callCount(), 0)
  })

  async function restart(variables = {}) {
    await close?.()
    // Each new server sees only its startup variables, just like a fresh process.
    process.env = { ...variables }
    const service = createApp({ directory, port: 0 })
    const server = service.app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    queue = service.queue
    origin = 'http://127.0.0.1:' + server.address().port
    close = async () => {
      await new Promise((resolve) => server.close(resolve))
      await service.queue.tick()
      service.store.close()
    }
  }

  async function api(path, method = 'GET', body, status = 200) {
    const response = await loopback(origin + '/api/' + path, {
      method,
      headers: { origin, 'content-type': 'application/json', 'x-posthub-client': '1' },
      body: JSON.stringify(body),
      redirect: 'error',
    })
    const text = await response.text()
    assert.doesNotMatch(text, /offline-secret/)
    assert.equal(response.status, status, method + ' ' + path + ' ' + text)
    return JSON.parse(text)
  }

  await restart()
  return {
    api,
    file,
    restart,
    tick: () => queue.tick(),
    disk: () => JSON.parse(readFileSync(file, 'utf8')),
    configure: (id, values, status) => api('channels/' + id, 'PUT', { values }, status),
    channel: async (id) => (await api('state')).channels.find((channel) => channel.id === id),
  }
}

test('UI credentials for each channel persist without returning secrets in state or responses', async (t) => {
  const { api, file, configure, restart, disk } = await fixture(t)
  for (const [id, values] of Object.entries(channels)) {
    assert.deepEqual(await configure(id, values), { ok: true })
  }
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.deepEqual(disk(), channels)
  await restart()
  const state = await api('state')
  for (const id of Object.keys(channels)) {
    const item = state.channels.find((channel) => channel.id === id)
    assert.ok(item.connected && item.saved && !item.fromEnv, id)
  }
})

test('replacement is per account and removal survives restart', async (t) => {
  const { configure, channel, restart, disk } = await fixture(t)
  await configure('bluesky', channels.bluesky)
  await configure('x', channels.x)
  const next = { BLUESKY_HANDLE: 'second.example', BLUESKY_APP_PASSWORD: 'offline-secret-other' }
  await configure('bluesky', next)
  await configure('bluesky', { BLUESKY_HANDLE: 'incomplete.example' }, 400)
  assert.equal((await channel('bluesky')).handle, '@second.example')
  assert.deepEqual(disk(), { bluesky: next, x: channels.x })
  await restart()
  assert.equal((await channel('bluesky')).handle, '@second.example')
  await configure('bluesky', null)
  assert.equal((await channel('bluesky')).connected, false)
  assert.deepEqual(disk(), { x: channels.x })
  await restart()
  assert.equal((await channel('bluesky')).saved, false)
  assert.equal((await channel('x')).connected, true)
})

test('environment credentials override a whole channel without changing stored values', async (t) => {
  const { configure, channel, restart, disk } = await fixture(t)
  await configure('mastodon', channels.mastodon)
  const custom = { MASTODON_URL: 'https://second.example' }
  await restart(custom)
  const incomplete = await channel('mastodon')
  assert.ok(incomplete.fromEnv && !incomplete.connected)
  await configure('mastodon', null, 400)
  await restart({ ...custom, MASTODON_ACCESS_TOKEN: 'offline-secret-env' })
  assert.equal((await channel('mastodon')).handle, 'second.example')
  await configure('mastodon', channels.mastodon, 400)
  await configure('x', channels.x)
  assert.deepEqual(disk(), { mastodon: channels.mastodon, x: channels.x })
  await restart()
  assert.equal((await channel('mastodon')).handle, 'social.example')
})

test('channel setup rejects malformed values before activating them', async (t) => {
  const { channel, configure } = await fixture(t)
  await configure('unknown', {}, 400)
  await configure('x', { X_USER_TOKEN: 'offline-secret with space' }, 400)
  await configure('instagram', { ...channels.instagram, INSTAGRAM_USER_ID: 'handle' }, 400)
  await configure('linkedin', { ...channels.linkedin, LINKEDIN_PERSON_ID: 'urn:li:organization:1' }, 400)
  await configure('local', null, 400)
  await configure('x', { X_USER_TOKEN: 'offline-secret-invalid\nvalue' }, 400)
  await configure('youtube', { ...channels.youtube, YOUTUBE_PRIVACY_STATUS: 'unknown' }, 400)
  await configure('mastodon', { ...channels.mastodon, MASTODON_URL: 'http://insecure.example' }, 400)
  assert.equal((await channel('x')).connected, false)
  assert.equal((await channel('youtube')).connected, false)
  assert.equal((await channel('mastodon')).connected, false)
})

test('a scheduled post locks only its own channels until it is saved as a draft', async (t) => {
  const { api, configure, disk, restart } = await fixture(t)
  await configure('x', channels.x)
  const draft = { text: '待处理', channelIds: ['x'], mediaIds: [] }
  const post = await api('posts', 'POST', { ...draft, scheduledAt: '2099-01-01T12:00:00Z' }, 201)
  await restart()
  await configure('x', null, 409)
  await configure('x', { X_USER_TOKEN: 'offline-secret-replacement' }, 409)
  await configure('bluesky', channels.bluesky)
  assert.deepEqual(disk(), { x: channels.x, bluesky: channels.bluesky })
  await api('posts/' + post.id, 'PUT', draft)
  await configure('x', null)
  assert.deepEqual(disk(), { bluesky: channels.bluesky })
})

test('local publishing works offline and records one durable receipt', async (t) => {
  const { api, tick, restart } = await fixture(t)
  const draft = await api(
    'posts',
    'POST',
    {
      text: '仅本地',
      channelIds: ['local'],
      scheduledAt: new Date().toISOString(),
    },
    201,
  )
  await tick()
  const [post] = (await api('state')).posts
  assert.equal(post.id, draft.id)
  assert.equal(post.status, 'published')
  assert.equal(post.deliveries.length, 1)
  assert.match(post.deliveries[0].remoteId, /^local-/)
  assert.equal(post.deliveries[0].url, undefined)
  await restart()
  await tick()
  assert.deepEqual((await api('state')).posts, [post])
})
