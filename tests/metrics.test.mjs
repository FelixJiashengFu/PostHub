import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { fetchMetrics } from '../server/metrics.mjs'
import { DeliveryError } from '../server/providers/http.mjs'

const uri = 'at://did:plc:abcdefghijklmnopqrstuvwx/app.bsky.feed.post/3l6x7ol7hvk2x'
const videoId = 'test_123-45'
const status = { remoteId: '123', url: 'https://social.example/@author/123' }

beforeEach((t) => {
  const previous = process.env
  process.env = {
    MASTODON_URL: 'https://social.example/',
    MASTODON_ACCESS_TOKEN: 'unused',
    YOUTUBE_CLIENT_ID: 'test-client',
    YOUTUBE_CLIENT_SECRET: 'test-secret',
    YOUTUBE_REFRESH_TOKEN: 'test-refresh',
  }
  t.after(() => {
    process.env = previous
  })
  t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Unexpected request')
  })
})

function responses(...replies) {
  const requests = []
  fetch.mock.mockImplementation(async (url, init) => {
    requests.push({ url, ...init })
    const reply = replies.shift()
    if (reply instanceof Error) throw reply
    return reply instanceof Response ? reply : Response.json(reply)
  })
  return requests
}

test('Bluesky queries one public post on demand, retaining zero but not missing counts', async () => {
  const calls = responses({ posts: [{ uri, replyCount: 0, likeCount: 8, quoteCount: 3 }] })
  const { checkedAt, ...values } = await fetchMetrics('bluesky', { remoteId: uri })
  assert.deepEqual(values, { comments: 0, likes: 8 })
  assert.equal(new Date(checkedAt).toISOString(), checkedAt)
  assert.equal(calls.length, 1)
  const url = new URL(calls[0].url)
  assert.equal(url.origin, 'https://public.api.bsky.app')
  assert.equal(url.searchParams.get('uris'), uri)
  assert.equal(calls[0].headers, undefined)
  assert.equal(calls[0].redirect, 'error')
  assert.ok(calls[0].signal)
})

test('YouTube requests only statistics using a refreshed user access token', async () => {
  const calls = responses(
    { access_token: 'temporary' },
    {
      items: [{ id: videoId, statistics: { viewCount: '173', likeCount: '2', commentCount: '0' } }],
    },
  )
  const { checkedAt, ...values } = await fetchMetrics('youtube', { remoteId: videoId })
  assert.deepEqual(values, { views: 173, likes: 2, comments: 0 })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].url, 'https://oauth2.googleapis.com/token')
  assert.equal(calls[0].body.get('grant_type'), 'refresh_token')
  assert.equal(calls[1].url, 'https://youtube.googleapis.com/youtube/v3/videos?part=statistics&id=' + videoId)
  assert.equal(calls[1].headers.Authorization, 'Bearer temporary')
  assert.ok(calls.every((call) => call.signal && call.redirect === 'error'))
})

test('Mastodon only reads a matching public status on its original instance', async () => {
  const calls = responses({ id: '123', replies_count: 3, favourites_count: 1, reblogs_count: 2 })
  const { checkedAt, ...values } = await fetchMetrics('mastodon', status)
  assert.deepEqual(values, { comments: 3, likes: 1, shares: 2 })
  assert.equal(calls[0].url, 'https://social.example/api/v1/statuses/123')
  assert.equal(calls[0].headers, undefined)
})

test('unsupported providers, invalid identifiers and changed instances make no requests', async () => {
  const invalid = [
    ['x', { remoteId: '123' }],
    ['bluesky', { remoteId: uri + '?other=1' }],
    ['bluesky', { remoteId: uri.replace('feed.post', 'feed.like') }],
    ['mastodon', { ...status, url: 'https://other.example/@author/123' }],
    ['mastodon', { ...status, remoteId: '../123' }],
    ['youtube', { remoteId: videoId + '&part=other' }],
    ['youtube', {}],
  ]
  for (const [id, delivery] of invalid) {
    await assert.rejects(fetchMetrics(id, delivery), DeliveryError)
  }
  delete process.env.YOUTUBE_REFRESH_TOKEN
  await assert.rejects(fetchMetrics('youtube', { remoteId: videoId }), /配置/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('missing, unrelated or malformed statistics never appear as measured zeros', async () => {
  responses(
    { posts: [] },
    { posts: [{ uri: uri + 'other', likeCount: 9 }] },
    { posts: [{ uri, likeCount: null, replyCount: -1, repostCount: '99999999999999999999' }] },
  )
  for (let i = 0; i < 3; i++) {
    await assert.rejects(fetchMetrics('bluesky', { remoteId: uri }), /暂未返回/)
  }
})

test('network details and upstream messages are not returned to the caller', async () => {
  responses(
    new Error('test-secret'),
    { access_token: 'temporary' },
    Response.json({ error: 'test-secret' }, { status: 403 }),
  )
  for (const message of [/网络/, /youtube.readonly/]) {
    await assert.rejects(fetchMetrics('youtube', { remoteId: videoId }), (error) => {
      assert.ok(error instanceof DeliveryError)
      assert.match(error.message, message)
      assert.doesNotMatch(error.message, /test-secret|temporary/)
      return true
    })
  }
})
