import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { applyBrand, matchColors, readKit } from '../src/lib/brand.ts'
import { findFields } from '../src/lib/codeFields.ts'
import { getLightness, isNeutral } from '../src/lib/colors.ts'
import { readSpeed, writeSpeed } from '../src/lib/speed.ts'
import { openWith, preview, showFrame } from './helpers.ts'

const savedCode = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('html-to-video-motion')!).state.code as string)
const openTab = (page: Page, name: string) => page.getByRole('tab', { name }).click()

async function openTemplate(page: Page, name: string) {
  await openWith(page, '')
  await page.getByRole('button', { name: 'Templates' }).click()
  await page.getByRole('button', { name: `Open ${name}` }).click()
}

const SHOW_VALUES = `function draw(svg, width, height, frame, progress) {
  svg.innerHTML = \`<text x="50" y="90">\${frame} \${progress.toFixed(4)}</text>\`
}`

test('the speed is one line at the top of the code', () => {
  for (const [code, isScript] of [['function draw(a) {}', true], ['<p>a</p>', false]] as const) {
    const fast = writeSpeed(code, isScript, 1.5, 5)
    expect(fast.split('\n')).toHaveLength(2)
    expect(readSpeed(fast)).toEqual({ speed: 1.5, length: 5 })
    // The first length stays, also when the video is longer by now.
    expect(readSpeed(writeSpeed(fast, isScript, 0.5, 9))).toEqual({ speed: 0.5, length: 5 })
    expect(writeSpeed(fast, isScript, 1, 9)).toBe(code)
    expect(readSpeed(code)).toBeUndefined()
  }
})

test('a brand kit keeps neutral colors and the order from dark to light', () => {
  const colors = ['#ffffff', '#14213d', '#0b9e86', '#ffc233', '#808080']
  const palette = ['#ffe0a0', '#401060', '#e04080']
  const matches = matchColors(colors, palette)
  expect([...matches]).toEqual(
    expect.arrayContaining([['#14213d', '#401060'], ['#0b9e86', '#e04080'], ['#ffc233', '#ffe0a0']]),
  )
  expect(matches.size).toBe(3)
  // Fewer brand colors than colors: the others stay as light as they were.
  const few = matchColors(colors, ['#e04080'])
  expect(few.size).toBe(3)
  for (const [from, to] of few) {
    if (to !== '#e04080') expect(getLightness(to)).toBeCloseTo(getLightness(from), 1)
    expect(isNeutral(to)).toBe(false)
  }
  expect(matchColors(colors, []).size).toBe(0)

  const code = readFileSync(new URL('../contoh/lower-third.js', import.meta.url), 'utf8')
  const kit = readKit({ name: 'A', colors: palette, titleFont: 'Bebas Neue', textFont: 'Inter' })!
  const changed = findFields(applyBrand(code, findFields(code, true), kit), true)
  expect(changed.filter(({ kind }) => kind === 'font').map(({ value }) => value)).toEqual(['Bebas Neue', 'Inter'])
  expect(changed.find(({ label }) => label === 'Warna nama')!.value).toBe('#ffffff')
  expect(readKit({ name: 'A', colors: ['red', '#12345', 5] })!.colors).toEqual([])
  expect(readKit({ name: 5, colors: [] })).toBeUndefined()
})

test('texts, colors and fonts of a template change without touching the code', async ({ page }) => {
  await openTemplate(page, 'Thought bubble')
  await expect(page.getByRole('tab', { name: 'Quick edit' })).toHaveAttribute('aria-selected', 'true')
  await page.getByLabel('Teks', { exact: true }).fill(`It's 100%`)
  await page.getByLabel('Warna teks').fill('#ff0000')
  await page.getByRole('combobox', { name: 'Font' }).selectOption('Bebas Neue')
  // Equal for a moment, and still two colors.
  await page.getByLabel('Garis').fill('#ff0000')
  await page.getByLabel('Garis').fill('#00ff00')
  await expect.poll(() => savedCode(page)).toContain(`'It\\'s 100%'`)
  const code = await savedCode(page)
  expect(code).toContain(`WARNA_TEKS = '#ff0000'`)
  expect(code).toContain(`GARIS = '#00ff00'`)
  expect(code).toContain('Bebas Neue')
  await openTab(page, 'Code')
  await expect(page.getByRole('textbox', { name: 'Code' })).toBeVisible()
  await expect(page.getByLabel('Warna teks')).toHaveCount(0)
  await expect(page.locator('.view-lines')).toContainText('#00ff00')
})

test('every part of the preview follows the speed', async ({ page }) => {
  await openWith(page, SHOW_VALUES)
  await openTab(page, 'Quick edit')
  await page.getByRole('radio', { name: '2x' }).check()
  await showFrame(page, 30)
  const text = preview(page).locator('text')
  await expect(text).toHaveText('60 0.2000')
  await showFrame(page, 200) // over by now, so the last picture stays
  await expect(text).toHaveText('400 0.9967')
  await page.getByRole('button', { name: 'Use 5 seconds' }).click()
  await expect(page.getByRole('button', { name: 'Use 5 seconds' })).toHaveCount(0)
  await showFrame(page, 75)
  await expect(text).toHaveText('150 0.5000')
  await page.getByRole('radio', { name: '1x', exact: true }).check()
  await showFrame(page, 150) // 10 seconds again
  await expect(text).toHaveText('150 0.5000')
  await expect.poll(() => savedCode(page)).toBe(SHOW_VALUES)
})

test('CSS animations and timers follow the speed', async ({ page }) => {
  const code = `<!-- KECEPATAN: 0.5 (durasi asli 5 detik) -->
<style>p { animation: a 4s linear both } @keyframes a { from { opacity: 0 } }</style><p>x</p><b></b>
<script>setTimeout(() => (document.querySelector('b').textContent = 'later'), 1000)</script>`
  await openWith(page, code)
  await showFrame(page, 57)
  await expect(preview(page).locator('p')).toHaveCSS('opacity', '0.2375')
  await expect(preview(page).locator('b')).toHaveText('')
  await showFrame(page, 63)
  await expect(preview(page).locator('b')).toHaveText('later')
})

test('a brand kit can be made, applied, undone, saved and opened', async ({ page }) => {
  await openTemplate(page, 'Thought bubble')
  const before = await savedCode(page)
  await page.getByRole('button', { name: 'Brand kit' }).click()
  await page.getByRole('button', { name: 'New kit' }).click()
  await page.getByLabel('Name of the kit').fill('Kedai Senja')
  for (const [i, color] of ['#102a43', '#d64545', '#f7c948'].entries()) {
    await page.getByRole('button', { name: 'Add color' }).click()
    await page.getByLabel(`Color ${i + 1}`, { exact: true }).fill(color)
  }
  await page.getByLabel('Font for titles').selectOption('Poppins')
  await page.getByRole('button', { name: 'Save kit' }).click()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save Kedai Senja as a file' }).click()
  const file = await (await download).path()
  expect((await download).suggestedFilename()).toBe('Kedai Senja.brand.json')

  await page.getByRole('button', { name: 'Apply kit' }).click()
  await expect.poll(() => savedCode(page)).toContain('#d64545')
  expect(await savedCode(page)).toContain('Poppins')
  await expect(page.getByRole('group', { name: 'Garis, Kedai Senja' }).getByRole('button')).toHaveCount(3)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(() => savedCode(page)).toBe(before)

  // One click on a color of the kit.
  await page.getByRole('group', { name: 'Garis, Kedai Senja' }).getByRole('button', { name: '#f7c948' }).click()
  await expect.poll(() => savedCode(page)).toContain(`GARIS = '#f7c948'`)

  await page.reload()
  await openTab(page, 'Quick edit')
  await page.getByRole('button', { name: 'Brand kit' }).click()
  await page.getByRole('button', { name: 'Delete Kedai Senja' }).click()
  await expect(page.getByText('No kits yet.')).toBeVisible()
  await page.getByLabel('Kit file').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByText('This is not a brand kit')).toBeVisible()
  await page.getByLabel('Kit file').setInputFiles({ name: 'b.brand.json', mimeType: 'application/json', buffer: readFileSync(file) })
  await expect(page.getByRole('listitem', { name: 'Kedai Senja' })).toContainText('Poppins, Montserrat')
})

test('broken and empty code is explained, and the line is shown in the Code tab', async ({ page }) => {
  await openWith(page, '')
  await openTab(page, 'Quick edit')
  await expect(page.getByText('Open a template or paste code first.')).toBeVisible()

  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('html-to-video-motion')!)
    saved.state.code = '\n'.repeat(80) + 'function draw(ctx, time, w, h) { oops oops }'
    localStorage.setItem('html-to-video-motion', JSON.stringify(saved))
  })
  await page.reload()
  await openTab(page, 'Quick edit')
  await expect(page.getByText('The code has a mistake')).toBeVisible()
  await page.getByRole('button', { name: 'Show line' }).click()
  await expect(page.getByRole('tab', { name: 'Code' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.view-line', { hasText: 'oops' })).toBeInViewport()
})
