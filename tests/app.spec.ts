import { expect, test } from '@playwright/test'
import { openWith, preview, showFrame, speechBubble } from './helpers.ts'

test('typing code shows it in the preview and survives a reload', async ({ page }) => {
  await page.goto('/#/motion')
  await expect(page.getByText('Nothing to preview yet')).toBeVisible()
  await page.locator('.monaco-editor').first().click()
  await page.keyboard.type('<h1>Halo</h1>')
  await expect(preview(page).locator('h1')).toHaveText('Halo')
  await page.reload()
  await expect(preview(page).locator('h1')).toHaveText('Halo')
})

test('clear can be undone', async ({ page }) => {
  await openWith(page, '<h1>Halo</h1>')
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(page.getByText('Nothing to preview yet')).toBeVisible()
  await page.getByRole('button', { name: 'Undo clear' }).click()
  await expect(preview(page).locator('h1')).toHaveText('Halo')
  await expect(page.locator('.view-lines').first()).toContainText('Halo')
})

test('a draw() script shows exactly the requested frame', async ({ page }) => {
  await openWith(page, speechBubble)
  await expect(preview(page).locator('svg text')).toHaveCount(2)
  await showFrame(page, 75)
  const expected = await page.evaluate((code) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    new Function(`${code};return draw`)()(svg, 1920, 1080, 75, 75 / 300)
    return svg.innerHTML
  }, speechBubble)
  await expect.poll(() => preview(page).locator('svg').innerHTML()).toBe(expected)
})

test('a canvas draw(ctx, time, w, h) script gets seconds and a clean canvas', async ({ page }) => {
  await openWith(
    page,
    'const draw = (ctx, time, w = 1, h = 1) => { document.title = [time, w, h].join(); ctx.fillStyle = "red"; ctx.fillRect(time * 100, 0, 50, 50) }',
  )
  const canvas = preview(page).locator('canvas')
  await expect(canvas).toHaveCount(1)
  await showFrame(page, 60)
  const read = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const red = (x: number) => element.getContext('2d')!.getImageData(x, 10, 1, 1).data[3]
      return [document.title, red(10), red(210)].join(' ')
    })
  await expect.poll(read).toBe('2,1920,1080 0 255')
  await showFrame(page, 0)
  await expect.poll(read).toBe('0,1920,1080 255 0')
})

test('a page that draws on its own canvas is left alone', async ({ page }) => {
  await openWith(
    page,
    '<canvas id="c"></canvas><script>let n=0;function draw(ctx,t,w,h){n++;document.title=n}draw(c.getContext("2d"),0,1,1)</script>',
  )
  await showFrame(page, 60)
  await expect(preview(page).locator('canvas')).toHaveCount(1)
  expect(await preview(page).locator('canvas').evaluate(() => document.title)).toBe('1')
})

test('CSS animations follow the playhead in both directions', async ({ page }) => {
  await openWith(
    page,
    '<style>@keyframes m{to{margin-left:400px}}</style><div id="a" style="animation:m 4s linear">x</div>',
  )
  const box = preview(page).locator('#a')
  await expect(box).toBeVisible()
  await showFrame(page, 90)
  await expect(box).toHaveCSS('margin-left', '300px')
  await showFrame(page, 30)
  await expect(box).toHaveCSS('margin-left', '100px')
})

test('JavaScript animations repeat identically after going back', async ({ page }) => {
  await openWith(
    page,
    '<p id="o"></p><script>let n=0;const r=Math.random();(function f(t){n++;o.textContent=n+" "+Math.round(t)+" "+r;requestAnimationFrame(f)})(0)</script>',
  )
  const output = preview(page).locator('#o')
  await expect(output).not.toBeEmpty()
  await showFrame(page, 150)
  await expect(output).toHaveText(/ 5000 /)
  const first = await output.textContent()
  await showFrame(page, 30)
  await expect(output).toHaveText(/ 1000 /)
  await showFrame(page, 150)
  await expect(output).toHaveText(first!)
})

test('playback repeats until loop is turned off', async ({ page }) => {
  await openWith(page, speechBubble, { duration: 1 })
  const loop = page.getByRole('button', { name: 'Loop' })
  await expect(loop).toHaveAttribute('aria-pressed', 'true')
  await page.waitForTimeout(2500)
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await loop.click()
  await expect(page.getByTestId('time')).toHaveText('00:01 / 00:01')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
})

test('custom durations stay within 1 to 300 seconds', async ({ page }) => {
  await page.goto('/#/motion')
  const field = page.getByLabel(/Custom duration/)
  for (const [typed, result] of [['47', '47'], ['999', '300'], ['0', '1']]) {
    await field.fill(typed)
    await field.press('Enter')
    await expect(field).toHaveValue(result)
  }
})

test('transparent videos are always MOV', async ({ page }) => {
  await page.goto('/#/motion')
  await page.getByRole('radio', { name: 'Transparent' }).click()
  await expect(page.getByRole('radio', { name: 'MOV' })).toBeChecked()
  await page.getByRole('radio', { name: 'MP4' }).click()
  await expect(page.getByRole('radio', { name: 'Solid' })).toBeChecked()
})

test('videos saved as WebM by an older version become MOV', async ({ page }) => {
  await openWith(page, '<h1>Halo</h1>', { background: 'transparent', format: 'webm' as 'mov' })
  await expect(page.getByRole('radio', { name: 'MOV' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Transparent' })).toBeChecked()
})

test('errors in the code are shown, and the code cannot reach the app', async ({ page }) => {
  await openWith(page, '<script>localStorage.x = 1</script>')
  await expect(page.getByText('Error in your code')).toContainText('localStorage')
})

test('fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await openWith(page, speechBubble)
  await expect(page.locator('.monaco-editor').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('the menu opens the tutorial, with all its pictures', async ({ page }) => {
  await page.goto('/')
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Tutorial' }).click()
  const tutorial = await popup
  await tutorial.waitForLoadState()
  await expect(tutorial.getByRole('heading', { level: 1 })).toContainText('Tutorial')
  const broken = await tutorial.evaluate(() => [...document.images].filter((image) => !image.naturalWidth).map((image) => image.src))
  expect(broken).toEqual([])
  expect(await tutorial.locator('img').count()).toBeGreaterThan(15)
})
