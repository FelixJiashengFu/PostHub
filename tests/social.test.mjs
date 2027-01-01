import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { getChannels, publish, validate } from '../server/social.mjs'

const sample = { text: '晨光与山谷', media: [] }
const token = 'dummy-not-a-real-token'

function setup(t, ...replies) {
  const config = {
    FACEBOOK_PAGE_ID: '101',
    FACEBOOK_PAGE_TOKEN: token,
    THREADS_USER_ID: '102',
    THREADS_ACCESS_TOKEN: token,
    LINKEDIN_PERSON_ID: 'urn:li:person:abc_123',
    LINKEDIN_ACCESS_TOKEN: token,
    PINTEREST_BOARD_ID: '103',
    PINTEREST_ACCESS_TOKEN: token,
    INSTAGRAM_USER_ID: '104',
    INSTAGRAM_ACCESS_TOKEN: token,
  }
  for (const [key, value] of Object.entries(config)) {
    const previous = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (previous === undefined) delete process.env[key]
      else process.env[key] = previous
    })
  }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, ...init, headers: new Headers(init.headers) })
    const reply = replies.shift()
    if (reply instanceof Error) throw reply
    return reply instanceof Response ? reply : Response.json(reply)
  })
  return requests
}

async function attachment(t, mime) {
  const dir = await mkdtemp(join(tmpdir(), 'posthub-social-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'file')
  await writeFile(path, 'media')
  return { ...sample, media: [{ path, mime, size: 5 }] }
}

test('social: metadata and validation do not send requests or expose credentials', async (t) => {
  const requests = setup(t)
  const channels = getChannels()
  assert.equal(channels.length, 5)
  assert.ok(channels.every((channel) => channel.connected))
  assert.equal(JSON.stringify(channels).includes(token), false)
  for (const channel of ['facebook', 'threads', 'linkedin']) {
    assert.throws(() => validate(channel, { text: ' ', media: [] }), /纯文字/)
    assert.throws(() => validate(channel, { ...sample, media: [{}] }), /附件/)
  }
  assert.throws(() => validate('threads', { text: '🚀'.repeat(126), media: [] }), /500/)
  assert.throws(() => validate('linkedin', { text: 'x'.repeat(3001), media: [] }), /3000/)
  assert.throws(() => validate('instagram', sample), /MP4/)
  assert.throws(
    () => validate('instagram', { ...sample, media: [{ mime: 'video/mp4', size: 300000001 }] }),
    /300 MB/,
  )
  assert.throws(
    () => validate('pinterest', { ...sample, media: [{ mime: 'image/webp', size: 300 }] }),
    /JPEG/,
  )
  process.env.INSTAGRAM_USER_ID = 'invalid/target'
  delete process.env.THREADS_ACCESS_TOKEN
  assert.equal(getChannels().filter((channel) => !channel.connected).length, 2)
  await assert.rejects(publish('threads', sample), /配置/)
  assert.equal(requests.length, 0)
})

test('social: Facebook Page and Threads submit text without tokens in the URL', async (t) => {
  const calls = setup(t, { id: '101_55' }, { id: '67' })
  assert.equal((await publish('facebook', sample)).url, 'https://www.facebook.com/101_55')
  assert.equal((await publish('threads', sample)).remoteId, '67')
  assert.match(calls[0].url, /^https:\/\/graph\.facebook\.com\/v[\d.]+\/101\/feed$/)
  assert.equal(calls[0].body.get('message'), sample.text)
  assert.equal(calls[1].url, 'https://graph.threads.com/v1.0/102/threads')
  assert.deepEqual(Object.fromEntries(calls[1].body), {
    media_type: 'TEXT',
    text: sample.text,
    auto_publish_text: 'true',
  })
  for (const call of calls) {
    assert.equal(call.method, 'POST')
    assert.equal(call.headers.get('authorization'), 'Bearer ' + token)
    assert.equal(call.redirect, 'error')
    assert.ok(call.signal instanceof AbortSignal)
  }
})

test('social: LinkedIn escapes Little Text and returns the ID from response headers', async (t) => {
  const remoteId = 'urn:li:share:12345'
  const calls = setup(t, new Response(null, { status: 201, headers: { 'X-RestLi-Id': remoteId } }))
  const text = 'a #tag [x](url) @friend <1> *a* _b_ ~ {|}\\'
  assert.equal((await publish('linkedin', { ...sample, text })).remoteId, remoteId)
  const body = JSON.parse(calls[0].body)
  assert.equal(calls[0].url, 'https://api.linkedin.com/rest/posts')
  assert.match(calls[0].headers.get('linkedin-version'), /^\d{6}$/)
  assert.equal(body.author, 'urn:li:person:abc_123')
  assert.equal(body.visibility, 'PUBLIC')
  assert.equal(
    body.commentary,
    'a \\#tag \\[x\\]\\(url\\) \\@friend \\<1\\> \\*a\\* \\_b\\_ \\~ \\{\\|\\}\\\\',
  )
})

test('social: Pinterest uploads only the chosen image to the chosen board', async (t) => {
  const calls = setup(t, { id: '905' })
  const image = await attachment(t, 'image/jpeg')
  const result = await publish('pinterest', image)
  assert.equal(result.url, 'https://www.pinterest.com/pin/905/')
  assert.equal(calls[0].url, 'https://api.pinterest.com/v5/pins')
  assert.deepEqual(JSON.parse(calls[0].body), {
    board_id: '103',
    description: sample.text,
    media_source: {
      content_type: 'image/jpeg',
      source_type: 'image_base64',
      data: Buffer.from('media').toString('base64'),
    },
  })
})

test('social: Instagram sends binary data to Meta and publishes only after processing', async (t) => {
  const calls = setup(t, { id: '10' }, { success: true }, { status_code: 'FINISHED' }, { id: '11' })
  const video = await attachment(t, 'video/mp4')
  assert.deepEqual(await publish('instagram', video), { remoteId: '11' })
  assert.equal(calls[0].body.get('media_type'), 'REELS')
  assert.equal(calls[0].body.get('upload_type'), 'resumable')
  assert.match(calls[1].url, /^https:\/\/rupload\.facebook\.com\/ig-api-upload\/v[\d.]+\/10$/)
  assert.equal(calls[1].headers.get('authorization'), 'OAuth ' + token)
  assert.equal(calls[1].headers.get('file_size'), '5')
  assert.equal(calls[1].headers.get('offset'), '0')
  assert.equal(await calls[1].body.text(), 'media')
  assert.match(calls[2].url, /\/10\?fields=status_code$/)
  assert.match(calls[3].url, /\/104\/media_publish$/)
  assert.equal(calls[3].body.get('creation_id'), '10')
})

test('social: Instagram stops on processing failure and does not publish', async (t) => {
  const calls = setup(t, { id: '10' }, { success: true }, { status_code: 'ERROR' })
  await assert.rejects(publish('instagram', await attachment(t, 'video/quicktime')), /容器状态异常/)
  assert.equal(calls.length, 3)
})

test('social: reject missing receipts and keep platform or transport error details private', async (t) => {
  setup(t, new Error(token), new Response(token, { status: 401 }), { error: token })
  await assert.rejects(publish('threads', sample), /Threads · 未收到完整响应/)
  await assert.rejects(publish('facebook', sample), /HTTP 401.*授权无效/)
  await assert.rejects(publish('threads', sample), /完整的回执/)
})
