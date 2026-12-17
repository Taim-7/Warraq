import { writeFile } from 'node:fs/promises'
import { deflateSync, crc32 } from 'node:zlib'

// Raster counterparts to assets/warraq.svg: original geometric book and nib.
function inside(x, y, poly) {
  let result = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i],
      [c, d] = poly[j]
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) result = !result
  }
  return result
}
const pages = [
  [
    [11, 23],
    [19, 24],
    [26, 28],
    [30, 32],
    [30, 49],
    [23, 44],
    [17, 42],
    [11, 42],
  ],
  [
    [53, 23],
    [45, 24],
    [38, 28],
    [34, 32],
    [34, 49],
    [41, 44],
    [47, 42],
    [53, 42],
  ],
]
const lines = [
  [
    [15, 27],
    [27, 33],
    [27, 36],
    [15, 30],
  ],
  [
    [49, 27],
    [37, 33],
    [37, 36],
    [49, 30],
  ],
]
const nib = [
  [32, 8],
  [38, 16],
  [32, 24],
  [26, 16],
]
const tint = [22, 84, 73, 255],
  paper = [255, 246, 220, 255],
  gold = [229, 201, 144, 255],
  none = [0, 0, 0, 0]
function pixel(x, y) {
  if (Math.max(14 - x, 0, x - 50) ** 2 + Math.max(14 - y, 0, y - 50) ** 2 > 14 ** 2) return none
  if (inside(x, y, nib)) return gold
  if (lines.some((l) => inside(x, y, l))) return tint
  return pages.some((l) => inside(x, y, l)) ? paper : tint
}
function chunk(type, data) {
  const tag = Buffer.from(type),
    len = Buffer.alloc(4),
    end = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  end.writeUInt32BE(crc32(Buffer.concat([tag, data])))
  return Buffer.concat([len, tag, data, end])
}
function png(size) {
  const pixels = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const position = (size * 4 + 1) * y + 1 + x * 4
      const colors = [0, 0, 0, 0]
      for (const dx of [0.25, 0.75])
        for (const dy of [0.25, 0.75]) {
          const p = pixel(((x + dx) * 64) / size, ((y + dy) * 64) / size)
          for (let i = 0; i < 4; i++) colors[i] += p[i]
        }
      for (let i = 0; i < 4; i++) pixels[position + i] = Math.round(colors[i] / 4)
    }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size)
  head.writeUInt32BE(size, 4)
  head[8] = 8
  head[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
export async function iconFiles() {
  const sizes = [16, 32, 48, 256],
    images = sizes.map(png)
  const directory = Buffer.alloc(6 + 16 * sizes.length)
  directory.writeUInt16LE(1, 2)
  directory.writeUInt16LE(sizes.length, 4)
  let current = directory.length
  sizes.forEach((size, i) => {
    const at = 6 + 16 * i,
      bytes = images[i].length
    directory[at] = size === 256 ? 0 : size
    directory[at + 1] = directory[at]
    directory.writeUInt16LE(1, at + 4)
    directory.writeUInt16LE(32, at + 6)
    directory.writeUInt32LE(bytes, at + 8)
    directory.writeUInt32LE(current, at + 12)
    current += bytes
  })
  await writeFile('dist/app/icon.png', images.at(-1))
  await writeFile('dist/warraq.ico', Buffer.concat([directory, ...images]))
}
