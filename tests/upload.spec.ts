import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import { openWith, showFrame } from './helpers.ts'

test.describe.configure({ timeout: 90_000 })
test.afterEach(async ({ request, baseURL }) => {
  for (const { id } of await (await request.get('/api/render')).json()) {
    await request.delete(`/api/render/${id}`, { headers: { origin: baseURL! } })
  }
})

/** A ball that comes back to its start after 6 seconds, and one that does not. */
const ball = (x: string, background = '') => `function draw(ctx, time, width, height) {
  ctx.clearRect(0, 0, width, height)
  ${background}
  ctx.fillStyle = '#d02020'
  ctx.beginPath()
  ctx.arc(${x}, height / 2, 200, 0, 7)
  ctx.fill()
}`
const ROUND = ball('width / 2 + 500 * Math.sin(time / 6 * Math.PI * 2)')
const AWAY = ball('300 + 200 * time')

const results = (page: Page) => page.getByRole('list', { name: 'Results' })
async function check(page: Page) {
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Frames' })).toBeVisible({ timeout: 30_000 })
}

async function download(page: Page, button: string) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    page.getByRole('button', { name: button }).click(),
  ])
  return { name: file.suggestedFilename(), path: await file.path() }
}

test('checks a transparent loop before uploading', async ({ page }) => {
  await openWith(page, ROUND, { duration: 6, background: 'transparent', format: 'mov' })
  await check(page)
  await expect(results(page)).toContainText('6 seconds long. Stock sites take')
  await expect(results(page)).toContainText('keeps the transparency')
  await expect(results(page)).toContainText('The frame at second 5 shows something.')
  await expect(results(page)).toContainText(/9\d% of the frame at second 5 is transparent/)
  await expect(results(page)).toContainText('Loops smoothly')
  await expect(page.getByAltText('If a site ignores transparency')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Not accepted' })).toHaveCount(0)
})

test('finds what a stock site would refuse', async ({ page }) => {
  const covered = ball('300 + 200 * time', "ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); if (time > 3) return")
  await openWith(page, covered, { duration: 4, background: 'transparent', format: 'mov' })
  await check(page)
  await expect(results(page)).toContainText('but stock sites take only 5 to 60')
  await expect(results(page)).toContainText('Nothing is transparent')
  await expect(results(page)).toContainText(/The frame at second (3\.9|4) is empty/)
  await expect(page.getByRole('img', { name: 'Not accepted' })).toHaveCount(3)
})

test('a jump at the end is not called a loop', async ({ page }) => {
  await openWith(page, AWAY, { duration: 6 })
  await check(page)
  await expect(results(page)).toContainText('Jumps at the end')
})

test('saves the frame at the playhead in full size', async ({ page }) => {
  await openWith(page, AWAY, { duration: 5, resolution: '4k', background: 'transparent', format: 'mov' })
  await showFrame(page, 60)
  for (const [type, corner] of [['PNG', [0, 0, 0, 0]], ['JPG', [255, 255, 255, 255]]] as const) {
    const { name, path } = await download(page, `Save this frame as ${type}`)
    expect(name).toMatch(new RegExp(`-60\\.${type.toLowerCase()}$`))
    const picture = await page.evaluate(async (url) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      const read = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
      return { size: [image.width, image.height], corner: read(5, 5), ball: read(1400, 1080) }
    }, `data:image/${type === 'PNG' ? 'png' : 'jpeg'};base64,${readFileSync(path).toString('base64')}`)
    expect(picture.size).toEqual([3840, 2160])
    expect(picture.corner).toEqual([...corner])
    expect(picture.ball[0]).toBeGreaterThan(200)
    expect(picture.ball[1]).toBeLessThan(40)
  }
})

test('makes variations, finds those that look alike, and queues the rest', async ({ page }) => {
  const kit = { id: 'a', name: 'Cafe', colors: ['#2040c0', '#f0c020'], titleFont: 'Poppins', textFont: 'Inter' }
  await page.addInitScript((kit) => {
    if (location.port) localStorage.setItem('brand-kits', JSON.stringify({ state: { kits: [kit], chosenId: 'a' }, version: 0 }))
  }, kit)
  await openWith(page, `<h1 style="color:#d02020;font-size:300px;margin:300px 100px">Promo</h1>`, { duration: 1 })
  await page.getByRole('button', { name: 'Variations' }).click()
  const list = page.getByRole('list', { name: 'Variations' }).getByRole('listitem')
  await expect(list).toHaveCount(1)
  await page.getByLabel('Cafe').check()
  await page.getByRole('checkbox', { name: '9:16' }).check()
  await page.getByLabel('New texts, one per line').fill('Promo\nPromo.\nBaru')
  await expect(list).toHaveCount(12)
  await page.getByRole('checkbox', { name: '9:16' }).uncheck()
  await expect(list).toHaveCount(6)

  await page.getByRole('button', { name: 'Show and compare' }).click()
  await expect(list.locator('img')).toHaveCount(6, { timeout: 60_000 })
  await expect(list.nth(1)).toContainText('in other colors') // Promo, Cafe
  await expect(list.nth(2)).toContainText('Almost the same as') // Promo.
  await expect(list.nth(4)).not.toContainText(/same/i) // Baru

  for (const i of [2, 3, 4]) await list.nth(i).getByRole('checkbox').uncheck()
  await page.getByRole('button', { name: 'Render 3 videos' }).click()
  const queue = page.getByRole('list', { name: 'Render queue' }).getByRole('listitem')
  await expect(queue).toHaveCount(3)
  await expect(queue.nth(2)).toContainText('Baru Cafe')
})

test('packs a vector and a video with their CSV files', async ({ page }) => {
  await openWith(page, AWAY, { duration: 1 })
  await page.getByLabel('File name').fill('Red ball, moving')
  await page.getByRole('button', { name: 'Render video' }).click()
  await expect(page.getByText('Your video is ready')).toBeVisible({ timeout: 50_000 })
  await page.getByRole('link', { name: 'Main menu' }).click()
  await page.getByRole('link', { name: /Image to Vector/ }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 300
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#2040c0'
    ctx.fillRect(60, 60, 180, 180)
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByLabel('Add pictures').setInputFiles({ name: 'blue.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByTestId('summary')).toContainText('color', { timeout: 30_000 })
  await page.getByRole('link', { name: 'Main menu' }).click()
  await page.getByRole('link', { name: /Upload package/ }).click()

  const vector = page.getByRole('listitem', { name: 'blue' })
  const video = page.getByRole('listitem', { name: 'Red ball, moving' })
  await expect(vector).toContainText('Write a title.')
  await vector.getByLabel('Title').fill('Blue square, simple "flat" shape')
  await vector.getByLabel('Keywords').fill('blue, square, Blue, flat\nshape, simple, icon, alpha, geometric')
  await vector.getByLabel('Adobe Stock category').selectOption('Graphic Resources')
  await vector.getByLabel('Shutterstock category').selectOption('Signs/Symbols')
  await vector.getByLabel('Second category').selectOption('Objects')
  await expect(vector.getByRole('list', { name: 'To do' }).getByRole('listitem')).toHaveCount(0)
  await vector.getByRole('button', { name: 'Use keywords and categories for all' }).click()
  await expect(video).toContainText('This video is not transparent')
  await video.getByLabel('Title').fill('Red ball rolling')
  await video.getByLabel('Description').fill('A red ball rolls to the right')

  const { name, path } = await download(page, 'Download package (ZIP)')
  expect(name).toBe('upload.zip')
  const files = unzipSync(readFileSync(path))
  expect(Object.keys(files)).toEqual([
    ...['EPS/blue.eps', 'SVG/blue.svg', 'JPG/blue.jpg', 'Video/Red-ball-moving.mp4'],
    ...['adobe-stock.csv', 'shutterstock.csv'],
  ])
  const text = (file: string) => Buffer.from(files[file]).toString()
  const words = 'blue, square, flat, shape, simple, icon, alpha, geometric'
  expect(text('adobe-stock.csv')).toBe(
    '\uFEFFFilename,Title,Keywords,Category\r\n' +
      `blue.eps,"Blue square, simple ""flat"" shape","${words}",8\r\n` +
      `Red-ball-moving.mp4,Red ball rolling,"${words}",8\r\n`,
  )
  expect(text('shutterstock.csv')).toBe(
    '\uFEFFFilename,Description,Keywords,Categories,Editorial,Mature content,Illustration\r\n' +
      `blue.eps,"Blue square, simple ""flat"" shape","${words}","Signs/Symbols,Objects",no,no,yes\r\n` +
      `Red-ball-moving.mp4,A red ball rolls to the right,"${words}","Signs/Symbols,Objects",no,no,no\r\n`,
  )
  expect(text('Video/Red-ball-moving.mp4').slice(4, 8)).toBe('ftyp')
  expect([...files['JPG/blue.jpg'].slice(0, 2)]).toEqual([0xff, 0xd8])
})
