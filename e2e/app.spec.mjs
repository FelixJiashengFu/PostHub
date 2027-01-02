import { test, expect } from '@playwright/test'
import { readFileSync, statSync } from 'node:fs'

const button = (p, name) => p.getByRole('button', { name, exact: true })
const visit = async (p, name) => {
  if (p.viewportSize().width <= 900) await button(p, '打开菜单').click()
  await p.getByRole('tab', { name, exact: true }).click()
}
const errors = []
test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (['warning', 'error'].includes(e.type())) errors.push(e.text())
  })
  await page.goto('/')
  await expect(page.getByText('本机服务在线')).toBeVisible()
})
test.afterEach(() => expect(errors).toEqual([]))
test('illustration, draft, schedule, cancel, local send, ZIP and media cleanup', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  const text = '海风与灯塔'
  await page.getByLabel('帖子内容').fill(text)
  await button(page, '使用此图').click()
  await expect(page.locator('.attached img')).toBeVisible()
  await button(page, '存草稿').click()
  await page.locator('.postRow').filter({ hasText: text }).click()
  await button(page, '编辑帖子').click()
  await button(page, '定时发布').click()
  await button(page, '确认时间').click()
  await button(page, '加入排期').click()
  await button(page, '确认定时发布').click()
  await visit(page, '发布日历')
  await page.locator('.ph-row').filter({ hasText: text }).first().click()
  await button(page, '取消排期').click()
  await button(page.getByRole('dialog', { name: '取消排期？' }), '取消排期').click()
  await expect(dialog.getByText('尚未排期')).toBeVisible()
  await button(page, '编辑帖子').click()
  await page.locator('.composeFoot').getByText('本地试发').click()
  await button(page, '确认本地试发').click()
  await expect(dialog.getByText('试发成功 · 仅本机')).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('导出 ZIP').click()])
  expect(statSync(await download.path()).size).toBeGreaterThan(5000)
  await button(page, '删除本地记录').click()
  await button(page.getByRole('dialog', { name: '删除本地记录？' }), '删除本地记录').click()
  await expect(dialog).toHaveCount(0)
  await visit(page, '素材库')
  await page.locator('.tile').first().click()
  await button(page, '删除素材').click()
  await button(page, '删除').click()
  await expect(page.getByText('上传第一份素材')).toBeVisible()
})
test('offline multi-platform draft, filter, and channel form', async ({ page }) => {
  await button(page, 'X').click()
  await button(page, 'Bluesky').click()
  await page.getByLabel('帖子内容').fill('多平台草稿')
  await button(page, '存草稿').click()
  await page.getByLabel('筛选渠道').selectOption('x')
  await expect(page.locator('.postRow')).toContainText('多平台草稿')
  await visit(page, '渠道管理')
  await page.locator('.account').filter({ hasText: 'Bluesky' }).getByRole('button').click()
  await page.getByLabel('BLUESKY_HANDLE').fill('preview.example')
  await page.getByLabel('BLUESKY_APP_PASSWORD').fill('mock-only')
  await button(page, '保存配置').click()
  await expect(page.getByText('@preview.example')).toBeVisible()
  await page.locator('.account').filter({ hasText: 'Bluesky' }).getByRole('button').click()
  await button(page, '移除配置').click()
  await button(page, '确认移除').click()
  await expect(page.getByText('@preview.example')).toHaveCount(0)
})
for (const width of [320, 390, 768, 1024, 1280, 1440])
  test('navigation at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 860 })
    for (const name of ['创作台', '发布日历', '全部帖子', '发布统计', '素材库', '渠道管理', '使用指南']) {
      await visit(page, name)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name === '创作台' ? '新建帖子' : name)
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width)
    }
  })

test('English in every workspace view, persisting locale and unsaved text across reloads', async ({
  page,
}) => {
  await page.getByLabel('帖子内容').fill('Studio test')
  await page.locator('.localeSwitch').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await expect(page.getByLabel('Post content')).toHaveValue('Studio test')
  await page.waitForTimeout(230)
  await page.reload()
  await expect(page.getByLabel('Post content')).toHaveValue('Studio test')
  await expect(page.locator('.localeSwitch')).toHaveText('中文')
  await button(page, 'Reset').click()
  await button(page, 'Continue').click()
  for (const name of ['Studio', 'Calendar', 'Media library', 'Analytics', 'Channels', 'Guide']) {
    await visit(page, name)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name === 'Studio' ? 'New post' : name)
    expect(await page.locator('main').innerText(), name).not.toMatch(/\p{Script=Han}/u)
  }
  await visit(page, 'Channels')
  await page
    .locator('.account')
    .filter({ has: page.getByText('Bluesky', { exact: true }) })
    .getByRole('button')
    .click()
  await expect(page.getByRole('dialog')).toContainText('Authorize with Bluesky')
  await button(page, 'Close').click()
  await page.locator('.localeSwitch').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('渠道管理')
})

test('sidebar glass preference, keyboard navigation and compact mode', async ({ page }) => {
  await page.locator('.person').click()
  await page.locator('select[name="material"]').selectOption('glass')
  await page.getByRole('dialog').getByText('保存', { exact: true }).click()
  await expect(page.locator('.app')).toHaveAttribute('data-appearance', 'glass')
  await page.reload()
  await expect(page.locator('.app')).toHaveAttribute('data-appearance', 'glass')
  await page.getByRole('tab', { name: '创作台' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('tab', { name: '发布日历' })).toHaveAttribute('aria-selected', 'true')
  await button(page, '切换侧栏').click()
  await expect(page.locator('.navGlass [data-glass-highlight]')).toBeVisible()
  await visit(page, '全部帖子')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('全部帖子')
})

test('browser-assisted draft needs a verified profile and a published URL', async ({ page }) => {
  await visit(page, '渠道管理')
  const item = page.locator('.account').filter({ has: page.getByText('哔哩哔哩', { exact: true }) })
  await item.getByRole('button').click()
  await button(page, '关联当前账号').click()
  await expect(item).toContainText('网页已关联')
  await visit(page, '创作台')
  await button(page, '哔哩哔哩').click()
  await page.getByLabel('帖子内容').fill('Browser UI test')
  await button(page, '准备网页发布').click()
  await button(page, '核对账号，准备网页发布').click()
  await expect(page.getByRole('link', { name: '打开发布页' })).toHaveAttribute(
    'href',
    /^https:\/\/member.bilibili.com\//,
  )
  await page.getByLabel('作品链接', { exact: true }).fill('https://www.bilibili.com/video/BV1ab1234test')
  await button(page, '确认已发布并登记').click()
  await expect(page.getByRole('link', { name: '查看原帖' })).toHaveAttribute(
    'href',
    'https://www.bilibili.com/video/BV1ab1234test',
  )
  await expect(page.getByRole('dialog')).toContainText('已发布')
})
for (const width of [320, 390, 768, 1024, 1280])
  test('English layout at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 860 })
    await page.locator('.localeSwitch').click()
    for (const name of [
      'Studio',
      'Calendar',
      'All posts',
      'Analytics',
      'Media library',
      'Channels',
      'Guide',
    ]) {
      if (width <= 900) await button(page, 'Open menu').click()
      await page.getByRole('tab', { name, exact: true }).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width)
      const clipped = await page
        .locator('main button')
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (n) =>
                n.offsetWidth > 0 && n.scrollWidth > n.offsetWidth + 3 && n.classList.contains('primary'),
            )
            .map((n) => n.innerText),
        )
      expect(clipped, name).toEqual([])
    }
  })

test('composer details: over-limit notice, copy feedback, shortcut and version', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
  await page.locator('.person').click()
  await expect(page.getByRole('dialog')).toContainText('PostHub v' + version)
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click()
  await button(page, 'X').click()
  await button(page, 'Threads').click()
  await page.getByLabel('帖子内容').fill('海'.repeat(150))
  await expect(page.locator('.limitWarning')).toContainText('X 超出 20 字')
  await expect(page.locator('.textBox small')).toContainText('300 / 280')
  await page.getByRole('button', { name: '复制文案' }).click()
  await expect(page.getByRole('button', { name: '已复制' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('海'.repeat(150))
  await button(page, '本地试发').click()
  await expect(page.getByText('本地试发，仅自己可见')).toBeVisible()
  await page.getByLabel('帖子内容').focus()
  await page.keyboard.press('Control+Enter')
  const confirm = page.getByRole('dialog', { name: '确认本地试发' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: '取消' }).click()
  await expect(confirm).toHaveCount(0)
})

test('posts and media tabs count items and clear filters in one step', async ({ page }) => {
  await page.getByLabel('帖子内容').fill('筛选计数测试')
  await button(page, '存草稿').click()
  await expect(page.locator('.postRow').filter({ hasText: '筛选计数测试' })).toBeVisible()
  await visit(page, '全部帖子')
  await page.getByLabel('搜索帖子').fill('不存在的关键词')
  await expect(page.getByText('没有匹配的帖子')).toBeVisible()
  await expect(page.locator('.tabCount').first()).toHaveText('0')
  await page.locator('.filters').getByRole('button', { name: '清除筛选' }).click()
  await expect(page.getByLabel('搜索帖子')).toHaveValue('')
  const tabs = page.locator('.toolbar .tabs .tabCount')
  await expect(tabs).toHaveCount(5)
  await expect(tabs.first()).not.toHaveText('0')
  const total = Number(await tabs.first().innerText())
  expect(total).toBeGreaterThan(0)
  await expect(page.locator('.postRow')).toHaveCount(total)
  await visit(page, '素材库')
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  await page
    .locator('.toolbar')
    .getByLabel('选择本地文件')
    .setInputFiles({ name: '筛选测试.png', mimeType: 'image/png', buffer: png })
  await expect(page.locator('.tile')).toHaveCount(1)
  await expect(page.locator('.toolbar .tabs .tabCount').first()).toHaveText('1')
  await page.locator('.toolbar .tabs button').filter({ hasText: '视频' }).click()
  await expect(page.getByText('没有匹配的素材')).toBeVisible()
  await page.locator('.toolbar').getByRole('button', { name: '清除筛选' }).click()
  await expect(page.locator('.tile')).toHaveCount(1)
  await expect(page.locator('.toolbar .tabs button').filter({ hasText: '全部素材' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('calendar collapses a long daily agenda and expands it on demand', async ({ page }) => {
  const now = new Date()
  let target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0, 0)
  if (target.getTime() <= now.getTime())
    target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0, 0, 0)
  const ids = []
  for (let i = 0; i < 7; i++) {
    const at = new Date(target)
    at.setMinutes(i, 0, 0)
    const post = await page.evaluate(
      async (payload) => {
        const res = await fetch('/api/posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-PostHub-Client': '1' },
          body: JSON.stringify(payload),
        })
        if (!res.ok) throw new Error(await res.text())
        return res.json()
      },
      { text: '日程收纳测试 ' + i, channelIds: ['local'], mediaIds: [], scheduledAt: at.toISOString() },
    )
    ids.push({ id: post.id, text: post.text, updatedAt: post.updatedAt })
  }
  try {
    await page.reload()
    await expect(page.getByText('本机服务在线')).toBeVisible()
    await visit(page, '发布日历')
    if (target.getMonth() !== now.getMonth()) await page.getByRole('button', { name: '下个月' }).click()
    const label = await page.evaluate(
      (iso) =>
        new Intl.DateTimeFormat(document.documentElement.lang, {
          month: 'long',
          day: 'numeric',
          weekday: 'short',
        }).format(new Date(iso)),
      target.toISOString(),
    )
    await page.locator(`.ph-more[aria-label^="${label.replace(/"/g, '\\"')}"]`).click()
    const day = page.locator('.ph-agenda').first()
    await expect(day.locator('.ph-row')).toHaveCount(6)
    const expand = day.locator('.ph-expand')
    await expect(expand).toHaveAttribute('aria-expanded', 'false')
    const count = Number((await expand.innerText()).match(/\d+/)?.[0])
    expect(count).toBeGreaterThanOrEqual(7)
    await expand.click()
    await expect(day.locator('.ph-row')).toHaveCount(count)
    await expect(day.locator('.ph-expand')).toContainText('收起')
    await expect(day.locator('.ph-expand')).toHaveAttribute('aria-expanded', 'true')
    await day.locator('.ph-expand').click()
    await expect(day.locator('.ph-row')).toHaveCount(6)
  } finally {
    for (const post of ids)
      await page.evaluate(async (post) => {
        await fetch('/api/posts/' + post.id, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-PostHub-Client': '1',
            'If-Unmodified-Since-Post': post.updatedAt,
          },
          body: JSON.stringify({
            text: post.text,
            channelIds: ['local'],
            mediaIds: [],
            scheduledAt: null,
          }),
        })
        await fetch('/api/posts/' + post.id, {
          method: 'DELETE',
          headers: { 'X-PostHub-Client': '1' },
        })
      }, post)
  }
})

test('channel fields explain each credential and reveal secrets on request', async ({ page }) => {
  await visit(page, '渠道管理')
  const x = page.locator('.account').filter({ has: page.getByText('X', { exact: true }) })
  await x.getByRole('button').click()
  let dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('X_USER_TOKEN')
  await expect(dialog).toContainText('tweet.read')
  const input = dialog.getByLabel('X_USER_TOKEN')
  await expect(input).toHaveAttribute('type', 'password')
  await dialog.getByRole('button', { name: '显示 用户访问令牌' }).click()
  await expect(input).toHaveAttribute('type', 'text')
  await expect(dialog.getByRole('button', { name: '隐藏 用户访问令牌' })).toBeVisible()
  await dialog.getByRole('button', { name: '关闭' }).click()
  const youtube = page.locator('.account').filter({ has: page.getByText('YouTube', { exact: true }) })
  await youtube.getByRole('button').click()
  dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('YOUTUBE_CLIENT_ID')
  await expect(dialog.locator('.channelField')).toHaveCount(4)
  await expect(dialog.getByLabel('YOUTUBE_PRIVACY_STATUS')).toBeVisible()
  await dialog.getByRole('button', { name: '关闭' }).click()
})
