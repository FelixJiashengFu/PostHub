import assert from 'node:assert/strict'
import { test } from 'node:test'
import { summarizeWeek } from '../shared/stats.mjs'

const local = (month, day, hour = 9, minute = 0) => new Date(2027, month - 1, day, hour, minute).toISOString()
const days = Array.from({ length: 7 }, (_, i) => new Date(2027, 0, 4 + i))

test('weekly summary counts only successes inside the selected seven days', () => {
  const posts = [
    {
      status: 'draft',
      deliveries: [{ channelId: 'x', status: 'published', publishedAt: local(1, 5) }],
    },
    {
      status: 'published',
      deliveries: [
        { channelId: 'local', status: 'published', publishedAt: local(1, 5) },
        { channelId: 'x', status: 'published', publishedAt: local(1, 6, 12) },
      ],
    },
    {
      status: 'published',
      deliveries: [
        { channelId: 'local', status: 'published', publishedAt: local(1, 3, 23, 59) },
        { channelId: 'local', status: 'published', publishedAt: local(1, 2) },
        { channelId: 'bluesky', status: 'published', publishedAt: local(1, 10, 23, 59) },
        { channelId: 'x', status: 'failed' },
      ],
    },
    {
      status: 'partial',
      deliveries: [
        { channelId: 'x', status: 'published', publishedAt: local(1, 8, 8) },
        { channelId: 'x', status: 'failed' },
      ],
    },
  ]
  const summary = summarizeWeek(posts, days)
  assert.deepEqual(
    summary.daily.map((d) => [d.date.getDate(), d.external, d.local]),
    [
      [4, 0, 0],
      [5, 0, 1],
      [6, 1, 0],
      [7, 0, 0],
      [8, 1, 0],
      [9, 0, 0],
      [10, 1, 0],
    ],
  )
  assert.equal(summary.external, 3)
  assert.equal(summary.local, 1)
  assert.deepEqual(summary.ranking, [
    ['x', 2],
    ['bluesky', 1],
  ])
  assert.equal(summary.successes.length, 3)
  assert.equal(summary.successes[0].at.getTime(), new Date(local(1, 10, 23, 59)).getTime())
})

test('weekly summary treats day edges and empty results consistently', () => {
  assert.equal(summarizeWeek([], days).external, 0)
  assert.equal(summarizeWeek([], days).local, 0)
  assert.deepEqual(summarizeWeek([], days).ranking, [])
  const posts = [
    {
      status: 'published',
      deliveries: [
        { channelId: 'local', status: 'published', publishedAt: local(1, 4, 0, 0) },
        { channelId: 'local', status: 'published', publishedAt: local(1, 11, 0, 0) },
        { channelId: 'local', status: 'publishing', publishedAt: local(1, 5) },
      ],
    },
  ]
  assert.equal(summarizeWeek(posts, days).local, 1)
})
