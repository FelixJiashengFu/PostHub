import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getChannels, publish, validate } from '../server/providers.mjs'

const settings = {
  BLUESKY_HANDLE: 'author.test',
  BLUESKY_APP_PASSWORD: 'test-secret-bluesky',
  MASTODON_URL: 'https://social.example/',
  MASTODON_ACCESS_TOKEN: 'test-secret-mastodon',
  X_USER_TOKEN: 'test-secret-x',
  TELEGRAM_BOT_TOKEN: 'test-secret-telegram',
  TELEGRAM_CHAT_ID: '@sample',
  YOUTUBE_CLIENT_ID: 'sample',
  YOUTUBE_CLIENT_SECRET: 'test-secret-google',
  YOUTUBE_REFRESH_TOKEN: 'test-secret-refresh',
  YOUTUBE_PRIVACY_STATUS: '',
}
const text = '实验记录 #光学 https://example.org/fig'
const post = { text, media: [] }
const jpeg = { mime: 'image/jpeg', size: 5, name: 'sample.jpg' }
const mp4 = { mime: 'video/mp4', size: 5, name: 'sample.mp4' }

beforeEach((t) => {
  const previous = {}
  for (const key of Object.keys(settings)) previous[key] = process.env[key]
  Object.assign(process.env, settings)
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Unexpected request')
  })
})

function attach(t, ...files) {
  const directory = mkdtempSync(join(tmpdir(), 'posthub-test-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return files.map((file) => {
    const path = join(directory, file.name)
    writeFileSync(path, Buffer.alloc(file.size, 9))
    return { ...file, path }
  })
}

function responses(...responses) {
  const sent = []
  fetch.mock.mockImplementation(async (url, init) => {
    sent.push({ url, ...init })
    const reply = responses.shift()
    if (reply instanceof Error) throw reply
    if (reply instanceof Response) return reply
    return Response.json(reply)
  })
  return sent
}

test('channel settings are re-read and the UI receives no credentials', () => {
  const channels = getChannels()
  assert.equal(channels.length, 5)
  assert.ok(channels.every((item) => item.connected))
  assert.doesNotMatch(JSON.stringify(channels), /test-secret/)
  delete process.env.BLUESKY_APP_PASSWORD
  assert.equal(getChannels().find((item) => item.id === 'bluesky').connected, false)
  assert.throws(() => validate('bluesky', post), /配置/)
  process.env.MASTODON_URL = 'http://social.example/'
  assert.throws(() => validate('mastodon', post), /配置/)
  process.env.YOUTUBE_PRIVACY_STATUS = 'unspecified'
  assert.throws(() => validate('youtube', { text, media: [mp4] }), /配置/)
})

test('invalid payloads stop before any request', async () => {
  assert.throws(() => validate('missing', post), /未知/)
  assert.throws(() => validate('x', { ...post, text: ' ' }), /添加/)
  assert.throws(() => validate('x', { text, media: [jpeg, mp4] }), /单独/)
  assert.throws(() => validate('mastodon', { text, media: Array(5).fill(jpeg) }), /4/)
  assert.throws(() => validate('telegram', { text: 'a'.repeat(1025), media: [jpeg] }), /1024/)
  assert.throws(() => validate('youtube', post), /视频/)
  assert.throws(() => validate('youtube', { text: 'a'.repeat(101), media: [mp4] }), /标题/)
  assert.throws(() => validate('youtube', { text: '标题\n' + '字'.repeat(5000), media: [mp4] }), /5000/)
  assert.throws(() => validate('x', { ...post, text: '字'.repeat(141) }), /280/)
  validate('x', { ...post, text: '字'.repeat(128) + ' https://example.org/' + 'a'.repeat(300) })
  validate('x', { ...post, text: '👨‍👩‍👧‍👦'.repeat(140) })
  assert.throws(() => validate('bluesky', { ...post, text: '字'.repeat(301) }), /300/)
  await assert.rejects(publish('bluesky', { text, media: [{ ...jpeg, size: 1_000_001 }] }), /1 MB/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('Bluesky uploads an image and computes UTF-8 positions for a hashtag and a link', async (t) => {
  const sent = responses(
    { accessJwt: 'temporary', did: 'did:plc:author', handle: 'author.test' },
    { blob: { ref: 'image' } },
    { uri: 'at://did:plc:author/app.bsky.feed.post/xyz' },
  )
  const result = await publish('bluesky', { text, media: attach(t, jpeg) })
  assert.match(result.url, /\/post\/xyz$/)
  assert.equal(sent[1].headers.Authorization, 'Bearer temporary')
  assert.equal(sent[1].body.type, 'image/jpeg')
  const { record, repo } = JSON.parse(sent[2].body)
  assert.equal(repo, 'did:plc:author')
  assert.equal(record.embed.images[0].image.ref, 'image')
  assert.deepEqual(
    record.facets.map(({ index }) => Buffer.from(text).subarray(index.byteStart, index.byteEnd).toString()),
    ['#光学', 'https://example.org/fig'],
  )
  assert.ok(sent.every((call) => call.signal && call.redirect === 'error'))
})

test('Bluesky video is attached to the post record', async (t) => {
  const sent = responses(
    { accessJwt: 'temporary', did: 'did:plc:author' },
    { blob: { ref: 'video' } },
    { uri: 'at://did:plc:author/app.bsky.feed.post/xyz' },
  )
  await publish('bluesky', { text, media: attach(t, mp4) })
  assert.equal(JSON.parse(sent[2].body).record.embed.video.ref, 'video')
})

test('X posts an image using the media id returned by v2', async (t) => {
  const sent = responses({ data: { id: '22' } }, { data: { id: '33' } })
  const result = await publish('x', { text, media: attach(t, jpeg) })
  assert.equal(result.url, 'https://x.com/i/status/33')
  assert.equal(sent[0].body.get('media_category'), 'tweet_image')
  assert.deepEqual(JSON.parse(sent[1].body).media.media_ids, ['22'])
})

test('X video chunks upload in order before the post', async (t) => {
  const sent = responses(
    { data: { id: '1' } },
    new Response(null, { status: 204 }),
    new Response(null, { status: 204 }),
    { data: { id: '1', processing_info: { state: 'succeeded' } } },
    { data: { id: '2' } },
  )
  const media = attach(t, { ...mp4, size: 3_000_005 })
  await publish('x', { text, media })
  assert.equal(JSON.parse(sent[0].body).total_bytes, media[0].size)
  assert.equal(JSON.parse(sent[1].body).segment_index, 0)
  assert.equal(JSON.parse(sent[2].body).segment_index, 1)
  assert.equal(Buffer.from(JSON.parse(sent[2].body).media, 'base64').length, 5)
  assert.match(sent[3].url, /\/1\/finalize$/)
  assert.deepEqual(JSON.parse(sent[4].body).media.media_ids, ['1'])
})

test('Mastodon media and status target the configured instance', async (t) => {
  const sent = responses(
    { id: 'asset', url: 'https://social.example/asset' },
    { id: 'status', url: 'https://social.example/@author/status' },
  )
  const result = await publish('mastodon', { text, media: attach(t, mp4) })
  assert.equal(sent[0].url, 'https://social.example/api/v2/media')
  assert.deepEqual(JSON.parse(sent[1].body), { status: text, media_ids: ['asset'] })
  assert.equal(result.url, 'https://social.example/@author/status')
})

test('Telegram album has one caption and references each multipart field', async (t) => {
  const sent = responses({ ok: true, result: [{ message_id: 44, chat: { username: 'sample' } }] })
  const result = await publish('telegram', { text, media: attach(t, jpeg, mp4) })
  assert.match(sent[0].url, /sendMediaGroup$/)
  const body = sent[0].body
  assert.equal(body.get('asset0').name, jpeg.name)
  assert.equal(body.get('asset1').name, mp4.name)
  assert.deepEqual(JSON.parse(body.get('media')), [
    { type: 'photo', media: 'attach://asset0', caption: text },
    { type: 'video', media: 'attach://asset1' },
  ])
  assert.equal(result.url, 'https://t.me/sample/44')
})

test('YouTube refreshes access and uploads to a private session by default', async (t) => {
  const location = 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=example'
  const sent = responses({ access_token: 'sample-access' }, new Response(null, { headers: { location } }), {
    id: 'xyz',
  })
  const result = await publish('youtube', { text: '实验\n第一期', media: attach(t, mp4) })
  assert.equal(sent[0].body.get('grant_type'), 'refresh_token')
  assert.deepEqual(JSON.parse(sent[1].body), {
    snippet: { title: '实验', description: '第一期' },
    status: { privacyStatus: 'private' },
  })
  assert.equal(sent[2].url, location)
  assert.equal(sent[2].method, 'PUT')
  assert.equal(sent[2].body.size, mp4.size)
  assert.equal(result.url, 'https://youtu.be/xyz')
})

test('YouTube does not upload to unrelated hosts', async (t) => {
  const sent = responses(
    { access_token: 'sample-access' },
    new Response(null, { headers: { location: 'https://other.example/upload/youtube/v3/videos' } }),
  )
  await assert.rejects(publish('youtube', { text, media: attach(t, mp4) }), /上传地址/)
  assert.equal(sent.length, 2)
})

test('upstream error bodies, credentials, paths and request URLs stay out of the queue', async () => {
  responses(
    new Error('https://api.telegram.org/bot' + settings.TELEGRAM_BOT_TOKEN),
    Response.json({ error: settings.X_USER_TOKEN }, { status: 401 }),
    Response.json({ data: {} }),
  )
  for (const [channel, expected] of [
    ['telegram', /请求未完成/],
    ['x', /401/],
    ['x', /回执/],
  ]) {
    await assert.rejects(publish(channel, post), (error) => {
      assert.match(error.message, expected)
      assert.doesNotMatch(error.message, /http:|https:|test-secret/)
      return true
    })
  }
})
