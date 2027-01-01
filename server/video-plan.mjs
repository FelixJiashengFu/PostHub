import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const formats = ['landscape', 'portrait', 'portraitCanvas']
function reject(message) {
  throw Object.assign(new Error(message), { status: 400 })
}

// A plan belongs to this installation. Never infer destinations from signed-in accounts.
export function makeVideoPlan(root, channels, store) {
  const path = join(root, 'video-plan.json')
  function list() {
    if (!existsSync(path)) return []
    const plan = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(plan) || plan.length > 36) reject('视频分发清单无效。')
    const known = channels()
    const used = new Set()
    return plan.map(({ channelId, variant }) => {
      const key = channelId + '/' + variant
      const c = known.find((c) => c.id === channelId && c.id !== 'local')
      if (!c || !formats.includes(variant) || used.has(key)) reject('视频分发清单无效。')
      used.add(key)
      return {
        channelId,
        variant,
        route: c.connected && c.accepts.includes('video') ? 'api' : c.webAccount ? 'browser' : 'unlinked',
      }
    })
  }
  function create({ batchId, text = '', captions = {}, files, channelIds }) {
    const plan = list()
    if (!plan.length) reject('请先设置视频分发清单。')
    if (typeof batchId !== 'string' || !/^[a-zA-Z0-9_-]{12,60}$/.test(batchId)) reject('提交编号无效。')
    if (
      channelIds !== undefined &&
      (!Array.isArray(channelIds) ||
        !channelIds.length ||
        channelIds.some((id) => !plan.some((t) => t.channelId === id)))
    )
      reject('请检查所选渠道。')
    const selected = plan.filter((t) => !channelIds || channelIds.includes(t.channelId))
    if (
      !files ||
      !captions ||
      typeof text !== 'string' ||
      typeof files !== 'object' ||
      typeof captions !== 'object'
    )
      reject('请先选择视频。')
    const assigned = new Set()
    for (const variant of new Set(selected.map((t) => t.variant))) {
      const id = files[variant]
      if (typeof id !== 'string' || !store.getMedia(id).mime.startsWith('video/'))
        reject('未提供所需的视频素材。')
      if (assigned.has(id)) reject('不同画幅请分别选择对应的视频。')
      assigned.add(id)
    }
    const drafts = selected.map(({ channelId, variant }) => {
      const caption = captions[channelId] ?? text
      if (typeof caption !== 'string' || caption.length > 30000) reject('请检查文案长度。')
      return { text: caption, channelIds: [channelId], mediaIds: [files[variant]], scheduledAt: null }
    })
    return {
      drafts: store
        .createBatch(batchId, drafts)
        .map((post, i) => ({ ...selected[i], id: post.id, status: post.status, updatedAt: post.updatedAt })),
    }
  }
  return { list, create }
}
