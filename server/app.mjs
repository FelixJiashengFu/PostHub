import { makeVideoPlan } from './video-plan.mjs'
import express from 'express'
import multer from 'multer'
import { fileTypeFromFile } from 'file-type'
import { ZipFile } from 'yazl'
import { mkdirSync, existsSync, renameSync, rmSync, readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore } from './store.mjs'
import { createQueue } from './queue.mjs'
import { fetchMetrics } from './metrics.mjs'
import { DeliveryError } from './providers/http.mjs'
import { makeBlueskyOAuth, mountBluesky } from './bluesky-oauth.mjs'
import { makeWebAccounts, webReceipt } from './web-accounts.mjs'
import { makeDestinations } from './destinations.mjs'
import { version } from './version.mjs'

const webRoot = fileURLToPath(new URL('../dist', import.meta.url))
const extensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
}
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status })
}
const maxSize = 1024 ** 3

export function createApp({ directory, destinations, port = 4783, browser, blueskyOAuth }) {
  const root = resolve(directory)
  const uploads = join(root, 'media')
  const staging = join(root, 'incoming')
  for (const dir of [root, uploads, staging]) mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const file of readdirSync(staging))
    if (/^[a-f0-9]{32}$/.test(file)) rmSync(join(staging, file), { force: true })
  const store = openStore(join(root, 'posthub.sqlite'))
  const web = makeWebAccounts(root, browser)
  const oauth = blueskyOAuth ?? makeBlueskyOAuth(root, port)
  const targets = destinations ?? makeDestinations(root, oauth)
  const channels = () => web.decorate(targets.list())
  const epoch = randomUUID()
  let generation = 0
  const invalidate = () => {
    generation++
  }

  const resolveMedia = (id) => ({ ...store.getMedia(id), path: join(uploads, id) })
  const asPayload = (post) => ({ text: post.text, media: post.mediaIds.map(resolveMedia) })
  const queue = createQueue(store, async (id, post) => {
    const data = asPayload(post)
    targets.validate(id, data)
    return targets.publish(id, data)
  })
  const tick = () => queue.tick().catch(() => console.error('PostHub 队列处理出错，请检查本地存储。'))
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    const host = req.get('host')
    const addressPort = port || req.socket.localPort
    if (!['localhost', '127.0.0.1'].some((h) => host === h + ':' + addressPort)) return res.sendStatus(403)
    const origin = req.get('origin')
    if (
      (origin && origin !== 'http://' + host) ||
      (req.get('sec-fetch-site') === 'cross-site' && req.path.startsWith('/api/'))
    )
      return res.sendStatus(403)
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    if (req.path.startsWith('/api/')) {
      res.set('Cache-Control', 'private, no-store')
      if (!['GET', 'HEAD'].includes(req.method) && req.get('x-posthub-client') !== '1')
        return res.status(403).json({ error: '请使用 PostHub 客户端。' })
    }
    next()
  })
  app.use(express.json({ limit: '160kb', strict: true }))
  app.get('/api/health', (_req, res) => res.json({ app: 'PostHub', ready: true, version }))
  let snapshot
  app.get('/api/state', (req, res) => {
    const version =
      '"' +
      epoch +
      '-' +
      generation +
      '-' +
      store.revision() +
      '-' +
      (oauth.handle() ? 'oauth' : 'local') +
      '"'
    res.set('ETag', version)
    if (req.get('if-none-match') === version) return res.status(304).end()
    if (snapshot?.version === version) return res.type('json').send(snapshot.body)
    const body = JSON.stringify({ channels: channels(), posts: store.listPosts(), media: store.listMedia() })
    snapshot = body.length < 12 * 1024 * 1024 ? { version, body } : null
    res.type('json').send(body)
  })
  const videoPlan = makeVideoPlan(root, channels, store)
  app.get('/api/video-plan', (_req, res) => res.json({ targets: videoPlan.list() }))
  app.post('/api/video-drafts', (req, res) => res.json(videoPlan.create(req.body ?? {})))
  app.get('/api/channels', (_req, res) => res.json({ channels: channels() }))
  app.get('/api/posts/:id', (req, res) => res.json(store.getPost(req.params.id)))
  for (const kind of ['posts', 'media'])
    app.get('/api/' + kind, (req, res) => {
      const { limit = '10', offset = '0', query, channelId, type, status } = req.query
      if (
        [limit, offset, query, channelId, type, status].some(
          (x) => x !== undefined && (typeof x !== 'string' || x.length > 300),
        ) ||
        !/^\d{1,2}$/.test(limit) ||
        Number(limit) < 1 ||
        Number(limit) > 50 ||
        !/^\d{1,9}$/.test(offset)
      )
        fail('分页参数无效。')
      res.json(
        store.page(kind, { limit: Number(limit), offset: Number(offset), query, channelId, type, status }),
      )
    })
  const canBind = () => {
    const c = targets.list().find((item) => item.id === 'bluesky')
    return c && !c.connected && !c.fromEnv && !c.saved && !store.channelBusy('bluesky')
  }
  mountBluesky(app, oauth, canBind, invalidate)
  app.delete('/api/connect/bluesky', async (req, res) => {
    if (!req.get('origin')) fail('请在本地界面中设置。', 403)
    if (store.channelBusy('bluesky')) fail('请先取消该渠道的排期或等待发送结束。', 409)
    if (!oauth.handle()) fail('未找到授权。', 404)
    try {
      await oauth.disconnect()
    } catch {
      fail('已移除本地授权，请在平台检查授权状态。', 409)
    } finally {
      invalidate()
    }
    res.json({ ok: true })
  })
  app.post('/api/web-accounts/:id/check', async (req, res) => {
    const link = req.body?.link === true
    if (link && !req.get('origin')) fail('请在本地界面中设置。', 403)
    const account = await web.verify(req.params.id, link)
    invalidate()
    res.json({ account })
  })
  app.delete('/api/web-accounts/:id', (req, res) => {
    if (!req.get('origin')) fail('请在本地界面中设置。', 403)
    web.unlink(req.params.id)
    invalidate()
    res.json({ ok: true })
  })
  app.post('/api/posts/:id/web/:channelId/prepare', async (req, res) => {
    const { id, channelId } = req.params
    function check() {
      const post = store.getPost(id)
      if (
        post.status !== 'draft' ||
        post.updatedAt !== req.body?.updatedAt ||
        !post.deliveries.some((d) => d.channelId === channelId && d.status === 'pending')
      )
        fail('草稿或渠道已更改，请重新核对。', 409)
      if (post.channelIds.some((target) => !web.account(target))) fail('请选择已关联的网页账号。')
      if (!req.body?.expectedHandle || req.body.expectedHandle !== web.account(channelId)?.handle)
        fail('作品账号与所关联的账号不一致。', 409)
      return post
    }
    check()
    const account = await web.verify(channelId)
    invalidate()
    const post = check()
    const channel = channels().find((c) => c.id === channelId)
    store.prepareWeb(post, channelId, account.handle)
    res.json({
      postId: id,
      updatedAt: post.updatedAt,
      channelId,
      account,
      composer: channel.webComposer,
      text: post.text,
      media: post.mediaIds.map((mediaId) => store.getMedia(mediaId)),
      sent: false,
    })
  })
  app.post('/api/posts/:id/web/:channelId/receipt', (req, res) => {
    const { id, channelId } = req.params
    const account = web.account(channelId)
    if (!account || account.handle !== req.body?.expectedHandle || req.body?.confirmed !== true)
      fail('请确认作品账号和发布结果。', 409)
    const draft = store.getPost(id)
    if (draft.channelIds.some((target) => !web.account(target))) fail('请选择已关联的网页账号。')
    const url = webReceipt(channelId, req.body.url, account.handle)
    res.json(store.recordWeb(id, req.body.updatedAt, channelId, url, account.handle))
  })
  app.put('/api/channels/:id', (req, res) => {
    if (!req.get('origin')) fail('请在本地界面中设置。', 403)
    const id = req.params.id
    if (store.channelBusy(id)) fail('请先取消该渠道的排期或等待发送结束。', 409)
    invalidate()
    targets.configure(id, req.body?.values)
    res.json({ ok: true })
  })
  function save(req, res) {
    const { text = '', channelIds = [], mediaIds = [], scheduledAt = null } = req.body ?? {}
    if (typeof text !== 'string' || text.length > 30000) fail('正文最长 30,000 个字符。')
    for (const values of [channelIds, mediaIds]) {
      if (
        !Array.isArray(values) ||
        values.length > 20 ||
        values.some((i) => typeof i !== 'string' || i.length > 80) ||
        new Set(values).size !== values.length
      )
        fail('渠道或素材列表无效。')
    }
    if (!text.trim() && !mediaIds.length) fail('请填写正文或添加素材。')
    if (mediaIds.length > 10) fail('每篇最多添加 10 份素材。')
    const choices = targets.list()
    if (channelIds.length > 1 && channelIds.includes('local')) fail('本地试发不能和外部发布混用。')
    if (!channelIds.every((id) => choices.some((c) => c.id === id))) fail('未知的发布渠道。')
    const requestId = req.get('idempotency-key')
    if (requestId && !/^[a-zA-Z0-9_-]{12,96}$/.test(requestId)) fail('提交编号无效。')
    const input = { text, channelIds, mediaIds, scheduledAt, requestId }
    const payload = asPayload(input)
    if (scheduledAt !== null) {
      if (
        typeof scheduledAt !== 'string' ||
        !/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/i.test(scheduledAt) ||
        !Number.isFinite(Date.parse(scheduledAt))
      )
        fail('请设置带时区的发布时间。')
      const day = scheduledAt.slice(0, 10)
      if (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day)
        fail('日期无效。')
      input.scheduledAt = new Date(scheduledAt).toISOString()
      if (!channelIds.length) fail('请选择发布渠道。')
      for (const id of channelIds) {
        try {
          targets.validate(id, payload)
        } catch (e) {
          fail(e.message)
        }
      }
    }
    const updated = req.get('x-posthub-draft-updated-at')
    if (req.params.id && updated !== undefined) {
      let old
      try {
        old = store.getPost(req.params.id)
      } catch (err) {
        if (err.status !== 404) throw err
      }
      if (!old || old.status !== 'draft' || updated !== old.updatedAt) fail('草稿已发生变化，请刷新。', 409)
    }
    const expected = req.get('if-unmodified-since-post')
    if (req.params.id && expected && expected !== store.getPost(req.params.id).updatedAt)
      fail('帖子已在其他窗口更改，请重新打开。', 409)
    input.updatedAt = updated ?? expected
    const saved = store.savePost(input, req.params.id ?? null)
    res.status(req.params.id ? 200 : 201).json(saved)
    if (scheduledAt) setImmediate(tick)
  }
  app.post('/api/posts', save)
  app.put('/api/posts/:id', save)
  app.delete('/api/posts/:id', (req, res) => res.json(store.deletePost(req.params.id)))
  app.post('/api/posts/:id/metrics/:channelId', async (req, res) => {
    const { id, channelId } = req.params
    const delivery = store.getPost(id).deliveries.find((item) => item.channelId === channelId)
    if (delivery?.status !== 'published' || !delivery.remoteId) fail('该渠道没有可查询的已发布记录。', 409)
    if (!['youtube', 'bluesky', 'mastodon'].includes(channelId)) fail('该渠道暂未接入互动数据。')
    try {
      res.json(await fetchMetrics(channelId, delivery))
    } catch (error) {
      fail(error instanceof DeliveryError ? error.message : '未能获取平台数据，请稍后再试。', 422)
    }
  })
  app.post('/api/posts/:id/retry', (req, res) => {
    const post = store.getPost(req.params.id)
    for (const delivery of post.deliveries.filter((d) => d.status === 'failed')) {
      try {
        targets.validate(delivery.channelId, asPayload(post))
      } catch (e) {
        fail(e.message)
      }
    }
    res.json(queue.retry(post.id))
    setImmediate(tick)
  })
  const uploader = multer({
    dest: staging,
    limits: { fileSize: maxSize, files: 1, fields: 1 },
    defParamCharset: 'utf8',
  })
  app.post('/api/media', uploader.single('file'), async (req, res) => {
    if (!req.file) fail('请上传图片或视频。')
    const { path, originalname, size } = req.file
    const id = randomUUID()
    const finalPath = join(uploads, id)
    try {
      const type = await fileTypeFromFile(path).catch(() => null)
      if (!type || !Object.hasOwn(extensions, type.mime)) fail('支持 JPG、PNG、WebP、MP4、MOV 和 WebM 文件。')
      const base = req.body?.name || originalname
      if (typeof base !== 'string') fail('文件名无效。')
      const name =
        base
          .replace(/[\\/\u0000-\u001f:*?"<>|]/g, '_')
          .replace(/\.[^.]{1,8}$/u, '')
          .trim()
          .slice(0, 90) || 'media'
      renameSync(path, finalPath)
      const media = store.addMedia({ id, name: name + '.' + extensions[type.mime], mime: type.mime, size })
      res.status(201).json(media)
    } catch (e) {
      rmSync(finalPath, { force: true })
      throw e
    } finally {
      rmSync(path, { force: true })
    }
  })
  app.get('/api/media/:id', (req, res) => {
    const media = resolveMedia(req.params.id)
    res.type(media.mime)
    if ('download' in req.query) res.attachment(media.name)
    res.sendFile(media.path, { dotfiles: 'allow' })
  })
  app.delete('/api/media/:id', (req, res) => {
    const { path } = resolveMedia(req.params.id)
    const removed = store.deleteMedia(req.params.id)
    rmSync(path, { force: true })
    res.json(removed)
  })
  app.get('/api/posts/:id/export', (req, res) => {
    const post = store.getPost(req.params.id)
    const files = post.mediaIds.map(resolveMedia)
    if (!files.every((f) => existsSync(f.path))) fail('部分素材文件已丢失。', 409)
    const zip = new ZipFile()
    zip.addBuffer(Buffer.from(post.text), 'caption.txt')
    files.forEach((m, i) =>
      zip.addFile(m.path, String(i + 1).padStart(2, '0') + '-' + m.name, { compress: false }),
    )
    res.attachment('PostHub-' + post.id.slice(0, 8) + '.zip')
    zip.on('error', () => res.destroy())
    zip.outputStream.pipe(res)
    zip.end()
  })
  app.use('/api', (_req, res) => res.status(404).json({ error: '找不到此 API。' }))
  app.use('/assets', express.static(join(webRoot, 'assets'), { maxAge: '1y', immutable: true }))
  app.use(
    express.static(webRoot, {
      setHeaders(res, file) {
        if (file.endsWith('/index.html')) res.set('Cache-Control', 'no-cache')
      },
    }),
  )
  app.get('/', (_req, res) => res.status(503).send('请先运行 npm run build。'))
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err)
    if (err instanceof multer.MulterError)
      return res
        .status(400)
        .json({ error: err.code === 'LIMIT_FILE_SIZE' ? '单个文件不能超过 1 GB。' : '请选择一个文件上传。' })
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')
      return res.status(400).json({ error: '请求格式或大小无效。' })
    const known = [400, 403, 404, 409, 422].includes(err.status) && !err.code
    if (!known) console.error('PostHub 请求失败', err.code ?? err.name)
    res
      .status(known ? err.status : 500)
      .json({ error: known ? err.message : '操作未完成，请检查文件权限和磁盘空间。' })
  })
  return { app, store, queue, tick }
}
