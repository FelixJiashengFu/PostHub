import { test, expect } from '@playwright/test'
import { statSync } from 'node:fs'

const button = (p, name) => p.getByRole('button', { name, exact: true })
const visit = async (p, name) => {
  if (p.viewportSize().width <= 900) await button(p, '打开菜单').click()
  await button(p, name).click()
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
