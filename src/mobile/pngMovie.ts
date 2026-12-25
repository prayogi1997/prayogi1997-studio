// Writes a QuickTime movie in which every frame is a PNG. That is the format with transparency
// that Shutterstock accepts, and browsers have no encoder for it.

const text = (value: string) => Uint8Array.from(value, (letter) => letter.charCodeAt(0))
const numbers = (bytes: 2 | 4, values: number[]) => {
  const data = new Uint8Array(values.length * bytes)
  const view = new DataView(data.buffer)
  values.forEach((value, i) =>
    bytes === 2 ? view.setUint16(i * 2, value) : view.setUint32(i * 4, value),
  )
  return data
}
const u16 = (...values: number[]) => numbers(2, values)
const u32 = (...values: number[]) => numbers(4, values)

function atom(type: string, ...parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 8)
  const data = new Uint8Array(size)
  data.set(u32(size))
  data.set(text(type), 4)
  let at = 8
  for (const part of parts) {
    data.set(part, at)
    at += part.length
  }
  return data
}

const FRAME_TICKS = 512
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)

export function makePngMovie(frames: Blob[], width: number, height: number, fps: number) {
  const timescale = fps * FRAME_TICKS
  const duration = frames.length * FRAME_TICKS
  const start = atom('ftyp', text('qt  '), u32(0x20050300), text('qt  '))
  const dataStart = start.length + 16
  const sizes = frames.map(({ size }) => size)
  const offsets: number[] = []
  let end = dataStart
  for (const size of sizes) {
    offsets.push(Math.floor(end / 2 ** 32), end % 2 ** 32)
    end += size
  }
  // The size has 64 bits, because long movies can be larger than 4 GB.
  const dataSize = end - start.length
  const dataHeader = new Uint8Array(16)
  dataHeader.set(u32(1))
  dataHeader.set(text('mdat'), 4)
  dataHeader.set(u32(Math.floor(dataSize / 2 ** 32), dataSize % 2 ** 32), 8)

  const format = atom(
    'png ',
    u16(0, 0, 0, 1), // reserved, and the first data reference
    u32(0, 0, 0, 512), // version, vendor, and quality over time and space
    u16(width, height),
    u32(0x480000, 0x480000, 0), // 72 dpi
    u16(1), // frames per sample
    new Uint8Array(32), // name of the encoder
    u16(32, 0xffff), // color with transparency, and no color table
  )
  const table = atom(
    'stbl',
    atom('stsd', u32(0, 1), format),
    atom('stts', u32(0, 1, frames.length, FRAME_TICKS)),
    atom('stsc', u32(0, 1, 1, 1, 1)),
    atom('stsz', u32(0, 0, frames.length), u32(...sizes)),
    atom('co64', u32(0, frames.length), u32(...offsets)),
  )
  const handler = (kind: string, type: string) =>
    atom('hdlr', u32(0), text(kind), text(type), u32(0, 0, 0), new Uint8Array(1))
  const media = atom(
    'mdia',
    atom('mdhd', u32(0, 0, 0, timescale, duration), u16(0, 0)),
    handler('mhlr', 'vide'),
    atom(
      'minf',
      atom('vmhd', u32(1), u16(0, 0, 0, 0)),
      handler('dhlr', 'url '),
      atom('dinf', atom('dref', u32(0, 1), atom('url ', u32(1)))),
      table,
    ),
  )
  const movie = atom(
    'moov',
    atom(
      'mvhd',
      ...[u32(0, 0, 0, timescale, duration, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX],
      ...[u32(0, 0, 0, 0, 0, 0), u32(2)],
    ),
    atom(
      'trak',
      atom(
        'tkhd',
        ...[u32(0xf, 0, 0, 1, 0, duration, 0, 0), u16(0, 0, 0, 0), MATRIX],
        u32(width * 65536, height * 65536),
      ),
      media,
    ),
  )
  return new Blob([start, dataHeader, ...frames, movie], { type: 'video/quicktime' })
}
