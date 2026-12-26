import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { openWith, preview } from './helpers.ts'

const fileName = (page: Page) => page.getByLabel('File name')

async function type(page: Page, code: string) {
  await page.locator('.monaco-editor').first().click()
  await page.keyboard.press('Control+A')
  await page.evaluate((text) => navigator.clipboard.writeText(text), code)
  await page.keyboard.press('Control+V')
}

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

test('earlier versions are kept by themselves and can be restored', async ({ page }) => {
  await openWith(page, '<h1>Pertama</h1>', { duration: 15 })
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await type(page, '<h2>Kedua yang berbeda</h2>')
  await expect(preview(page).locator('h2')).toBeVisible()
  await page.waitForTimeout(2000)
  await page.reload()
  await page.getByRole('radio', { name: '5s', exact: true }).check()
  await page.getByRole('button', { name: 'History' }).click()
  const versions = page.getByRole('dialog').getByRole('listitem')
  await expect(versions).toHaveCount(1) // the current code is not in the list
  await expect(versions).toContainText('Pertama')
  await versions.getByRole('button', { name: 'Restore' }).click()
  await expect(preview(page).locator('h1')).toHaveText('Pertama')
  await expect(page.getByRole('radio', { name: '15s' })).toBeChecked()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(preview(page).locator('h2')).toBeVisible()
})

test('code that is too large for the usual storage survives a reload', async ({ page }) => {
  await openWith(page, '<h1>Kecil</h1>')
  await page.evaluate(() => {
    const file = JSON.stringify({
      type: 'prayogi1997-motion',
      name: 'Besar',
      code: `<h1>Besar</h1><!--${'x'.repeat(6_000_000)}-->`,
      settings: {},
    })
    const data = new DataTransfer()
    data.items.add(new File([file], 'besar.motion.json'))
    const input = document.querySelector<HTMLInputElement>('input[accept*="motion"]')!
    input.files = data.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(preview(page).locator('h1')).toHaveText('Besar')
  await page.waitForTimeout(3000)
  await expect(page.getByText('Autosave failed')).toBeHidden()
  await page.reload()
  await expect(preview(page).locator('h1')).toHaveText('Besar', { timeout: 15_000 })
  await expect(fileName(page)).toHaveValue('Besar')
})

test('export presets set everything but the duration, and own ones are remembered', async ({ page }) => {
  await openWith(page, '<h1>Halo</h1>', { duration: 15 })
  const preset = page.getByLabel('Export preset')
  const checked = async (...names: string[]) => {
    for (const name of names) await expect(page.getByRole('radio', { name, exact: true })).toBeChecked()
  }
  await preset.selectOption('Adobe Stock 4K')
  await checked('16:9', '4K UHD', '30', 'Solid', 'MOV', '15s')
  await preset.selectOption('Shutterstock Alpha')
  await checked('16:9', '1080p', '30', 'Transparent', 'MOV', '15s')
  await preset.selectOption('Reels 9:16')
  await checked('9:16', '1080p', '30', 'Solid', 'MP4', '15s')

  await page.getByRole('radio', { name: '60', exact: true }).check()
  await expect(preset).toHaveValue('')
  await page.getByRole('button', { name: 'Save preset' }).click()
  await page.getByLabel('Name of the preset').fill('Punya saya')
  await page.getByRole('button', { name: 'Save preset' }).click()
  await preset.selectOption('Adobe Stock 4K')
  await page.reload()
  await preset.selectOption('Punya saya')
  await checked('9:16', '60', 'MP4')
  await page.getByRole('button', { name: 'Delete Punya saya' }).click()
  await expect(preset.locator('option', { hasText: 'Punya saya' })).toHaveCount(0)
})

test('the file name follows the title until another one is typed', async ({ page }) => {
  await openWith(page, '<title>Judul Halaman</title><h1>x</h1>')
  await expect(fileName(page)).toHaveAttribute('placeholder', 'Judul Halaman')
  await page.getByRole('button', { name: 'Templates' }).click()
  await page.getByRole('button', { name: 'Open Lower third' }).click()
  await expect(fileName(page)).toHaveValue('Lower third')
  await fileName(page).fill('Nama Saya')
  await page.reload()
  await expect(fileName(page)).toHaveValue('Nama Saya')
})

test('a project file brings back code, settings and name', async ({ page }) => {
  await openWith(page, '<h1>Proyek</h1>', { duration: 7, fps: 60, background: 'transparent', format: 'mov' })
  await fileName(page).fill('Proyek: A/B')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save project file' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('Proyek A B.motion.json')
  const saved = JSON.parse(readFileSync(await download.path(), 'utf8'))
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('radio', { name: 'MP4' }).check()

  const open = (content: unknown) =>
    page.getByLabel('Project file', { exact: true }).setInputFiles({
      name: 'a.motion.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(content)),
    })
  await open({ some: 'other file' })
  await expect(page.getByText('This is not a project file')).toBeVisible()
  // Settings that do not exist are left out.
  await open({ ...saved, settings: { ...saved.settings, fps: 9999, evil: 1 } })
  await expect(preview(page).locator('h1')).toHaveText('Proyek')
  await expect(page.getByText('This is not a project file')).toBeHidden()
  await expect(page.getByRole('radio', { name: 'Transparent' })).toBeChecked()
  await expect(page.getByRole('radio', { name: '60', exact: true })).toBeChecked()
  await expect(page.getByLabel(/Custom duration/)).toHaveValue('7')
  await expect(fileName(page)).toHaveValue('Proyek: A/B')
})

const ERRORS = {
  'a page': ['<h1>a</h1>\n<style>\nh1 { color: red }\n</style>\n<script>\nlet a = 1\n</script>\n<p>b</p>\n<script>\nlet b = 2\nmissing()\n</script>', 11],
  'a syntax error': ['<p>x</p>\n<script>\nlet a = 1\nlet = = 2\n</script>', 4],
  'draw(), in a function that it calls': ['// </script> in a comment\nfunction help() {\n  return nothing.here\n}\n\nfunction draw(svg, w, h, frame, p) {\n  help()\n}', 3],
  'a promise': ['<script>\nPromise.resolve().then(() => {\n  gone()\n})\n</script>', 3],
  'an animation': ['<!doctype html>\n<html>\n<body>\n<script>\nrequestAnimationFrame(() => {\n\n  gone()\n})\n</script>', 7],
} as const

for (const [name, [code, line]] of Object.entries(ERRORS)) {
  test(`errors name the line: ${name}`, async ({ page }) => {
    await openWith(page, code)
    await expect(page.getByText(`Error in your code, line ${line}:`)).toBeVisible()
    await page.getByRole('button', { name: 'Show line' }).click()
    await expect(page.locator('.monaco-editor .line-numbers.active-line-number')).toHaveText(String(line))
    await page.getByRole('button', { name: 'Copy for Claude' }).click()
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
    const report = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '')
    expect(report).toContain(`Line ${line}: ${code.split('\n')[line - 1].trim()}`)
    expect(report).toContain(code)
  })
}
