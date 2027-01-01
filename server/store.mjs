import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const now = () => new Date().toISOString()
const nextVersion = (previous) => new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString()

function problem(status, message) {
  return Object.assign(new Error(message), { status })
}

function validateIds(ids, label) {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id.trim())) {
    throw problem(400, `${label}列表无效`)
  }
  if (new Set(ids).size !== ids.length) throw problem(400, `${label}不能重复`)
}

function schedule(value) {
  if (value === null) return null
  const utc = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|\+00:00)$/
  if (typeof value === 'string' && utc.test(value) && Number.isFinite(Date.parse(value))) {
    const canonical = new Date(value).toISOString()
    if (canonical.slice(0, 10) === value.slice(0, 10)) return canonical
  }
  throw problem(400, '请指定有效的 UTC 发布时间')
}

export function openStore(dbPath) {
  const db = new DatabaseSync(dbPath)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      scheduledAt TEXT,
      status TEXT NOT NULL CHECK (status IN ('draft','scheduled','publishing','published','partial','failed')),
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS posts_due ON posts(status, scheduledAt);
    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      createdAt TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS post_media (
      postId TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      mediaId TEXT NOT NULL REFERENCES media(id),
      position INTEGER NOT NULL,
      PRIMARY KEY (postId, mediaId)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS media_usage ON post_media(mediaId);
    CREATE TABLE IF NOT EXISTS deliveries (
      postId TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      channelId TEXT NOT NULL,
      position INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','publishing','published','failed')),
      url TEXT,
      remoteId TEXT,
      error TEXT,
      publishedAt TEXT,
      PRIMARY KEY (postId, channelId)
    ) STRICT;
  `)

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function getMedia(id) {
    const row = db.prepare('SELECT * FROM media WHERE id = ?').get(id)
    if (!row) throw problem(404, '找不到这份素材')
    return { ...row }
  }

  function addMedia({ id = randomUUID(), name, mime, size }) {
    if (
      [id, name, mime].some((s) => typeof s !== 'string' || !s.trim()) ||
      !Number.isSafeInteger(size) ||
      size < 0
    ) {
      throw problem(400, '素材信息无效')
    }
    const result = db
      .prepare(
        'INSERT INTO media (id,name,mime,size,createdAt) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
      )
      .run(id, name, mime, size, now())
    if (!result.changes) throw problem(409, '素材编号已存在')
    return getMedia(id)
  }

  function listMedia() {
    return db
      .prepare('SELECT * FROM media ORDER BY createdAt DESC, rowid DESC')
      .all()
      .map((row) => ({ ...row }))
  }

  function deleteMedia(id) {
    return transaction(() => {
      const media = getMedia(id)
      if (db.prepare('SELECT 1 FROM post_media WHERE mediaId = ? LIMIT 1').get(id)) {
        throw problem(409, '这份素材仍有帖子在使用，请先移除关联')
      }
      db.prepare('DELETE FROM media WHERE id = ?').run(id)
      return media
    })
  }

  const lookupDeliveries = db.prepare(`
    SELECT channelId, status, url, remoteId, error, publishedAt
    FROM deliveries WHERE postId = ? ORDER BY position
  `)
  const lookupMedia = db.prepare('SELECT mediaId FROM post_media WHERE postId = ? ORDER BY position')

  function hydratePost(row) {
    const deliveries = lookupDeliveries
      .all(row.id)
      .map((d) => Object.fromEntries(Object.entries(d).filter(([, value]) => value !== null)))
    return {
      ...row,
      channelIds: deliveries.map((d) => d.channelId),
      mediaIds: lookupMedia.all(row.id).map((m) => m.mediaId),
      deliveries,
    }
  }

  function getPost(id) {
    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(id)
    if (!row) throw problem(404, '找不到这条帖子')
    return hydratePost(row)
  }

  function listPosts() {
    return db.prepare('SELECT * FROM posts ORDER BY createdAt DESC, rowid DESC').all().map(hydratePost)
  }

  function savePost(input, id = null) {
    if (typeof input?.text !== 'string') throw problem(400, '请提供帖子正文')
    const { text, channelIds, mediaIds } = input
    validateIds(channelIds, '发布渠道')
    validateIds(mediaIds, '素材')
    const scheduledAt = schedule(input.scheduledAt)
    if (scheduledAt && !channelIds.length) throw problem(400, '请至少选择一个发布渠道')
    if (scheduledAt && !text.trim() && !mediaIds.length) throw problem(400, '发布前请填写正文或添加素材')
    const status = scheduledAt ? 'scheduled' : 'draft'
    const postId = id ?? randomUUID()
    return transaction(() => {
      const exists = db.prepare('SELECT 1 FROM media WHERE id = ?')
      if (mediaIds.some((mediaId) => !exists.get(mediaId))) throw problem(400, '引用的素材不存在')
      if (id === null) {
        const timestamp = now()
        db.prepare(
          'INSERT INTO posts (id,text,status,scheduledAt,createdAt,updatedAt) VALUES (?,?,?,?,?,?)',
        ).run(postId, text, status, scheduledAt, timestamp, timestamp)
      } else {
        const current = getPost(id)
        if (!['draft', 'scheduled'].includes(current.status)) {
          throw problem(409, '只能编辑草稿或尚未开始发布的定时帖子')
        }
        if (input.updatedAt !== undefined && input.updatedAt !== current.updatedAt) {
          throw problem(409, '这条帖子已被其他操作更新，请刷新后重试')
        }
        db.prepare('UPDATE posts SET text = ?, status = ?, scheduledAt = ?, updatedAt = ? WHERE id = ?').run(
          text,
          status,
          scheduledAt,
          nextVersion(current.updatedAt),
          id,
        )
        db.prepare('DELETE FROM post_media WHERE postId = ?').run(id)
        db.prepare('DELETE FROM deliveries WHERE postId = ?').run(id)
      }
      const link = db.prepare('INSERT INTO post_media (postId,mediaId,position) VALUES (?,?,?)')
      mediaIds.forEach((mediaId, index) => link.run(postId, mediaId, index))
      const enqueue = db.prepare(
        "INSERT INTO deliveries (postId,channelId,position,status) VALUES (?,?,?,'pending')",
      )
      channelIds.forEach((channelId, index) => enqueue.run(postId, channelId, index))
      return getPost(postId)
    })
  }

  function deletePost(id) {
    return transaction(() => {
      const post = getPost(id)
      if (post.status === 'scheduled') throw problem(409, '请先取消定时发布并保存为草稿')
      if (post.status === 'publishing') throw problem(409, '发布中的帖子暂时无法删除')
      db.prepare('DELETE FROM posts WHERE id = ?').run(id)
      return post
    })
  }

  // Commit one destination before network I/O. Only pending rows are eligible after a restart.
  const nextDelivery = db.prepare(`
    SELECT p.id, p.updatedAt, d.channelId
    FROM posts p JOIN deliveries d ON d.postId = p.id
    WHERE p.status IN ('scheduled', 'publishing') AND p.scheduledAt <= ?
      AND d.status = 'pending'
      AND NOT EXISTS (SELECT 1 FROM deliveries active WHERE active.postId = p.id AND active.status = 'publishing')
    ORDER BY p.scheduledAt, p.rowid, d.position LIMIT 1
  `)

  function claimDelivery() {
    return transaction(() => {
      const next = nextDelivery.get(now())
      if (!next) return null
      db.prepare("UPDATE posts SET status = 'publishing', updatedAt = ? WHERE id = ?").run(
        nextVersion(next.updatedAt),
        next.id,
      )
      db.prepare("UPDATE deliveries SET status = 'publishing' WHERE postId = ? AND channelId = ?").run(
        next.id,
        next.channelId,
      )
      return { channelId: next.channelId, post: getPost(next.id) }
    })
  }

  function updateStatus(postId) {
    const states = lookupDeliveries.all(postId).map((d) => d.status)
    let status = 'publishing'
    if (!states.includes('pending') && !states.includes('publishing')) {
      if (!states.includes('published')) status = 'failed'
      else if (states.includes('failed')) status = 'partial'
      else status = 'published'
    }
    const previous = db.prepare('SELECT updatedAt FROM posts WHERE id = ?').get(postId)
    db.prepare('UPDATE posts SET status = ?, updatedAt = ? WHERE id = ?').run(
      status,
      nextVersion(previous.updatedAt),
      postId,
    )
  }

  function finishDelivery(postId, channelId, { url, remoteId, error }) {
    return transaction(() => {
      const result = db
        .prepare(
          `
        UPDATE deliveries SET status = ?, url = ?, remoteId = ?, error = ?, publishedAt = ?
        WHERE postId = ? AND channelId = ? AND status = 'publishing'
      `,
        )
        .run(
          error ? 'failed' : 'published',
          url ?? null,
          remoteId ?? null,
          error ?? null,
          error ? null : now(),
          postId,
          channelId,
        )
      if (!result.changes) throw problem(409, '当前渠道的发布状态已变更')
      updateStatus(postId)
    })
  }

  function retryFailed(postId) {
    return transaction(() => {
      if (!['failed', 'partial'].includes(getPost(postId).status))
        throw problem(409, '当前没有可以重试的失败渠道')
      db.prepare(
        "UPDATE deliveries SET status = 'pending', error = NULL WHERE postId = ? AND status = 'failed'",
      ).run(postId)
      updateStatus(postId)
      return getPost(postId)
    })
  }

  function recoverInterrupted() {
    return transaction(() => {
      const rows = db
        .prepare(
          `
        UPDATE deliveries SET status = 'failed', error = ?
        WHERE status = 'publishing' RETURNING postId
      `,
        )
        .all('上次发布中断，结果未知。请先核对平台记录，以免重复发布。')
      for (const row of rows) updateStatus(row.postId)
      return rows.length
    })
  }

  return {
    listPosts,
    getPost,
    savePost,
    deletePost,
    listMedia,
    getMedia,
    addMedia,
    deleteMedia,
    claimDelivery,
    finishDelivery,
    retryFailed,
    recoverInterrupted,
    close: () => db.close(),
  }
}
