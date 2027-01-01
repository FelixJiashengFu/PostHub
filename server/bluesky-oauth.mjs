import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { MemoryStore, OAuthClient, scope } from '@atcute/oauth-node-client'
import { LocalActorResolver, XrpcHandleResolver, PlcDidDocumentResolver } from '@atcute/identity-resolver'
import { DeliveryError, required } from './providers/http.mjs'
import { sendBluesky } from './providers/bluesky.mjs'

const callback = '/oauth/bluesky/callback'
const scopes = [
  scope.repo({ collection: ['app.bsky.feed.post'], action: ['create'] }),
  scope.blob({ accept: ['image/*', 'video/*'] }),
]
const failed = () => new DeliveryError('Bluesky 授权失败，请核对账号或重新授权。')

function allowedFetch(input, init = {}) {
  const url = new URL(input instanceof Request ? input.url : input)
  const trusted =
    ['bsky.social', 'public.api.bsky.app', 'plc.directory'].includes(url.hostname) ||
    url.hostname.endsWith('.host.bsky.network')
  if (!trusted || url.protocol !== 'https:' || url.port || url.username || url.password) throw failed()
  const signal = init.signal ?? (input instanceof Request ? input.signal : undefined)
  return fetch(input, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.any([
      AbortSignal.timeout(url.pathname.endsWith('uploadBlob') ? 300000 : 20000),
      ...(signal ? [signal] : []),
    ]),
  })
}
export function makeBlueskyOAuth(root, port, createClient = (options) => new OAuthClient(options)) {
  const file = join(root, 'bluesky-oauth.json')
  let record = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  const inflight = new Map()
  const store = {
    get(id) {
      return record?.id === id ? record.data : inflight.get(id)
    },
    set(id, data) {
      if (record?.id === id) write({ ...record, data })
      else inflight.set(id, data)
    },
    delete(id) {
      inflight.delete(id)
      if (record?.id === id) write(null)
    },
    clear() {
      inflight.clear()
      write(null)
    },
  }
  function write(next) {
    if (next) {
      const temp = file + '.' + randomUUID()
      try {
        writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' })
        renameSync(temp, file)
      } finally {
        rmSync(temp, { force: true })
      }
    } else rmSync(file, { force: true })
    record = next
  }
  const resolver = new LocalActorResolver({
    handleResolver: new XrpcHandleResolver({
      serviceUrl: 'https://public.api.bsky.app',
      fetch: allowedFetch,
    }),
    didDocumentResolver: new PlcDidDocumentResolver({ fetch: allowedFetch }),
  })
  const client = createClient({
    actorResolver: resolver,
    metadata: { redirect_uris: ['http://127.0.0.1' + callback], scope: scopes },
    stores: { sessions: store, states: new MemoryStore({ maxSize: 12, ttl: 600000 }) },
    createSessionId: () => randomUUID(),
    fetch: allowedFetch,
  })
  async function start(handle) {
    const name = String(handle ?? '')
      .replace(/^@/, '')
      .trim()
      .toLowerCase()
    if (!/^[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})+$/.test(name) || name.length > 253) throw failed()
    const actor = await resolver.resolve(name, { signal: AbortSignal.timeout(12000) })
    if (actor.handle !== name) throw failed()
    const result = await client.authorize({
      target: { type: 'account', identifier: name },
      redirectUri: 'http://127.0.0.1:' + port + callback,
      state: { handle: name, did: actor.did },
      signal: AbortSignal.timeout(20000),
    })
    if (result.url.origin !== 'https://bsky.social') throw failed()
    return result
  }
  async function finish(params, expectedState, canBind) {
    if (!expectedState || params.get('state') !== expectedState || !canBind()) throw failed()
    const { session, state } = await client.callback(params, { expectedState })
    try {
      if (!state?.handle || state.did !== session.did || !canBind()) throw failed()
      const data = inflight.get(session.sessionId)
      if (!data) throw failed()
      const granted = (await session.getTokenInfo({ refresh: false })).scope.split(' ')
      if (!scopes.every((s) => granted.includes(s)) || !canBind()) throw failed()
      write({ id: session.sessionId, handle: state.handle, did: state.did, data })
    } catch (e) {
      await session.signOut().catch(() => {})
      throw e
    } finally {
      inflight.delete(session.sessionId)
    }
  }
  async function publish(data) {
    if (!record) throw failed()
    const { id, handle, did } = record
    try {
      const session = await client.restore(id)
      if (did !== session.did) throw failed()
      return await sendBluesky({ repo: did, handle }, data, async (method, init, step) => {
        const result = await session.handle('/xrpc/' + method, { ...init, redirect: 'error' })
        required(result.ok, step + '失败（HTTP ' + result.status + '），请核对授权和平台记录。')
        return result.json()
      })
    } catch (err) {
      if (err instanceof DeliveryError) throw err
      throw failed()
    }
  }
  return {
    start,
    finish,
    publish,
    handle: () => record?.handle,
    async disconnect() {
      if (!record) return
      const id = record.id
      try {
        await client.revoke(id, { signal: AbortSignal.timeout(10000) })
      } finally {
        store.delete(id)
      }
    },
  }
}

export function mountBluesky(app, oauth, canBind, invalidate) {
  const cookieName = 'posthub_bsky'
  const cookie = { httpOnly: true, sameSite: 'lax', path: callback }
  app.post('/api/connect/bluesky', async (req, res) => {
    if (!req.get('origin') || !canBind()) return res.status(409).json({ error: '请先检查渠道和待发任务。' })
    try {
      const { url, stateId } = await oauth.start(req.body?.handle)
      res.cookie(cookieName, stateId, { ...cookie, maxAge: 600000 })
      res.json({ url: String(url) })
    } catch {
      res.status(400).json({ error: '无法开始 Bluesky 授权，请检查账号、网络和平台可用性。' })
    }
  })
  app.get(callback, async (req, res) => {
    res.set('Cache-Control', 'no-store')
    const state = req
      .get('cookie')
      ?.split(';')
      .map((item) => item.trim())
      .find((item) => item.startsWith(cookieName + '='))
    res.clearCookie(cookieName, cookie)
    try {
      await oauth.finish(
        new URL(req.originalUrl, 'http://127.0.0.1').searchParams,
        decodeURIComponent(state?.slice(cookieName.length + 1) || ''),
        canBind,
      )
      invalidate()
      res.redirect(303, '/#accounts?bluesky=ok')
    } catch {
      res.redirect(303, '/#accounts?bluesky=error')
    }
  })
}
