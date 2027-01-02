// Aggregate delivery successes for the selected seven local calendar days.
// Each destination counts separately, and only deliveries inside the range count.
/**
 * @typedef {{ channelId: string, status: string, publishedAt?: string }} Delivery
 * @typedef {{ status: string, deliveries: Delivery[] }} StatPost
 * @typedef {{ date: Date, external: number, local: number }} DaySummary
 */
/**
 * @param {StatPost[]} posts
 * @param {Date[]} days
 * @returns {{ daily: DaySummary[], totals: Map<string, number>, external: number, local: number, ranking: [string, number][], successes: { post: StatPost, at: Date }[] }}
 */
export function summarizeWeek(posts, days) {
  const daily = days.map((date) => ({ date, external: 0, local: 0 }))
  const totals = new Map()
  const successes = []
  for (const post of posts) {
    if (post.status === 'draft') continue
    let latest = 0
    for (const delivery of post.deliveries) {
      if (delivery.status !== 'published' || !delivery.publishedAt) continue
      const at = new Date(delivery.publishedAt)
      const day = daily.find((item) => item.date.toDateString() === at.toDateString())
      if (!day) continue
      latest = Math.max(latest, at.getTime())
      day[delivery.channelId === 'local' ? 'local' : 'external']++
      totals.set(delivery.channelId, (totals.get(delivery.channelId) || 0) + 1)
    }
    if (latest) successes.push({ post, at: new Date(latest) })
  }
  successes.sort((a, b) => b.at.getTime() - a.at.getTime())
  return {
    daily,
    totals,
    external: daily.reduce((n, item) => n + item.external, 0),
    local: daily.reduce((n, item) => n + item.local, 0),
    ranking: [...totals.entries()].filter(([id]) => id !== 'local').sort(([, a], [, b]) => b - a),
    successes,
  }
}
