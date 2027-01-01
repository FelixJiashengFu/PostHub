import { test, expect } from '@playwright/test'

test.use({
  launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
})
test('sidebar keeps its static selection without readbacks on software rendering', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'warning' || m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/')
  const nav = page.locator('.navGlass')
  await expect(nav).toHaveAttribute('data-motion', 'static', { timeout: 15000 })
  for (const name of ['发布日历', '使用指南', '创作台']) {
    await page.getByRole('tab', { name, exact: true }).click()
    await expect(page.locator('.navGlass [aria-selected="true"] .navHighlight')).toBeVisible()
    await expect(nav).not.toHaveAttribute('data-glass-moving', '')
  }
  expect(errors).toEqual([])
})
