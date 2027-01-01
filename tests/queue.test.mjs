import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createQueue } from '../server/queue.mjs'
import { openStore } from '../server/store.mjs'

const due = { text: '发布', mediaIds: [], channelIds: ['a'], scheduledAt: '2001-06-01T07:00:00Z' }

function database(t) {
  const store = openStore(':memory:')
  t.after(store.close)
  return store
}

test('only due posts publish, in time order, including missed schedules', async (t) => {
  const now = Date.UTC(2026, 2, 31)
  t.mock.timers.enable({ apis: ['Date'], now })
  const store = database(t)
  const draft = store.savePost({ ...due, scheduledAt: null })
  const future = store.savePost({ ...due, scheduledAt: new Date(now + 999).toISOString() })
  const current = store.savePost({ ...due, scheduledAt: new Date(now).toISOString() })
  const past = store.savePost(due)
  const sent = []
  const queue = createQueue(store, async (_, post) => {
    sent.push(post.id)
  })
  await queue.tick()
  assert.deepEqual(sent, [past.id, current.id])
  assert.equal(store.getPost(future.id).status, 'scheduled')
  assert.equal(store.getPost(draft.id).status, 'draft')
  t.mock.timers.tick(999)
  await queue.tick()
  await queue.tick()
  assert.deepEqual(sent, [past.id, current.id, future.id])
  assert.equal(store.getPost(future.id).status, 'published')
  assert.throws(() => store.savePost(due, current.id), { status: 409 })
  assert.throws(() => queue.retry(current.id), { status: 409 })
})

test('overlapping ticks do not send twice, and active posts cannot be edited or deleted', async (t) => {
  const store = database(t)
  const { id } = store.savePost({ ...due, channelIds: ['a', 'b'] })
  const started = Promise.withResolvers()
  const release = Promise.withResolvers()
  const sent = []
  const queue = createQueue(store, async (channel) => {
    sent.push(channel)
    started.resolve()
    await release.promise
  })
  const initial = queue.tick()
  await started.promise
  const overlapping = queue.tick()
  assert.equal(store.getPost(id).status, 'publishing')
  assert.equal(store.claimDelivery(), null)
  assert.throws(() => store.savePost(due, id), { status: 409 })
  assert.throws(() => store.deletePost(id), { status: 409 })
  assert.throws(() => queue.retry(id), { status: 409 })
  release.resolve()
  await Promise.all([initial, overlapping])
  assert.deepEqual(sent, ['a', 'b'])
  assert.equal(store.getPost(id).status, 'published')
})

test('partial failure is isolated and manual retry preserves previously published destinations', async (t) => {
  const store = database(t)
  const { id } = store.savePost({ ...due, channelIds: ['a', 'b', 'c'] })
  const sent = []
  let fail = true
  const queue = createQueue(store, async (channel) => {
    sent.push(channel)
    if (channel === 'b' && fail) throw new Error('发送受限')
    return { remoteId: channel, url: 'https://example.org/posts/' + channel }
  })

  await queue.tick()
  await queue.tick()
  const partial = store.getPost(id)
  assert.equal(partial.status, 'partial')
  assert.deepEqual(partial.deliveries[1], { channelId: 'b', status: 'failed', error: '发送受限' })
  assert.ok(partial.deliveries[0].publishedAt)
  assert.equal(partial.deliveries[0].url, 'https://example.org/posts/a')
  assert.deepEqual(sent, ['a', 'b', 'c'])
  fail = false
  assert.equal(queue.retry(id).status, 'publishing')
  assert.throws(() => queue.retry(id), { status: 409 })
  await queue.tick()
  const done = store.getPost(id)
  assert.equal(done.status, 'published')
  assert.deepEqual(sent, ['a', 'b', 'c', 'b'])
  assert.equal(done.deliveries[1].remoteId, 'b')
  assert.equal(done.deliveries[1].error, undefined)
  assert.deepEqual(done.deliveries[0], partial.deliveries[0])
})

test('a failed post does not block later posts or cause automatic retries', async (t) => {
  const store = database(t)
  const first = store.savePost(due)
  const second = store.savePost(due)
  const sent = []
  const queue = createQueue(store, async (_, post) => {
    sent.push(post.id)
    if (sent.length === 1) throw new Error()
  })
  await queue.tick()
  await queue.tick()
  assert.deepEqual(sent, [first.id, second.id])
  assert.equal(store.getPost(first.id).status, 'failed')
  assert.ok(store.getPost(first.id).deliveries[0].error)
  assert.equal(store.getPost(second.id).status, 'published')
  queue.retry(first.id)
  await queue.tick()
  assert.equal(store.getPost(first.id).status, 'published')
})

test('restart preserves data, quarantines uncertain sends, and resumes unattempted channels only', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'posthub-queue-'))
  const file = join(directory, 'state.sqlite')
  let store = openStore(file)
  t.after(() => {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  })
  const asset = store.addMedia({ mime: 'image/png', name: '海报.png', size: 522 })
  const { id } = store.savePost({ ...due, channelIds: ['a', 'b', 'c'], mediaIds: [asset.id] })
  assert.equal(store.claimDelivery().channelId, 'a')
  store.finishDelivery(id, 'a', { remoteId: '123' })
  assert.equal(store.claimDelivery().channelId, 'b')
  store.close()
  store = openStore(file)
  const sent = []
  const queue = createQueue(store, async (channel) => {
    sent.push(channel)
  })
  assert.deepEqual(store.getMedia(asset.id), asset)
  assert.equal(queue.recover(), 1)
  assert.equal(queue.recover(), 0)
  await queue.tick()
  await queue.tick()
  assert.deepEqual(sent, ['c'])
  const result = store.getPost(id)
  assert.deepEqual(result.mediaIds, [asset.id])
  assert.equal(result.status, 'partial')
  assert.equal(result.deliveries[0].remoteId, '123')
  assert.match(result.deliveries[1].error, /结果未知/)
  assert.equal(result.deliveries[2].status, 'published')
})
