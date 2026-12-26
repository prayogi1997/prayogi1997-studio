// Puts files into a ZIP without compressing them: videos would not get smaller. The files are not
// copied into memory, so a large video fits on a small device.

export interface ZipEntry {
  name: string
  content: Blob
}

/** Larger archives need another format, which not every program opens. */
const MAX_SIZE = 0xffffffff

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})

/** The checksum that every file in a ZIP has. */
async function getChecksum(content: Blob) {
  let crc = -1
  const reader = content.stream().getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return ~crc >>> 0
    for (let i = 0; i < value.length; i++) crc = TABLE[(crc ^ value[i]) & 255] ^ (crc >>> 8)
  }
}

export async function zipBlobs(entries: ZipEntry[]) {
  const total = entries.reduce((sum, { name, content }) => sum + content.size + 2 * (name.length * 3 + 64), 0)
  if (total > MAX_SIZE) throw new Error('These files are larger than 4 GB together. Make two packages.')

  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts: BlobPart[] = []
  const directory: BlobPart[] = []
  let [offset, directorySize] = [0, 0]

  for (const { name, content } of entries) {
    const fileName = new TextEncoder().encode(name)
    const crc = await getChecksum(content)
    /** The part that is the same in front of the file and in the list at the end. */
    const describe = (view: DataView, at: number) => {
      view.setUint16(at, 20, true) // version
      view.setUint16(at + 2, 0x0800, true) // names are UTF-8
      view.setUint16(at + 6, time, true)
      view.setUint16(at + 8, date, true)
      view.setUint32(at + 10, crc, true)
      view.setUint32(at + 14, content.size, true)
      view.setUint32(at + 18, content.size, true)
      view.setUint16(at + 22, fileName.length, true)
    }
    const header = new DataView(new ArrayBuffer(30))
    header.setUint32(0, 0x04034b50, true)
    describe(header, 4)
    parts.push(header.buffer as ArrayBuffer, fileName, content)

    const record = new DataView(new ArrayBuffer(46))
    record.setUint32(0, 0x02014b50, true)
    record.setUint16(4, 20, true)
    describe(record, 6)
    record.setUint32(42, offset, true)
    directory.push(record.buffer as ArrayBuffer, fileName)

    offset += 30 + fileName.length + content.size
    directorySize += 46 + fileName.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, directorySize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end.buffer as ArrayBuffer], { type: 'application/zip' })
}
