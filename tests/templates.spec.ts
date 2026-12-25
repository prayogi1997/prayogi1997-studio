import { expect, test } from '@playwright/test'
import { openWith, preview } from './helpers.ts'

test('a template opens with a transparent background and can be undone', async ({ page }) => {
  await openWith(page, '<h1>Halo</h1>', { duration: 15 })
  await page.getByRole('button', { name: 'Templates' }).click()
  await page.getByRole('button', { name: 'Open Lower third' }).click()
  await expect(preview(page).locator('svg')).toContainText('Rani Prameswari')
  await expect(page.getByRole('radio', { name: 'Transparent' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'WebM' })).toBeChecked()
  await expect(page.getByTestId('time')).toContainText('/ 00:06')

  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(preview(page).locator('h1')).toHaveText('Halo')
  await expect(page.getByRole('radio', { name: 'Solid' })).toBeChecked()
  await expect(page.getByTestId('time')).toContainText('/ 00:15')
})

test('code can be saved, reopened after a reload, replaced and deleted', async ({ page }) => {
  await openWith(page, '<h1>Satu</h1>', { aspectRatio: '9:16', duration: 5 })
  const openGallery = () => page.getByRole('button', { name: 'Templates' }).click()
  const nameField = page.getByLabel('Name for the current code')
  await openGallery()
  await nameField.fill('Video saya')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const card = page.getByRole('button', { name: 'Open Video saya' })
  await expect(card).toBeVisible()
  await expect(card.locator('img')).toBeVisible({ timeout: 20_000 })

  await page.reload()
  await openGallery()
  await expect(card.locator('img')).toBeVisible()
  await page.getByRole('button', { name: 'Open Subscribe button' }).click()
  await expect(preview(page).locator('svg')).toContainText('Subscribed')
  await openGallery()
  await page.getByRole('button', { name: 'Open Video saya' }).click()
  await expect(preview(page).locator('h1')).toHaveText('Satu')
  await expect(page.getByRole('radio', { name: '9:16' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Solid' })).toBeChecked()

  await openGallery()
  await nameField.fill('video SAYA')
  await page.getByRole('button', { name: 'Replace saved' }).click()
  await expect(page.getByRole('button', { name: /^Open video saya/i })).toHaveCount(1)
  await page.getByRole('button', { name: /^Delete video saya/i }).click()
  await expect(page.getByText('Nothing saved yet')).toBeVisible()
  await page.getByRole('button', { name: 'Undo delete' }).click()
  await expect(page.getByRole('button', { name: /^Open video saya/i })).toBeVisible()
})
