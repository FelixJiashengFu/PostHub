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
    CREATE INDEX IF NOT EXISTS active_channel ON deliveries(channelId) WHERE status='publishing';
    CREATE INDEX IF NOT EXISTS pending_channel ON deliveries(channelId, postId) WHERE status='pending';
    CREATE INDEX IF NOT EXISTS posts_newest ON posts(createdAt);
    CREATE INDEX IF NOT EXISTS media_newest ON media(createdAt);
    CREATE TABLE IF NOT EXISTS browser_checks (
      postId TEXT NOT NULL,
      channelId TEXT NOT NULL,
      version TEXT NOT NULL,
      handle TEXT NOT NULL,
      checkedAt TEXT NOT NULL,
      PRIMARY KEY(postId,channelId),
      FOREIGN KEY(postId,channelId) REFERENCES deliveries(postId,channelId) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS draft_batches (
      batchId TEXT PRIMARY KEY,
      postIds TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS request_ids (
      requestId TEXT PRIMARY KEY,
      postId TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE
    ) STRICT;
  `)

  function transaction(fn) {
    if (db.isTransaction) return fn()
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

  const versionQuery = db.prepare(
    'SELECT total_changes() AS edits, (SELECT data_version FROM pragma_data_version) AS fileVersion',
  )
  function revision() {
    const { edits, fileVersion } = versionQuery.get()
    return edits + '-' + fileVersion
  }
  const blocked = db.prepare(`SELECT 1 FROM deliveries d JOIN posts p ON p.id=d.postId
    WHERE d.channelId=? AND d.status IN ('publishing','pending') AND p.status IN ('scheduled','publishing') LIMIT 1`)
  const channelBusy = (id) => Boolean(blocked.get(id))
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

  const allPosts = db.prepare('SELECT * FROM posts ORDER BY createdAt DESC, rowid DESC')
  const allDeliveries = db.prepare('SELECT * FROM deliveries ORDER BY position')
  const allLinks = db.prepare('SELECT postId,mediaId FROM post_media ORDER BY position')
  function listPosts() {
    const posts = new Map()
    for (const p of allPosts.iterate())
      posts.set(p.id, { ...p, mediaIds: [], channelIds: [], deliveries: [] })
    for (const { postId, channelId, status, url, remoteId, error, publishedAt } of allDeliveries.iterate()) {
      const post = posts.get(postId)
      const delivery = { channelId, status }
      if (url !== null) delivery.url = url
      if (remoteId !== null) delivery.remoteId = remoteId
      if (error !== null) delivery.error = error
      if (publishedAt !== null) delivery.publishedAt = publishedAt
      post.channelIds.push(channelId)
      post.deliveries.push(delivery)
    }
    for (const row of allLinks.iterate()) posts.get(row.postId).mediaIds.push(row.mediaId)
    return [...posts.values()]
  }
  function page(kind, { limit, offset, query, channelId, status, type }) {
    if (!['posts', 'media'].includes(kind)) throw problem(400, '列表无效')
    const isPost = kind === 'posts'
    const clauses = []
    const params = []
    if (query) {
      clauses.push(isPost ? 'instr(lower(text),lower(?))>0' : 'instr(lower(name),lower(?))>0')
      params.push(query)
    }
    if (isPost && status) {
      clauses.push('status=?')
      params.push(status)
    }
    if (isPost && channelId) {
      clauses.push('EXISTS (SELECT 1 FROM deliveries d WHERE d.postId=posts.id AND d.channelId=?)')
      params.push(channelId)
    }
    if (!isPost && type) {
      clauses.push('mime LIKE ?')
      params.push(type + '/%')
    }
    const from = ' FROM ' + kind + (clauses.length ? ' WHERE ' + clauses.join(' AND ') : '')
    const total = db.prepare('SELECT count(*) AS n' + from).get(...params).n
    const fields = isPost
      ? `id,status,substr(text,1,160) AS preview,scheduledAt,updatedAt,
      (SELECT json_group_array(channelId ORDER BY position) FROM deliveries d WHERE d.postId=posts.id) AS channelIds,
      (SELECT json_group_array(mediaId ORDER BY position) FROM post_media m WHERE m.postId=posts.id) AS mediaIds`
      : '*'
    const rows = db
      .prepare('SELECT ' + fields + from + ' ORDER BY createdAt DESC, rowid DESC LIMIT ? OFFSET ?')
      .all(...params, limit, offset)
    if (isPost)
      for (const row of rows) {
        row.channelIds = JSON.parse(row.channelIds)
        row.mediaIds = JSON.parse(row.mediaIds)
      }
    const end = offset + rows.length
    return { [kind]: rows, total, nextOffset: end < total ? end : null }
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
      if (id === null && input.requestId) {
        const existing = db.prepare('SELECT postId FROM request_ids WHERE requestId=?').get(input.requestId)
        if (existing) {
          const previous = getPost(existing.postId)
          const same =
            previous.text === text &&
            JSON.stringify(previous.channelIds) === JSON.stringify(channelIds) &&
            JSON.stringify(previous.mediaIds) === JSON.stringify(mediaIds) &&
            scheduledAt === previous.scheduledAt
          if (!same) throw problem(409, '此提交编号已使用，请核对已有帖子。')
          return previous
        }
      }
      const exists = db.prepare('SELECT 1 FROM media WHERE id = ?')
      if (mediaIds.some((mediaId) => !exists.get(mediaId))) throw problem(400, '引用的素材不存在')
      if (id === null) {
        const timestamp = now()
        db.prepare(
          'INSERT INTO posts (id,text,status,scheduledAt,createdAt,updatedAt) VALUES (?,?,?,?,?,?)',
        ).run(postId, text, status, scheduledAt, timestamp, timestamp)
      } else {
        const current = getPost(id)
        if (current.deliveries.some((d) => d.status === 'published'))
          throw problem(409, '已有发布记录，无法编辑。')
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
      if (id === null && input.requestId)
        db.prepare('INSERT INTO request_ids(requestId,postId) VALUES (?,?)').run(input.requestId, postId)
      return getPost(postId)
    })
  }

  function createBatch(batchId, drafts) {
    return transaction(() => {
      const existing = db.prepare('SELECT postIds FROM draft_batches WHERE batchId=?').get(batchId)
      if (existing) {
        const ids = JSON.parse(existing.postIds)
        const matches =
          ids.length === drafts.length &&
          ids.every((id, i) => {
            const p = getPost(id)
            return (
              p.text === drafts[i].text &&
              p.channelIds.length === 1 &&
              p.mediaIds.length === 1 &&
              p.channelIds[0] === drafts[i].channelIds[0] &&
              p.mediaIds[0] === drafts[i].mediaIds[0] &&
              p.status === 'draft'
            )
          })
        if (!matches) throw problem(409, '此提交编号已使用，请核对已有帖子。')
        return ids.map(getPost)
      }
      const posts = drafts.map((p) => savePost({ ...p, scheduledAt: null }))
      db.prepare('INSERT INTO draft_batches(batchId,postIds) VALUES (?,?)').run(
        batchId,
        JSON.stringify(posts.map((p) => p.id)),
      )
      return posts
    })
  }

  function prepareWeb(post, channelId, handle) {
    db.prepare(
      'INSERT OR REPLACE INTO browser_checks(postId,channelId,version,handle,checkedAt) VALUES (?,?,?,?,?)',
    ).run(post.id, channelId, post.updatedAt, handle, now())
  }

  function recordWeb(id, version, channelId, url, handle) {
    return transaction(() => {
      const post = getPost(id)
      if (post.status !== 'draft' || post.updatedAt !== version)
        throw problem(409, '草稿已发生变化，请刷新。')
      const delivery = post.deliveries.find((d) => d.channelId === channelId)
      if (!delivery || delivery.status !== 'pending') throw problem(409, '该渠道不在待发清单中。')
      const check = db
        .prepare('SELECT * FROM browser_checks WHERE postId=? AND channelId=?')
        .get(id, channelId)
      if (
        !check ||
        check.version !== version ||
        check.handle !== handle ||
        Date.now() - Date.parse(check.checkedAt) > 86400000
      )
        throw problem(409, '请先核对网页账号。')
      if (db.prepare("SELECT 1 FROM deliveries WHERE url=? AND status='published'").get(url))
        throw problem(409, '已登记此作品链接，请勿重复提交。')
      const time = now()
      db.prepare(
        `UPDATE deliveries SET status='published',url=?,publishedAt=? WHERE postId=? AND channelId=?`,
      ).run(url, time, id, channelId)
      const done = post.deliveries.every((d) => d.channelId === channelId || d.status === 'published')
      db.prepare('UPDATE posts SET status=?,scheduledAt=?,updatedAt=? WHERE id=?').run(
        done ? 'published' : 'draft',
        done ? time : null,
        nextVersion(version),
        id,
      )
      return getPost(id)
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
      AND NOT EXISTS (SELECT 1 FROM deliveries active WHERE active.channelId = d.channelId AND active.status = 'publishing')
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
    page,
    channelBusy,
    recordWeb,
    prepareWeb,
    createBatch,
    revision,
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
