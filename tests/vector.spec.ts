import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'

/** A red ring around a white circle on a white page, with a blue square, as a blurry JPG. */
const drawPicture = (page: Page, type = 'image/jpeg', transparent = false) =>
  page.evaluate(
    async ([type, transparent]) => {
      const canvas = document.createElement('canvas')
      canvas.width = 600
      canvas.height = 400
      const ctx = canvas.getContext('2d')!
      if (!transparent) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, 600, 400)
      }
      ctx.strokeStyle = '#d02020'
      ctx.lineWidth = 40
      ctx.beginPath()
      ctx.arc(200, 200, 100, 0, 7)
      ctx.stroke()
      ctx.fillStyle = '#2040c0'
      ctx.fillRect(400, 120, 140, 160)
      return canvas.toDataURL(type, 0.8).split(',')[1]
    },
    [type, transparent] as const,
  )

async function addPictures(page: Page, files: { name: string; base64: string; type?: string }[]) {
  await page.getByLabel('Add pictures').setInputFiles(
    files.map(({ name, base64, type = 'image/jpeg' }) => ({
      name,
      mimeType: type,
      buffer: Buffer.from(base64, 'base64'),
    })),
  )
}

const summary = (page: Page) => page.getByTestId('summary')

async function download(page: Page, button: string) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click(),
  ])
  return { name: file.suggestedFilename(), content: readFileSync(await file.path()) }
}

/** Colors at some places of an SVG, measured in parts of its size. Empty means transparent. */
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
        if (a === 0) return ''
        return r > 230 && g > 230 ? 'white' : r > b ? 'red' : 'blue'
      })
    },
    [svg, places] as const,
  )

/** The part of a PNG that looks different as an SVG. */
const visibleDifference = (page: Page, base64: string, svg: string, limit = 12) =>
  page.evaluate(
    async ([before, after, limit]) => {
      const [a, b] = await Promise.all(
        [before, after].map(async (src) => {
          const image = new Image()
          image.src = src
          await image.decode()
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 600
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(image, 0, 0, 600, 600)
          return ctx.getImageData(0, 0, 600, 600).data
        }),
      )
      let visible = 0
      for (let i = 0; i < a.length; i += 4) {
        if ([0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > limit)) visible++
      }
      return visible / (a.length / 4)
    },
    [`data:image/png;base64,${base64}`, `data:image/svg+xml;base64,${btoa(svg)}`, limit] as const,
  )

const RING: [number, number] = [100 / 600, 0.5]
const INSIDE: [number, number] = [200 / 600, 0.5]
const SQUARE: [number, number] = [470 / 600, 0.5]
const CORNER: [number, number] = [0.02, 0.02]

test('the main menu leads to both apps and back', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Image to Vector/ }).click()
  await expect(page.getByRole('heading', { name: 'Prayogi1997 Image to Vector' })).toBeVisible()
  await page.getByRole('link', { name: 'Main menu' }).click()
  await page.getByRole('link', { name: /Html to Video Motion/ }).click()
  await expect(page.getByRole('heading', { name: 'Prayogi1997 Html to Video Motion' })).toBeVisible()
})

test('a noisy JPG becomes a few clean shapes, as SVG and EPS', async ({ page }) => {
  await page.goto('/#/vector')
  await addPictures(page, [{ name: 'logo.jpg', base64: await drawPicture(page) }])
  // Page, ring, inside of the ring, square.
  await expect(summary(page)).toContainText('4 shapes, 3 colors, 4899 × 3266', { timeout: 20_000 })

  const svg = await download(page, 'Download SVG')
  expect(svg.name).toBe('logo.svg')
  const text = svg.content.toString()
  expect(await readColors(page, text, [RING, INSIDE, SQUARE, CORNER])).toEqual([
    'red', 'white', 'blue', 'white',
  ])
  const eps = await download(page, 'Download EPS')
  expect(eps.name).toBe('logo.eps')
  const lines = eps.content.toString().split('\n')
  expect(lines[0]).toBe('%!PS-Adobe-3.0 EPSF-3.0')
  expect(lines[1]).toBe('%%BoundingBox: 0 0 4899 3266')
  expect(lines.filter((line) => line === 'f')).toHaveLength(4)
  expect(lines.every((line) => line.length < 255)).toBe(true)
})

test('only the outer background is removed', async ({ page }) => {
  await page.goto('/#/vector')
  await page.getByRole('radio', { name: 'Remove outside' }).click()
  await addPictures(page, [{ name: 'logo.jpg', base64: await drawPicture(page) }])
  await expect(summary(page)).toContainText('3 shapes', { timeout: 20_000 })
  const { content } = await download(page, 'Download SVG')
  expect(await readColors(page, content.toString(), [RING, INSIDE, SQUARE, CORNER])).toEqual([
    'red', 'white', 'blue', '',
  ])
})

test('the background inside shapes can be removed, too', async ({ page }) => {
  await page.goto('/#/vector')
  await page.getByRole('radio', { name: 'Remove all' }).click()
  await addPictures(page, [{ name: 'logo.jpg', base64: await drawPicture(page) }])
  await expect(summary(page)).toContainText('2 shapes', { timeout: 20_000 })
  const { content } = await download(page, 'Download SVG')
  expect(await readColors(page, content.toString(), [RING, INSIDE, SQUARE, CORNER])).toEqual([
    'red', '', 'blue', '',
  ])
})

test('a hole inside a frame is not filled by the frame', async ({ page }) => {
  await page.goto('/#/vector')
  await page.getByRole('radio', { name: 'Remove all' }).click()
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 600
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#f4f4ee'
    ctx.fillRect(0, 0, 600, 600)
    ctx.lineWidth = 20
    ctx.strokeStyle = '#d02020'
    ctx.strokeRect(50, 50, 500, 500)
    ctx.lineWidth = 60
    ctx.strokeStyle = '#2040c0'
    ctx.strokeRect(200, 200, 200, 200)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await addPictures(page, [{ name: 'frame.png', base64, type: 'image/png' }])
  await expect(summary(page)).toContainText('2 shapes', { timeout: 20_000 })
  const { content } = await download(page, 'Download SVG')
  const places: [number, number][] = [[0.083, 0.5], [0.17, 0.5], [0.333, 0.5], [0.5, 0.5]]
  expect(await readColors(page, content.toString(), places)).toEqual(['red', '', 'blue', ''])
})

test('holes of a transparent PNG stay open', async ({ page }) => {
  await page.goto('/#/vector')
  const base64 = await drawPicture(page, 'image/png', true)
  await addPictures(page, [{ name: 'logo.png', base64, type: 'image/png' }])
  await expect(summary(page)).toContainText('2 shapes, 2 colors', { timeout: 20_000 })
  const { content } = await download(page, 'Download SVG')
  expect(await readColors(page, content.toString(), [RING, INSIDE, SQUARE, CORNER])).toEqual([
    'red', '', 'blue', '',
  ])
})

test('one color, square artboard, and settings that are remembered', async ({ page }) => {
  await page.goto('/#/vector')
  await addPictures(page, [{ name: 'logo.jpg', base64: await drawPicture(page) }])
  await page.getByRole('radio', { name: 'One color' }).click()
  await page.getByLabel('Color of the silhouette').fill('#2040c0')
  await page.getByLabel('Artboard').selectOption('square')
  await expect(summary(page)).toContainText('4 shapes, 2 colors, 4000 × 4000', { timeout: 20_000 })
  const { content } = await download(page, 'Download SVG')
  // The picture is centered, and the margins above and below have its background color.
  expect(await readColors(page, content.toString(), [RING, INSIDE, SQUARE, CORNER])).toEqual([
    'blue', 'white', 'blue', 'white',
  ])
  await page.reload()
  await expect(page.getByRole('radio', { name: 'One color' })).toBeChecked()
  await expect(page.getByLabel('Artboard')).toHaveValue('square')
})

test('many pictures download as one ZIP, and a broken one is reported', async ({ page }) => {
  await page.goto('/#/vector')
  const base64 = await drawPicture(page)
  await addPictures(page, [
    { name: 'rusak.png', base64: Buffer.from('not a picture').toString('base64'), type: 'image/png' },
    { name: 'logo.jpg', base64 },
    { name: 'logo.png', base64 },
  ])
  await expect(page.getByRole('alert')).toContainText('could not be opened')
  await expect(page.getByRole('button', { name: 'Download all (ZIP)' })).toBeEnabled({
    timeout: 30_000,
  })
  const { name, content } = await download(page, 'Download all (ZIP)')
  expect(name).toBe('vectors.zip')
  const text = content.toString('latin1')
  for (const file of ['EPS/logo.eps', 'EPS/logo-2.eps', 'SVG/logo.svg', 'SVG/logo-2.svg']) {
    expect(text).toContain(file)
  }
  expect(text).not.toContain('rusak')
  await page.getByRole('button', { name: 'Remove rusak' }).click()
  await expect(page.getByRole('heading', { name: 'logo' })).toBeVisible()
})

test('the vector page fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/#/vector')
  await addPictures(page, [{ name: 'logo.jpg', base64: await drawPicture(page) }])
  await expect(summary(page)).toContainText('shapes', { timeout: 20_000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('works by touch, also where only the page can read pictures', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 700 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  // Like an iPhone before iOS 16.4.
  await page.addInitScript(() => Reflect.deleteProperty(window, 'OffscreenCanvas'))
  await page.goto('/#/vector')
  await addPictures(page, [
    { name: 'logo.jpg', base64: await drawPicture(page) },
    { name: 'broken.jpg', base64: 'AAAA' },
  ])
  await expect(summary(page)).toContainText('shapes', { timeout: 30_000 })
  await expect(page.getByLabel('Failed')).toBeVisible()
  await page.getByRole('button', { name: 'Show logo' }).tap()
  const button = page.getByRole('button', { name: 'Download EPS' })
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const [file] = await Promise.all([page.waitForEvent('download'), button.tap()])
  expect(file.suggestedFilename()).toBe('logo.eps')
  // The other pictures are nearer than the settings.
  const [pictures, settings] = await Promise.all(
    [page.getByLabel('Pictures', { exact: true }), page.getByRole('heading', { name: 'Vector output' })].map(
      (part) => part.boundingBox(),
    ),
  )
  expect(pictures!.y).toBeLessThan(settings!.y)
  await context.close()
})

test('a gradient becomes one smooth shape, or flat bands on request', async ({ page }) => {
  await page.goto('/#/vector')
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 400
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#0d111c'
    ctx.fillRect(0, 0, 600, 400)
    const gradient = ctx.createLinearGradient(100, 0, 500, 0)
    gradient.addColorStop(0, '#00e5ff')
    gradient.addColorStop(1, '#8030f0')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.roundRect(100, 120, 400, 160, 60)
    ctx.fill()
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
  })
  await addPictures(page, [{ name: 'logo.jpg', base64 }])
  await expect(summary(page)).toContainText('2 shapes, 1 color, 1 gradient', { timeout: 20_000 })
  const svg = (await download(page, 'Download SVG')).content.toString()
  const colors = await page.evaluate(async (svg) => {
    const image = new Image()
    image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 400
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0, 600, 400)
    return [150, 300, 450].map((x) => [...ctx.getImageData(x, 200, 1, 1).data.slice(0, 3)])
  }, svg)
  const expected = [[16, 206, 253], [64, 138, 247], [112, 71, 242]]
  colors.flat().forEach((value, i) => {
    expect(Math.abs(value - expected.flat()[i])).toBeLessThanOrEqual(8)
  })
  // The EPS has no gradient commands, only steps that are clipped to the shape.
  const eps = (await download(page, 'Download EPS')).content.toString()
  expect(eps.match(/^clip newpath$/gm)).toHaveLength(1)
  expect(eps.match(/ h f$/gm)!.length).toBeGreaterThan(60)

  await page.getByRole('radio', { name: 'Flat colors' }).click()
  await expect(summary(page)).not.toContainText('gradient', { timeout: 20_000 })
})

test('round gradients stay round, also inside a frame and stretched', async ({ page }) => {
  await page.goto('/#/vector')
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 600
    const ctx = canvas.getContext('2d')!
    // A stretched glow behind a framed ball that is lit from the upper left.
    ctx.translate(300, 300)
    ctx.scale(1, 0.6)
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 480)
    glow.addColorStop(0, '#5a7be0')
    glow.addColorStop(1, '#0c1738')
    ctx.fillStyle = glow
    ctx.fillRect(-300, -500, 600, 1000)
    ctx.resetTransform()
    const ball = ctx.createRadialGradient(260, 250, 0, 260, 250, 230)
    ball.addColorStop(0, '#fff2b0')
    ball.addColorStop(1, '#b03a1c')
    ctx.fillStyle = ball
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 20
    ctx.beginPath()
    ctx.arc(300, 300, 150, 0, 7)
    ctx.fill()
    ctx.stroke()
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
  })
  await addPictures(page, [{ name: 'ball.jpg', base64 }])
  await expect(summary(page)).toContainText('2 gradients', { timeout: 40_000 })
  const svg = (await download(page, 'Download SVG')).content.toString()
  expect(svg.match(/<radialGradient/g)).toHaveLength(2)
  expect(await visibleDifference(page, base64, svg)).toBeLessThan(0.03)
  // In the EPS they are ellipses, one inside the other.
  const eps = (await download(page, 'Download EPS')).content.toString()
  expect(eps.match(/ m( [-\d.]+){6} c.* h f$/gm)!.length).toBeGreaterThan(60)
})

test('pale clouds and a soft shadow stay visible on a gradient sky', async ({ page }) => {
  await page.goto('/#/vector')
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 600
    const ctx = canvas.getContext('2d')!
    const sky = ctx.createLinearGradient(0, 0, 0, 600)
    sky.addColorStop(0, '#8fdfe8')
    sky.addColorStop(1, '#f4fbf8')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 600, 600)
    ctx.fillStyle = '#fdfbe6'
    ctx.beginPath()
    ctx.arc(120, 460, 80, 0, 7)
    ctx.fill()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
    ctx.shadowBlur = 40
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(280, 180, 220, 160)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await addPictures(page, [{ name: 'sky.png', base64, type: 'image/png' }])
  await expect(summary(page)).toContainText('gradient', { timeout: 30_000 })
  const svg = (await download(page, 'SVG')).content.toString()

  const difference = await visibleDifference(page, base64, svg)
  expect(difference).toBeLessThan(0.02)
})

test('a small blurry logo gives one clean outline with straight lines', async ({ page }) => {
  await page.goto('/#/vector')
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 340
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#0e131d'
    ctx.fillRect(0, 0, 400, 340)
    const gradient = ctx.createLinearGradient(80, 40, 320, 300)
    gradient.addColorStop(0, '#08e8ff')
    gradient.addColorStop(1, '#7c3aed')
    ctx.strokeStyle = gradient
    ctx.lineWidth = 24
    ctx.lineJoin = 'round'
    ctx.moveTo(320, 150)
    ctx.lineTo(110, 40)
    ctx.lineTo(110, 300)
    ctx.lineTo(320, 190)
    ctx.stroke()
    return canvas.toDataURL('image/jpeg', 0.8).split(',')[1]
  })
  await addPictures(page, [{ name: 'logo.jpg', base64 }])
  await page.getByRole('radio', { name: 'Remove outside' }).click()
  await expect(summary(page)).toContainText(/^1 shape,/, { timeout: 30_000 })
  const svg = (await download(page, 'SVG')).content.toString()
  const path = svg.match(/<path[^>]* d="([^"]+)"/)![1]
  // Six long sides and the two ends are lines. The two round corners need a few curves.
  expect(path.match(/[Ll]/g)!.length).toBeGreaterThanOrEqual(6)
  expect(path.match(/[Cc]/g)!.length).toBeLessThan(16)
})

test('thin lines and sharp tips of a detailed picture survive', async ({ page }) => {
  await page.goto('/#/vector')
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 2000
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#d9edf5'
    ctx.fillRect(0, 0, 2000, 2000)
    for (let i = 0; i < 16; i++) {
      // Feathers with a long tip, and thin lines between them.
      const y = 100 + i * 115
      ctx.fillStyle = i % 2 ? '#112444' : '#4c9cc2'
      ctx.beginPath()
      ctx.moveTo(150, y)
      ctx.quadraticCurveTo(900, y - 40, 1700, y + 30)
      ctx.quadraticCurveTo(900, y + 60, 150, y + 50)
      ctx.fill()
      ctx.strokeStyle = '#112444'
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.moveTo(150, y + 75)
      ctx.quadraticCurveTo(900, y + 95, 1800, y + 60)
      ctx.stroke()
    }
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await addPictures(page, [{ name: 'feathers.png', base64, type: 'image/png' }])
  // The page, 16 feathers and 16 lines, none of them in pieces.
  await expect(summary(page)).toContainText(/^33 shapes,/, { timeout: 40_000 })
  const svg = (await download(page, 'SVG')).content.toString()
  // Much of this picture is edge, where a shift of a tenth of a pixel already changes the shade.
  expect(await visibleDifference(page, base64, svg, 50)).toBeLessThan(0.01)
})

test('fine lines, pale frames and small round holes of a drawing survive', async ({ page }) => {
  await page.goto('/#/vector')
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1400
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#f4f4ee'
    ctx.fillRect(0, 0, 1400, 1400)
    ctx.strokeStyle = '#d2c4b0'
    ctx.lineWidth = 4
    ctx.strokeRect(50, 50, 1300, 1300)
    const leaf = ctx.createLinearGradient(200, 0, 1200, 0)
    leaf.addColorStop(0, '#c0b053')
    leaf.addColorStop(1, '#7c9a50')
    ctx.fillStyle = leaf
    ctx.strokeStyle = '#4a4a18'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.ellipse(700, 600, 500, 400, 0, 0, 7)
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = '#77702e'
    ctx.lineWidth = 4
    for (let i = 0; i < 9; i++) {
      ctx.beginPath()
      ctx.moveTo(320 + i * 95, 450)
      ctx.lineTo(320 + i * 95, 750)
      ctx.stroke()
    }
    ctx.fillStyle = '#f4f4ee'
    ctx.beginPath()
    ctx.ellipse(700, 880, 30, 12, 0.6, 0, 7)
    ctx.fill()
    ctx.fillStyle = '#000000'
    ctx.fillRect(700, 1100, 5, 5)
    ctx.fillRect(700, 1110, 5, 30)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await addPictures(page, [{ name: 'leaf.png', base64, type: 'image/png' }])
  await expect(summary(page)).toContainText('shapes', { timeout: 40_000 })
  const svg = (await download(page, 'SVG')).content.toString()
  const isDrawn = await page.evaluate(async (svg) => {
    const image = new Image()
    image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1400
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0, 1400, 1400)
    const isNear = (x: number, y: number, color: number[]) => {
      const { data } = ctx.getImageData(x, y, 1, 1)
      return color.every((value, c) => Math.abs(value - data[c]) < 26)
    }
    const [cos, sin] = [Math.cos(0.6), Math.sin(0.6)]
    return {
      dot: ctx.getImageData(702, 1102, 1, 1).data[0] < 90,
      frame: [200, 700, 1200].every((at) => isNear(at, 50, [210, 196, 176]) && isNear(50, at, [210, 196, 176])),
      outline: isNear(700, 200, [74, 74, 24]) && isNear(200, 600, [74, 74, 24]),
      lines: Array.from({ length: 9 }, (_, i) => i).filter((i) =>
        [470, 600, 730].every((y) => isNear(320 + i * 95, y, [119, 112, 46])),
      ).length,
      // Near the end of the hole, but beside its middle line: open only when the end is round.
      hole: [5, -5].every((v) => isNear(700 + 24 * cos - v * sin, 880 + 24 * sin + v * cos, [244, 244, 238])),
    }
  }, svg)
  expect(isDrawn).toEqual({ dot: true, frame: true, outline: true, lines: 9, hole: true })
})
