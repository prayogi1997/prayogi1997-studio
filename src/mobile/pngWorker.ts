// Makes PNG files away from the page, because browsers slow that down on pages in the background.
export interface PngRequest {
  bitmap: ImageBitmap
  width: number
  height: number
}
export type PngResponse = { file: Blob } | { error: string }

const scope = self as unknown as {
  onmessage: (event: MessageEvent<PngRequest>) => void
  postMessage: (message: PngResponse) => void
}
let canvas: OffscreenCanvas | undefined

// Answers in the order of the requests, also while several are being made.
let last: Promise<unknown> = Promise.resolve()
scope.onmessage = ({ data }) => {
  last = last.then(() => makePng(data)).then(
    (file) => scope.postMessage({ file }),
    (error) => scope.postMessage({ error: String(error?.message ?? error) }),
  )
}

function makePng({ bitmap, width, height }: PngRequest) {
  canvas ??= new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  context.clearRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return canvas.convertToBlob({ type: 'image/png' })
}
