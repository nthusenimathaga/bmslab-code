import { once } from 'node:events'
import { createWriteStream } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'

/**
 * Writes a zip file to disk one entry at a time, so an export never has to fit in memory.
 * Plain zip: up to 65,535 entries and 4 GB, which an app's data stays well inside.
 */
export function zipWriter(path: string) {
  const out = createWriteStream(path)
  const entries: { name: Buffer; crc: number; size: number; packed: number; offset: number }[] = []
  let offset = 0
  // MS-DOS date and time, which is what a zip records.
  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()

  const write = async (chunk: Buffer) => {
    offset += chunk.length
    if (!out.write(chunk)) await once(out, 'drain')
  }

  /** The fields a file's own header and its line in the directory share. Bit 11 says the name is UTF-8. */
  const common = (entry: (typeof entries)[number]) => {
    const fields = Buffer.alloc(26)
    fields.writeUInt16LE(20, 0)
    fields.writeUInt16LE(0x0800, 2)
    fields.writeUInt16LE(8, 4)
    fields.writeUInt16LE(time, 6)
    fields.writeUInt16LE(date, 8)
    fields.writeUInt32LE(entry.crc, 10)
    fields.writeUInt32LE(entry.packed, 14)
    fields.writeUInt32LE(entry.size, 18)
    fields.writeUInt16LE(entry.name.length, 22)
    fields.writeUInt16LE(0, 24)
    return fields
  }

  return {
    async add(name: string, data: Buffer | string) {
      const body = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8')
      const packed = deflateRawSync(body)
      const entry = { name: Buffer.from(name, 'utf8'), crc: crc32(body), size: body.length, packed: packed.length, offset }
      if (entries.length >= 0xffff || offset + packed.length > 0xfff00000) throw new Error('The export is too large for one zip file')
      entries.push(entry)
      const signature = Buffer.alloc(4)
      signature.writeUInt32LE(0x04034b50)
      await write(Buffer.concat([signature, common(entry), entry.name, packed]))
    },

    /** Write the directory and close the file. Gives back the zip's size in bytes. */
    async close(): Promise<number> {
      const start = offset
      for (const entry of entries) {
        const head = Buffer.alloc(6)
        head.writeUInt32LE(0x02014b50, 0)
        head.writeUInt16LE(20, 4)
        // No comment, first disk, no attributes, then where the file's own header is.
        const tail = Buffer.alloc(14)
        tail.writeUInt32LE(entry.offset, 10)
        await write(Buffer.concat([head, common(entry), tail, entry.name]))
      }
      const end = Buffer.alloc(22)
      end.writeUInt32LE(0x06054b50, 0)
      end.writeUInt16LE(entries.length, 8)
      end.writeUInt16LE(entries.length, 10)
      end.writeUInt32LE(offset - start, 12)
      end.writeUInt32LE(start, 16)
      await write(end)
      out.end()
      await once(out, 'finish')
      return offset
    },
  }
}
