import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { unzipSync } from 'fflate'

/** Four different drawings on a light page. */
const SHEET = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800">
  <rect width="800" height="800" fill="#fff4dc"/>
  <circle cx="200" cy="200" r="110" fill="#d02020"/><circle cx="200" cy="200" r="50" fill="#ffffff"/>
  <rect x="480" y="100" width="220" height="200" fill="#2040c0"/>
  <path d="M200 480L320 700H80Z" fill="#108040"/>
  <rect x="500" y="500" width="180" height="180" fill="#d02020"/><rect x="560" y="560" width="60" height="60" fill="#f0c020"/>
</svg>`

async function addSheet(page: Page, options = {}) {
  await page.goto('/#/vector')
  const base64 = await page.evaluate(async (svg) => {
    const image = new Image()
    image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 800
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  }, SHEET)
  await page.getByLabel('Add pictures').setInputFiles({
    name: 'sheet.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
    ...options,
  })
  await expect(page.getByTestId('summary')).toContainText('colors', { timeout: 30_000 })
  await page.getByRole('tab', { name: 'Edit picture' }).click()
}

async function download(page: Page, button: string | RegExp) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click(),
  ])
  return { name: file.suggestedFilename(), content: readFileSync(await file.path()) }
}

/** The pixels of an SVG at some places, as #rrggbb, or '' where it is transparent. */
const readColors = (page: Page, svg: string, places: [number, number][]) =>
  page.evaluate(
    async ([svg, places]) => {
      const image = new Image()
      image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1000
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0, 1000, 1000)
      return places.map(([x, y]) => {
        const [r, g, b, a] = ctx.getImageData(x * 1000, y * 1000, 1, 1).data
        return a ? '#' + [r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('') : ''
      })
    },
    [svg, places] as const,
  )

const RING: [number, number] = [0.25, 0.15]
const HOLE: [number, number] = [0.25, 0.25]
const BLUE: [number, number] = [0.73, 0.25]
const PAGE: [number, number] = [0.5, 0.05]
const svgNow = async (page: Page) => (await download(page, 'Download SVG')).content.toString()
const colors = (page: Page) => page.getByRole('list', { name: 'Colors' }).getByRole('listitem')

test('colors can be changed, joined and undone', async ({ page }) => {
  await addSheet(page)
  await expect(colors(page)).toHaveCount(6)
  const before = await svgNow(page)
  const [red] = await readColors(page, before, [RING])

  await page.getByLabel(`Change ${red}`).fill('#ff00ff')
  await expect(page.getByLabel('Change #ff00ff')).toBeVisible()
  await page.waitForTimeout(300)
  expect(await readColors(page, await svgNow(page), [RING, BLUE])).toEqual(['#ff00ff', (await readColors(page, before, [BLUE]))[0]])
  const eps = (await download(page, 'Download EPS')).content.toString()
  expect(eps).toContain('1.0000 0.0000 1.0000 rgb')

  const [blue] = await readColors(page, before, [BLUE])
  await page.getByLabel('Select #ff00ff').check()
  await page.getByLabel(`Select ${blue}`).check()
  await page.getByRole('button', { name: 'Join colors' }).click()
  await expect(colors(page)).toHaveCount(5)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(colors(page)).toHaveCount(6)
  await page.getByRole('button', { name: 'Undo all' }).click()
  await page.waitForTimeout(300)
  expect(await svgNow(page)).toBe(before)
})

test('shapes can be clicked and removed, and compared with before', async ({ page }) => {
  await addSheet(page)
  const picture = (await page.getByAltText('Vector result').boundingBox())!
  const click = (x: number, y: number) => page.mouse.click(picture.x + picture.width * x, picture.y + picture.height * y)
  await click(...BLUE)
  await expect(page.getByTestId('chosen')).toBeVisible()
  await expect(page.getByTestId('chosen').locator('path')).toHaveCount(1)
  await page.getByRole('button', { name: 'Remove shapes (1)' }).click()
  await expect(colors(page)).toHaveCount(5)
  await page.waitForTimeout(300)
  const svg = await svgNow(page)
  const [page_, hole, blue] = await readColors(page, svg, [PAGE, HOLE, BLUE])
  expect(blue).toBe(page_)
  expect(hole).toBe('#ffffff')

  await page.getByRole('button', { name: 'Before editing' }).click()
  await expect(page.getByAltText('Before editing')).toBeVisible()
  // Another trace starts from the whole picture again.
  await page.getByRole('tab', { name: 'Vector output' }).click()
  await page.getByRole('radio', { name: 'One color' }).check()
  await expect(page.getByTestId('summary')).toContainText('2 colors', { timeout: 30_000 })
  await page.getByRole('radio', { name: 'Full color' }).check()
  await page.getByRole('tab', { name: 'Edit picture' }).click()
  await expect(colors(page)).toHaveCount(6, { timeout: 30_000 })
})

test('a brand kit recolors the picture', async ({ page }) => {
  await page.addInitScript(() => {
    if (!location.port) return
    const kit = { id: 'a', name: 'Cafe', colors: ['#aa3355', '#225577', '#ddaa33', '#338855', '#ffe0c0'], titleFont: '', textFont: '' }
    localStorage.setItem('brand-kits', JSON.stringify({ state: { kits: [kit], chosenId: 'a' }, version: 0 }))
  })
  await addSheet(page)
  await page.getByRole('button', { name: 'Brand kit' }).click()
  await page.getByRole('button', { name: /^(Use|Apply)/ }).first().click()
  await page.waitForTimeout(400)
  if (await page.getByRole('dialog').isVisible()) await page.getByRole('button', { name: 'Close' }).click()
  const [ring, hole, blue] = await readColors(page, await svgNow(page), [RING, HOLE, BLUE])
  expect(ring).toBe('#aa3355')
  expect(blue).toBe('#225577')
  expect(hole).toBe('#ffffff')
})

test('a sheet becomes a set of files', async ({ page }) => {
  await addSheet(page)
  await page.getByRole('button', { name: 'Split into a set' }).click()
  const drawings = page.getByRole('list', { name: 'Drawings' }).getByRole('listitem')
  await expect(drawings).toHaveCount(4)
  await page.getByLabel('Drawing 3').uncheck()
  await page.getByLabel('Name').fill('shape')
  const { name, content } = await download(page, 'Download 3 drawings (ZIP)')
  expect(name).toBe('shape-set.zip')
  const files = unzipSync(content)
  expect(Object.keys(files).sort()).toEqual([
    ...['EPS/shape-01.eps', 'EPS/shape-02.eps', 'EPS/shape-04.eps'],
    ...['SVG/shape-01.svg', 'SVG/shape-02.svg', 'SVG/shape-04.svg'],
  ])
  // The ring fills its own artboard, without the page behind it.
  const svg = Buffer.from(files['SVG/shape-01.svg']).toString()
  expect(await readColors(page, svg, [[0.02, 0.02], [0.5, 0.5]])).toEqual(['', '#ffffff'])
  expect(svg).toContain('width="4000" height="4000"')
})

test('a pattern repeats without a seam', async ({ page }) => {
  await addSheet(page)
  await page.getByRole('button', { name: 'Seamless pattern' }).click()
  await page.getByLabel('Use every drawing in the picture separately').check()
  await page.getByRole('radio', { name: 'Scattered' }).check()
  await page.getByLabel('Turn the drawings').check()
  await page.waitForTimeout(600)
  const svg = (await download(page, 'Download pattern SVG')).content.toString()
  // Opposite edges show the same drawings, and not only the background.
  const seam = await page.evaluate(async (svg) => {
    const image = new Image()
    image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1000
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0, 1000, 1000)
    const line = (x: number, y: number, w: number, h: number) => ctx.getImageData(x, y, w, h).data
    const compare = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
      let [different, drawn] = [0, 0]
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 90) different++
        if (a[i] + a[i + 1] + a[i + 2] < 700) drawn++
      }
      return [different, drawn]
    }
    const sides = compare(line(0, 0, 1, 1000), line(999, 0, 1, 1000))
    const ends = compare(line(0, 0, 1000, 1), line(0, 999, 1000, 1))
    return { different: sides[0] + ends[0], drawn: sides[1] + ends[1] }
  }, svg)
  expect(seam.drawn).toBeGreaterThan(50)
  expect(seam.different).toBeLessThan(25)

  const eps = (await download(page, 'Download pattern EPS')).content.toString()
  expect(eps).toContain('0 0 m 4000 0 l 4000 4000 l 0 4000 l h clip newpath')
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.waitForTimeout(600)
  expect((await download(page, 'Download pattern SVG')).content.toString()).not.toBe(svg)
})

/** Size and corner of a PNG or JPG file, and the type it really has. */
const readPicture = (page: Page, content: Uint8Array) =>
  page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes]))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const read = (x: number, y: number) => [...ctx.getImageData(x * bitmap.width, y * bitmap.height, 1, 1).data]
    const type = bytes[0] === 0x89 ? 'png' : bytes[0] === 0xff ? 'jpg' : '?'
    return { type, size: [bitmap.width, bitmap.height], corner: read(0.01, 0.01), blue: read(0.73, 0.25) }
  }, Buffer.from(content).toString('base64'))

test('downloads PNG with transparency and JPG with white, also in a ZIP', async ({ page }) => {
  await addSheet(page)
  await page.getByRole('tab', { name: 'Vector output' }).click()
  await page.getByRole('radio', { name: 'Remove outside' }).check()
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeEnabled({ timeout: 30_000 })
  await page.getByRole('tab', { name: 'Edit picture' }).click()
  await expect(colors(page)).toHaveCount(5, { timeout: 30_000 })
  // The files hold the edited picture.
  await page.getByLabel('Change #2040c0').fill('#00ff00')
  await page.waitForTimeout(400)
  for (const [type, corner] of [['png', [0, 0, 0, 0]], ['jpg', [255, 255, 255, 255]]] as const) {
    const { name, content } = await download(page, `Download ${type.toUpperCase()}`)
    expect(name).toBe(`sheet.${type}`)
    const picture = await readPicture(page, content)
    expect(picture).toMatchObject({ type, size: [4000, 4000], corner: [...corner] })
    expect(picture.blue[1]).toBeGreaterThan(250)
    expect(picture.blue[2]).toBeLessThan(5)
  }
  const small = unzipSync((await download(page, 'Download all (ZIP)')).content)
  expect(Object.keys(small)).toEqual(['EPS/sheet.eps', 'SVG/sheet.svg'])
  await page.getByLabel('With PNG and JPG').check()
  const large = unzipSync((await download(page, 'Download all (ZIP)')).content)
  expect(Object.keys(large)).toEqual(['EPS/sheet.eps', 'SVG/sheet.svg', 'PNG/sheet.png', 'JPG/sheet.jpg'])
  expect((await readPicture(page, large['PNG/sheet.png'])).corner[3]).toBe(0)

  await page.getByRole('button', { name: 'Seamless pattern' }).click()
  const pattern = await readPicture(page, (await download(page, 'Download pattern PNG')).content)
  expect(pattern).toMatchObject({ type: 'png', size: [4000, 4000], corner: [255, 255, 255, 255] })
})
