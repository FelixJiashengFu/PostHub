// Browser pairing only reads profile labels displayed in the signed-in site's own UI.
// Each probe is fixed, read-only, and restricted to its platform.
import { accessSync, constants, existsSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { version } from './version.mjs'

const profiles = {
  x: {
    home: 'https://x.com/home',
    compose: 'https://x.com/compose/post',
    read: () => document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.pathname.slice(1),
    pattern: /^[a-zA-Z0-9_]{1,15}$/,
    receipt: /^https:\/\/x\.com\/(?:[\w]+|i)\/status\/\d+\/?$/,
  },
  bluesky: {
    home: 'https://bsky.app/',
    compose: 'https://bsky.app/',
    read: () =>
      Array.from(document.querySelectorAll('a[href^="/profile/"]'))
        .find((e) =>
          ['Profile', '个人资料', '个人主页', 'プロフィール'].includes(e.getAttribute('aria-label')),
        )
        ?.pathname.slice(9),
    pattern: /^(?=.{3,253}$)[\w-]+(?:\.[\w-]+)+$/,
    receipt: /^https:\/\/bsky\.app\/profile\/[\w.:-]+\/post\/[\w-]+\/?$/,
  },
  bilibili: {
    home: 'https://space.bilibili.com/',
    compose: 'https://member.bilibili.com/platform/upload/video/frame',
    read: () => location.pathname.match(/^\/(\d+)\/?$/)?.[1],
    pattern: /^\d{1,22}$/,
    receipt: /^https:\/\/(?:www\.)?bilibili\.com\/video\/(?:BV[\w]+|av\d+)\/?$/,
  },
  xiaohongshu: {
    home: 'https://creator.xiaohongshu.com/new/home',
    compose: 'https://creator.xiaohongshu.com/publish/publish',
    read: () => document.body.innerText.match(/小红书(?:账号|号)[:：]\s*([\w.-]+)/)?.[1],
    pattern: /^[\w.-]{1,50}$/,
    receipt: /^https:\/\/(?:www\.)?xiaohongshu\.com\/(?:explore|discovery\/item)\/[a-zA-Z0-9]+\/?$/,
  },
  douyin: {
    home: 'https://creator.douyin.com/creator-micro/home',
    compose: 'https://creator.douyin.com/creator-micro/content/upload',
    read: () => document.body.innerText.match(/抖音号[:：]\s*([\w.-]+)/)?.[1],
    pattern: /^[\w.-]{1,50}$/,
    receipt: /^https:\/\/(?:www\.)?douyin\.com\/(?:video|note)\/\d+\/?$/,
  },
  tiktok: {
    home: 'https://www.tiktok.com/tiktokstudio',
    compose: 'https://www.tiktok.com/tiktokstudio/upload',
    read: () =>
      location.pathname.startsWith('/tiktokstudio') &&
      Array.from(document.querySelectorAll('a[href^="/@"]'))
        .find((e) => e.innerText.trim().replace(/^@/, '') === e.pathname.slice(2))
        ?.pathname.slice(2),
    pattern: /^[\w.]{1,40}$/,
    receipt: /^https:\/\/www\.tiktok\.com\/@[\w.]+\/(?:video|photo)\/\d+\/?$/,
  },
  instagram: {
    home: 'https://www.instagram.com/',
    compose: 'https://www.instagram.com/',
    read: () => {
      const links = Array.from(document.querySelectorAll('a'))
      const nav = links.findIndex((e) => e.pathname === '/direct/inbox/')
      if (nav < 0) return
      const profile = links
        .slice(nav + 1, nav + 5)
        .find((e) => /^\/[\w.]+\/$/.test(e.pathname) && e.querySelector('img[alt]'))
      const handle = profile?.pathname.split('/')[1]
      if (
        handle &&
        profile.querySelector('img').alt.includes(handle) &&
        links.some((a) => a !== profile && a.pathname === profile.pathname)
      )
        return handle
    },
    pattern: /^[\w.]{1,30}$/,
    receipt: /^https:\/\/www\.instagram\.com\/(?:[\w.]+\/)?(?:p|reel)\/[\w-]+\/?$/,
  },
  wechat: {
    home: 'https://channels.weixin.qq.com/platform',
    compose: 'https://channels.weixin.qq.com/platform/post/create',
    read: () =>
      location.pathname.startsWith('/platform') &&
      document
        .querySelector('.account-info .name,.finder-nickname,.header-nickname,.account-name,.user-nickname')
        ?.innerText.trim(),
    pattern: /^[^\p{C}\s<>][^\p{C}<>]{0,62}$/u,
    receipt:
      /^https:\/\/channels\.weixin\.qq\.com\/(?:platform\/post\/list|web\/pages\/feed|web\/pages\/feedDetail)\/[\w-]+\/?$/,
  },
  youtube: {
    home: 'https://studio.youtube.com/',
    compose: 'https://studio.youtube.com/',
    read: () => location.pathname.match(/^\/channel\/(UC[\w-]+)/)?.[1],
    pattern: /^UC[\w-]{22}$/,
    receipt: /^https:\/\/(?:(?:www\.)?youtube\.com\/(?:shorts\/|watch\?v=)|youtu\.be\/)[\w-]{11}\/?$/,
  },
  linkedin: {
    home: 'https://www.linkedin.com/in/me/',
    compose: 'https://www.linkedin.com/feed/',
    read: () => {
      const handle = location.pathname.match(/^\/in\/([\w%-]+)\/?$/)?.[1]
      if (handle && handle !== 'me') return handle
    },
    pattern: /^[\w%-]{1,100}$/,
    receipt:
      /^https:\/\/www\.linkedin\.com\/(?:feed\/update\/urn:li:(?:activity|share|ugcPost):\d+|posts\/[\w%-]+)\/?$/,
  },
  threads: {
    home: 'https://www.threads.com/',
    compose: 'https://www.threads.com/',
    read: () =>
      document
        .querySelector(
          'a[href^="/@"]:has(svg[aria-label="Profile"]),a[href^="/@"]:has(svg[aria-label="个人主页"])',
        )
        ?.pathname.slice(2),
    pattern: /^[\w.]{1,30}$/,
    receipt: /^https:\/\/www\.threads\.com\/@[\w.]+\/post\/[\w-]+\/?$/,
  },
  pinterest: {
    home: 'https://www.pinterest.com/',
    compose: 'https://www.pinterest.com/pin-creation-tool/',
    read: () =>
      document
        .querySelector(
          '[data-test-id="header-profile"] a,a[data-test-id="header-profile"],a[aria-label="Your profile"]',
        )
        ?.pathname.split('/')[1],
    pattern: /^[\w.-]{1,50}$/,
    receipt: /^https:\/\/www\.pinterest\.com\/pin\/\d+\/?$/,
  },
}

export const webOnly = [
  ['xiaohongshu', '小红书'],
  ['douyin', '抖音'],
  ['bilibili', '哔哩哔哩'],
  ['wechat', '微信视频号'],
  ['tiktok', 'TikTok'],
].map(([id, name]) => ({
  id,
  name,
  description: '网页辅助发布，最终操作在平台创作中心完成。',
  accepts: ['text', 'image', 'video'],
  maxChars: 30000,
  maxFiles: 10,
  handle: '',
  setup: '浏览器关联',
  connected: false,
  webOnly: true,
}))

function problem(message, status = 400) {
  return Object.assign(new Error(message), { status })
}
function profile(id) {
  if (!Object.hasOwn(profiles, id)) throw problem('此渠道不支持浏览器核对。')
  return profiles[id]
}
export function webReceipt(id, url, handle) {
  const p = profile(id)
  const parsed = typeof url === 'string' && url.length <= 2048 && URL.parse(url)
  if (!parsed || parsed.username || parsed.password || parsed.protocol !== 'https:')
    throw problem('请填写该平台的作品链接。')
  const canonical =
    parsed.origin +
    parsed.pathname.replace(/\/$/, '') +
    (parsed.pathname === '/watch' ? '?v=' + parsed.searchParams.get('v') : '')
  if (!p.receipt.test(canonical)) throw problem('请填写该平台的作品链接。')
  const author =
    id === 'x'
      ? parsed.pathname.split('/')[1]
      : ['tiktok', 'threads'].includes(id)
        ? parsed.pathname.split('/')[1].slice(1)
        : id === 'bluesky'
          ? parsed.pathname.split('/')[2]
          : null
  if (author && !(id === 'x' && author === 'i') && author.toLowerCase() !== handle.toLowerCase())
    throw problem('作品账号与所关联的账号不一致。', 409)
  return canonical
}

async function withChrome(path, work) {
  if (!path || !isAbsolute(path)) throw problem('请先配置 Chrome 连接器。', 409)
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js')
  const client = new Client({ name: 'posthub-browser', version })
  try {
    accessSync(path, constants.R_OK)
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: [path, 'mcp'], stderr: 'ignore' }),
    )
    const call = async (name, args) => {
      const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 25000 })
      if (result.isError) throw new Error('Browser not available')
      return result.content.find((c) => c.type === 'text')?.text || ''
    }
    return await work(call)
  } catch (e) {
    if (e.status === 409 || e.status === 400) throw e
    throw problem('无法连接 Chrome。请检查浏览器和扩展。', 409)
  } finally {
    await client.close().catch(() => {})
  }
}
export async function probeAccount(id, call, attempts = 8) {
  const site = profile(id)
  const { origin, hostname } = new URL(site.home)
  await call('status', { text: 'PostHub 正在核对 ' + id + ' 的网页账号，不会发帖。' })
  await call('learnings', { domain: hostname })
  const response = await call('tabs', { action: 'new', url: site.home, label: 'PostHub · ' + id })
  const tabId = Number(response.match(/\[(\d+)\]/)?.[1])
  if (!tabId) throw problem('无法连接 Chrome。请检查浏览器和扩展。', 409)
  try {
    const expr =
      '(()=>{if(location.origin!==' +
      JSON.stringify(origin) +
      ')return null;return (' +
      site.read.toString() +
      ')()||null})()'
    for (let i = 0; i < attempts; i++) {
      if (i) await wait(600)
      const reply = await call('eval', { tabId, expr })
      const raw = reply.match(/<page-content[^>]*>\s*("(?:[^"\\]|\\.)*")(?=\s|<)/)?.[1] ?? reply.trim()
      let handle
      try {
        handle = JSON.parse(raw)
      } catch {
        continue
      }
      if (typeof handle === 'string' && site.pattern.test(handle)) return handle
    }
    throw problem('尚未识别到登录账号，请在官方页面完成登录后重试。', 409)
  } finally {
    await call('tabs', { action: 'close', tabId }).catch(() => {})
  }
}
export function makeWebAccounts(root, { path = process.env.POSTHUB_CHROME_MCP, probe } = {}) {
  const file = join(root, 'browser-accounts.json')
  const stored = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  let data = Object.fromEntries(
    Object.entries(stored).filter(
      ([id, v]) =>
        Object.hasOwn(profiles, id) && typeof v?.handle === 'string' && profile(id).pattern.test(v.handle),
    ),
  )
  const pending = new Map()
  function update(id, account) {
    const next = { ...data }
    if (account) next[id] = account
    else delete next[id]
    const temp = file + '.' + randomUUID()
    try {
      writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' })
      renameSync(temp, file)
    } finally {
      rmSync(temp, { force: true })
    }
    data = next
  }
  async function verify(id, link = false) {
    const site = profile(id)
    const previous = data[id]
    if (!link && !previous) throw problem('请先关联网页账号。', 409)
    if (pending.has(id)) throw problem('正在核对账号，请稍候。', 409)
    pending.set(id, true)
    try {
      const handle = await (probe ? probe(id) : withChrome(path, (call) => probeAccount(id, call)))
      if (!site.pattern.test(handle)) throw problem('没有匹配的账号。', 409)
      if ((previous && previous.handle !== handle) || previous !== data[id])
        throw problem('当前浏览器账号已更改。请切回原账号，或先解除关联。', 409)
      const result = { handle, checkedAt: new Date().toISOString() }
      update(id, result)
      return result
    } finally {
      pending.delete(id)
    }
  }
  function decorate(channels) {
    return channels.map((c) => {
      if (!Object.hasOwn(profiles, c.id)) return c
      const site = profiles[c.id]
      return {
        ...c,
        webHome: site.home,
        webComposer: site.compose,
        webSupported: Boolean(path || probe),
        webAccount: data[c.id] ?? null,
      }
    })
  }
  return {
    decorate,
    verify,
    account: (id) => data[id],
    unlink(id) {
      profile(id)
      if (pending.has(id)) throw problem('正在核对账号，请稍候。', 409)
      update(id, null)
    },
  }
}
