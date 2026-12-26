import { expect, type Page, test } from '@playwright/test'
import { type Box, groupShapes } from '../src/scene/groupShapes.ts'
import { LOGO, openWith, preview, showFrame } from './helpers.ts'

const file = (name: string, content: string) => ({ name, mimeType: 'image/svg+xml', buffer: Buffer.from(content) })
const layers = (page: Page) => page.getByRole('list', { name: 'Layers' }).getByRole('listitem')
const names = (page: Page) => layers(page).getByLabel('Layer name').evaluateAll((all) => all.map((input) => (input as HTMLInputElement).value))

async function importLogo(page: Page) {
  await openWith(page, '')
  await page.getByRole('tab', { name: 'Layers' }).click()
  await page.getByLabel('SVG file').setInputFiles(file('logo gunung.svg', LOGO))
  await expect(layers(page)).toHaveCount(3)
}

/** Where the drawing of a layer is on the screen of 1920 pixels. */
const place = (page: Page, i: number) =>
  preview(page).locator('svg > g:last-child > g').nth(i).evaluate((group) => {
    const { x, y, width, height } = group.getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2, width, height, opacity: Number(group.getAttribute('opacity')) }
  })

test('shapes on each other become layers, without changing what covers what', () => {
  const back: Box = [0, 0, 100, 100]
  // Two icons beside each other, drawn in turns.
  expect(groupShapes([back, [10, 10, 20, 20], [60, 10, 20, 20], [12, 12, 5, 5], [62, 12, 5, 5], [10, 70, 9, 9]], 100, 100))
    .toEqual([[0], [1, 3], [2, 4], [5]])
  // The last one lies on both, and must stay above the second.
  expect(groupShapes([[0, 0, 10, 10], [20, 0, 10, 10], [5, 0, 20, 5], [70, 70, 5, 5]], 100, 100).flat()).toEqual([0, 1, 2, 3])
  const many = Array.from({ length: 200 }, (_, i): Box => [(i % 20) * 5, Math.floor(i / 20) * 5, 3, 3])
  const layers = groupShapes(many, 100, 100)
  expect(layers.length).toBeLessThanOrEqual(12)
  expect(layers.flat().sort((a, b) => a - b)).toEqual([...many.keys()])
  // A logo that is one pile is divided into its base and what lies on it.
  expect(groupShapes([[10, 10, 60, 60], [15, 15, 10, 10], [40, 40, 10, 10], [42, 42, 3, 3]], 100, 100))
    .toEqual([[0], [1], [2, 3]])
})

test('an SVG opens as layers, without its scripts', async ({ page }) => {
  await importLogo(page)
  expect(await names(page)).toEqual(['Daun hijau', 'Matahari', 'Cincin'])
  await expect(page.getByLabel('File name')).toHaveValue('logo gunung')
  await expect(page.getByLabel('Background color')).toHaveValue('#102a43')
  await showFrame(page, 200)
  const svg = preview(page).locator('svg')
  await expect(svg.locator('script, image[href], [onclick], [class]')).toHaveCount(0)
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
  // 400 × 400 at 85% of 1080, in the middle.
  expect((await place(page, 0)).width).toBeCloseTo(100 * 2.295, 0)
  expect((await place(page, 0)).x).toBeCloseTo(960 - 100 * 2.295, 0)
  expect(await svg.locator('circle').evaluate((circle) => getComputedStyle(circle).fill)).toBe('url("#g")')

  // The colors can be changed in Quick edit, and the names of layers are no texts of the video.
  await page.getByRole('tab', { name: 'Quick edit' }).click()
  await expect(page.locator('#source-content').getByLabel('Background')).toHaveValue('#102a43')
  await expect(page.getByRole('heading', { name: 'Texts' })).toHaveCount(0)
  await page.getByLabel('Color 1', { exact: true }).fill('#123456')
  await page.getByRole('tab', { name: 'Layers' }).click()
  await expect(layers(page)).toHaveCount(3)
})

test('every animation starts hidden and ends as the picture', async ({ page }) => {
  await importLogo(page)
  await page.getByLabel('One after another').selectOption('All at once')
  const all = page.getByLabel('Animation of all layers')
  const outlines = preview(page).locator('path')
  await showFrame(page, 170)
  await expect(outlines).toHaveCount(2)
  const whole = await outlines.evaluateAll((paths) => paths.map((path) => path.outerHTML))
  for (const preset of ['Fade in', 'Pop', 'Bounce', 'Draw on', 'Morph']) {
    await all.selectOption(preset)
    await showFrame(page, 0)
    await expect.poll(async () => (await place(page, 0)).opacity, preset).toBe(0)
    await showFrame(page, 6) // 30 FPS, so a quarter
    await expect.poll(async () => (await place(page, 0)).opacity).toBeGreaterThan(0)
    await showFrame(page, 170)
    await expect.poll(async () => (await place(page, 0)).width).toBeCloseTo(229.5, 0)
    const shown = () => outlines.evaluateAll((paths) => paths.map((path) => path.outerHTML.replace(/ pathLength="1"| style=""/g, '')))
    await expect.poll(shown, preset).toEqual(whole)
  }
  await all.selectOption('Parallax')
  await showFrame(page, 45)
  await expect.poll(async () => (await place(page, 1)).x).toBeGreaterThan(1200)
  const [back, front] = [await place(page, 0), await place(page, 1)]
  await showFrame(page, 0)
  await expect.poll(async () => (await place(page, 1)).x).toBeLessThan(front.x - 10)
  expect(front.x - (await place(page, 1)).x).toBeGreaterThan(back.x - (await place(page, 0)).x + 5)
})

test('leaving at the end makes the first and last picture alike', async ({ page }) => {
  await importLogo(page)
  await page.getByLabel(/Leave again/).check()
  await showFrame(page, 179)
  await expect.poll(async () => (await place(page, 0)).opacity).toBeLessThan(0.3)
  await showFrame(page, 90)
  await expect.poll(async () => (await place(page, 0)).opacity).toBe(1)
})

test('layers can be renamed, moved, joined and split', async ({ page }) => {
  await importLogo(page)
  await layers(page).nth(0).getByLabel('Layer name').fill("Daun 'baru'")
  await page.getByRole('button', { name: "Move Daun 'baru' up" }).click()
  await expect.poll(() => names(page)).toEqual(['Matahari', "Daun 'baru'", 'Cincin'])
  await page.getByLabel('Select Matahari').check()
  await page.getByLabel('Select Cincin').check()
  await page.getByRole('button', { name: 'Join' }).click()
  await expect.poll(() => names(page)).toEqual(["Daun 'baru'", 'Cincin'])
  await page.getByLabel('Animation of Cincin').selectOption('Bounce')
  await page.getByLabel('Select Cincin').check()
  await page.getByRole('button', { name: 'Split' }).click()
  await expect(layers(page)).toHaveCount(3)
  await showFrame(page, 200)
  await expect(preview(page).locator('circle')).toHaveCount(1)
  await page.getByLabel("Select Daun 'baru'").check()
  await page.getByRole('button', { name: 'Split' }).click()
  await expect(page.getByText('This layer has only one part.')).toBeVisible()
})

test('files that are no pictures are explained', async ({ page }) => {
  await openWith(page, '')
  await page.getByRole('tab', { name: 'Layers' }).click()
  await page.getByLabel('SVG file').setInputFiles(file('a.svg', '<html>Halo</html>'))
  await expect(page.getByText('This file could not be opened as an SVG.')).toBeVisible()
  await page.getByLabel('SVG file').setInputFiles(file('b.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'))
  await expect(page.getByText('This SVG has nothing to show.')).toBeVisible()
})

test('a traced picture is animated with one click', async ({ page }) => {
  await page.goto('/#/vector')
  const picture = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 600 })
    const c = canvas.getContext('2d')!
    c.fillStyle = '#fff1c1'
    c.fillRect(0, 0, 600, 600)
    for (const [x, y, color] of [[150, 150, '#d64545'], [450, 150, '#0b9e86'], [300, 440, '#14213d']] as const) {
      c.fillStyle = color
      c.beginPath()
      c.arc(x, y, 90, 0, 7)
      c.fill()
      c.fillStyle = '#ffffff'
      c.fillRect(x - 25, y - 25, 50, 50)
    }
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByLabel('Add pictures').setInputFiles({ name: 'tiga.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') })
  await page.getByRole('button', { name: 'Animate', exact: true }).click({ timeout: 30_000 })
  await expect(page).toHaveURL(/#\/motion/)
  await expect(layers(page)).toHaveCount(3)
  await expect(page.getByLabel('Background color')).toHaveValue('#fff1c1')
  await expect(page.getByLabel('File name')).toHaveValue('tiga')
  await showFrame(page, 200)
  await expect(preview(page).locator('path')).toHaveCount(6)
})
