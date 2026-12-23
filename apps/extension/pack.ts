// Packs the extension into a .zip (stored, no compression) for the web to offer it:
// `bun apps/extension/pack.ts <out.zip>`. Plain zip, so no tool is needed to build it.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = import.meta.dir
const SKIP = new Set(['pack.ts', 'README.md'])

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (data: Uint8Array) => {
  let c = 0xffffffff
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const filesIn = (dir: string): string[] =>
  readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? filesIn(path) : SKIP.has(name) ? [] : [path]
    })

export const packExtension = (): Uint8Array => {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const path of filesIn(ROOT)) {
    const name = new TextEncoder().encode(relative(ROOT, path))
    const data = new Uint8Array(readFileSync(path))
    const crc = crc32(data)
    // Fixed date (1 Jan 2026): the same files give the same zip.
    const [time, date] = [0, ((2026 - 1980) << 9) | (1 << 5) | 1]

    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 10, true)
    local.setUint16(10, time, true)
    local.setUint16(12, date, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, name.length, true)
    locals.push(new Uint8Array(local.buffer), name, data)

    const central = new DataView(new ArrayBuffer(46))
    central.setUint32(0, 0x02014b50, true)
    central.setUint16(4, 20, true)
    central.setUint16(6, 10, true)
    central.setUint16(12, time, true)
    central.setUint16(14, date, true)
    central.setUint32(16, crc, true)
    central.setUint32(20, data.length, true)
    central.setUint32(24, data.length, true)
    central.setUint16(28, name.length, true)
    central.setUint32(42, offset, true)
    centrals.push(new Uint8Array(central.buffer), name)
    offset += 30 + name.length + data.length
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, centrals.length / 2, true)
  end.setUint16(10, centrals.length / 2, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)
  return new Uint8Array(Buffer.concat([...locals, ...centrals, new Uint8Array(end.buffer)]))
}

if (import.meta.main) {
  const out = process.argv[2]
  if (!out) throw new Error('Usage: bun pack.ts <out.zip>')
  writeFileSync(out, packExtension())
}
