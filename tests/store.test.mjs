import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openStore } from '../server/store.mjs'

const draft = { text: '初稿', channelIds: [], mediaIds: [], scheduledAt: null }
const scheduled = { ...draft, channelIds: ['a', 'b'], scheduledAt: '2099-12-05T08:00:00Z' }
const asset = { name: '城市 夜景.jpg', size: 321, mime: 'image/jpeg' }

function database(t) {
  const store = openStore(':memory:')
  t.after(store.close)
  return store
}

test('drafts support scheduling, channel reordering, cancellation and deletion', (t) => {
  const store = database(t)
  const first = store.savePost(draft)
  const second = store.savePost(scheduled)
  assert.deepEqual(store.listPosts(), [second, first])
  assert.equal(first.status, 'draft')
  assert.equal(second.scheduledAt, '2099-12-05T08:00:00.000Z')
  assert.throws(() => store.deletePost(second.id), { status: 409 })
  const edit = store.savePost({ ...scheduled, channelIds: ['b', 'a'], text: '已确认' }, first.id)
  assert.equal(edit.status, 'scheduled')
  assert.equal(edit.createdAt, first.createdAt)
  assert.equal(edit.text, '已确认')
  assert.deepEqual(edit.deliveries, [
    { channelId: 'b', status: 'pending' },
    { channelId: 'a', status: 'pending' },
  ])
  const cancelled = store.savePost({ ...edit, scheduledAt: null }, edit.id)
  assert.equal(cancelled.status, 'draft')
  assert.deepEqual(store.deletePost(edit.id), cancelled)
  assert.throws(() => store.getPost(edit.id), { status: 404 })
  assert.throws(() => store.savePost(draft, edit.id), { status: 404 })
  assert.deepEqual(store.listPosts(), [second])
})

test('each edit advances the version even when multiple writes share a millisecond', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 4, 6) })
  const store = database(t)
  const previous = store.savePost(draft)
  const revised = store.savePost({ ...previous, text: '修订' }, previous.id)
  assert.ok(revised.updatedAt > previous.updatedAt)
  const current = store.savePost({ ...revised, text: '定稿' }, previous.id)
  assert.ok(current.updatedAt > revised.updatedAt)
  assert.throws(() => store.savePost({ ...revised, text: '过期内容' }, current.id), { status: 409 })
  assert.deepEqual(store.getPost(current.id), current)
})

test('asset order and references survive failed edits and protect shared files', (t) => {
  const store = database(t)
  const a = store.addMedia(asset)
  const b = store.addMedia({ ...asset, id: 'custom-id' })
  assert.deepEqual(store.listMedia(), [b, a])
  assert.throws(() => store.addMedia(b), { status: 409 })
  const first = store.savePost({ ...scheduled, mediaIds: [b.id, a.id] })
  const second = store.savePost({ ...draft, mediaIds: [a.id] })
  assert.deepEqual(first.mediaIds, [b.id, a.id])
  assert.throws(() => store.deleteMedia(b.id), { status: 409 })
  assert.throws(() => store.savePost({ ...draft, mediaIds: ['missing'] }, first.id), { status: 400 })
  assert.deepEqual(store.getPost(first.id), first)
  store.savePost(draft, first.id)
  assert.deepEqual(store.deleteMedia(b.id), b)
  assert.throws(() => store.getMedia(b.id), { status: 404 })
  assert.throws(() => store.deleteMedia(a.id), { status: 409 })
  store.deletePost(second.id)
  store.deleteMedia(a.id)
  assert.deepEqual(store.listMedia(), [])
})

test('invalid input leaves no rows, including invalid dates and duplicate destinations', (t) => {
  const store = database(t)
  const media = store.addMedia(asset)
  for (const patch of [
    { channelIds: ['x', 'x'] },
    { channelIds: [] },
    { channelIds: [' '] },
    { channelIds: null },
    { mediaIds: [media.id, media.id] },
    { text: '  ' },
    { scheduledAt: '2025-02-30T12:00:00Z' },
    { scheduledAt: '2025-02-01T12:00:00' },
    { scheduledAt: '' },
    { scheduledAt: 27 },
  ]) {
    assert.throws(() => store.savePost({ ...scheduled, ...patch }), { status: 400 })
  }
  assert.deepEqual(store.listPosts(), [])
  const imageOnly = store.savePost({ ...scheduled, text: '', mediaIds: [media.id] })
  assert.equal(imageOnly.status, 'scheduled')
})
