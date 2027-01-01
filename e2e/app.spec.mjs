import { test, expect } from '@playwright/test'
import { statSync } from 'node:fs'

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
