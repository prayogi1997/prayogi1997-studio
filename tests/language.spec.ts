import { expect, test } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [] } })

test('starts in Indonesian, and remembers English', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'id')
  await expect(page.getByText('Pilih yang ingin Anda buat.')).toBeVisible()
  await page.goto('/#/motion')
  await expect(page.getByRole('heading', { name: 'Hasil video' })).toBeVisible()
  await page.locator('.monaco-editor').first().click()
  await page.keyboard.type('<h1>Halo</h1>')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Video output' })).toBeVisible()
  await expect(page.locator('.view-lines').first()).toContainText('Halo')
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Solid' })).toBeVisible()
  await page.goto('/#/vector')
  await expect(page.getByText('Vector output')).toBeVisible()
  await page.getByRole('button', { name: 'Bahasa Indonesia' }).click()
  await expect(page.getByRole('radio', { name: 'Biarkan' })).toBeChecked()
})

for (const address of ['/', '/#/motion', '/#/vector']) {
  test(`Indonesian fits a small phone: ${address}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto(address)
    await expect(page.getByRole('button', { name: 'English' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  })
}
