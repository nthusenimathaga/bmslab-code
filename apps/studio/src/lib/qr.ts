/**
 * A QR code for a short piece of text, such as an app's address. Byte mode, error correction
 * level M, versions 1 to 6 (up to 106 bytes), which is all an address needs.
 * Gives back the grid of modules, true for dark, or null when the text is too long.
 */

// For each version: every codeword it holds, how many error-correction codewords each block has, and how many blocks.
const versions = [
  { total: 26, ecc: 10, blocks: 1 },
  { total: 44, ecc: 16, blocks: 1 },
  { total: 70, ecc: 26, blocks: 1 },
  { total: 100, ecc: 18, blocks: 2 },
  { total: 134, ecc: 24, blocks: 2 },
  { total: 172, ecc: 16, blocks: 4 },
]

/** Multiply in the field QR codes use: GF(2^8) with x^8 + x^4 + x^3 + x^2 + 1. */
function multiply(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z
}

/** The Reed-Solomon error-correction codewords for one block. */
function errorCorrection(data: number[], length: number): number[] {
  const divisor = Array<number>(length).fill(0)
  divisor[length - 1] = 1
  let root = 1
  for (let i = 0; i < length; i++) {
    for (let j = 0; j < length; j++) {
      divisor[j] = multiply(divisor[j]!, root)
      if (j + 1 < length) divisor[j]! ^= divisor[j + 1]!
    }
    root = multiply(root, 2)
  }
  const result = Array<number>(length).fill(0)
  for (const byte of data) {
    const factor = byte ^ result.shift()!
    result.push(0)
    divisor.forEach((coefficient, i) => (result[i]! ^= multiply(coefficient, factor)))
  }
  return result
}

/** The text as codewords: its bytes, their count, padding, then error correction, block by block and interleaved. */
function codewords(bytes: Uint8Array, version: (typeof versions)[number]): number[] {
  const capacity = version.total - version.ecc * version.blocks
  const bits: number[] = []
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1)
  }
  push(0b0100, 4)
  push(bytes.length, 8)
  for (const byte of bytes) push(byte, 8)
  push(0, Math.min(4, capacity * 8 - bits.length))
  push(0, (8 - (bits.length % 8)) % 8)
  for (let pad = 0xec; bits.length < capacity * 8; pad ^= 0xec ^ 0x11) push(pad, 8)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0))

  const short = version.blocks - (version.total % version.blocks)
  const shortLength = Math.floor(version.total / version.blocks) - version.ecc
  const blocks: number[][] = []
  for (let i = 0, at = 0; i < version.blocks; i++) {
    const block = data.slice(at, at + shortLength + (i < short ? 0 : 1))
    at += block.length
    const ecc = errorCorrection(block, version.ecc)
    if (i < short) block.push(0)
    blocks.push([...block, ...ecc])
  }
  const out: number[] = []
  for (let i = 0; i < blocks[0]!.length; i++) {
    blocks.forEach((block, j) => {
      // A short block's padding byte is not part of the code.
      if (i !== shortLength || j >= short) out.push(block[i]!)
    })
  }
  return out
}

const masks: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

/** How hard a grid is to scan, by the standard's four rules. Lower is better. */
function penalty(grid: boolean[][]): number {
  const size = grid.length
  let score = 0
  const lines = [...grid, ...grid.map((_, x) => grid.map((row) => row[x]!))]
  for (const line of lines) {
    for (let i = 0, run = 1; i < size; i++, run++) {
      if (i + 1 === size || line[i + 1] !== line[i]) {
        if (run >= 5) score += run - 2
        run = 0
      }
    }
    const text = line.map((dark) => (dark ? '1' : '0')).join('')
    for (const pattern of ['10111010000', '00001011101']) {
      for (let at = text.indexOf(pattern); at !== -1; at = text.indexOf(pattern, at + 1)) score += 40
    }
  }
  let dark = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y]![x]) dark++
      if (x + 1 < size && y + 1 < size && grid[y]![x] === grid[y]![x + 1] && grid[y]![x] === grid[y + 1]![x] && grid[y]![x] === grid[y + 1]![x + 1]) score += 3
    }
  }
  return score + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10
}

export function qrCode(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text)
  const number = versions.findIndex((v) => bytes.length <= v.total - v.ecc * v.blocks - 2) + 1
  if (!number) return null
  const version = versions[number - 1]!
  const size = number * 4 + 17
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  // The modules that are part of the code's frame, which data and masks leave alone.
  const fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  const set = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    grid[y]![x] = dark
    fixed[y]![x] = true
  }

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0)
    set(i, 6, i % 2 === 0)
  }
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy))
        set(cx + dx, cy + dy, ring !== 2 && ring !== 4)
      }
    }
  }
  if (number > 1) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }

  /** The 15 bits that say which error correction and mask the code uses, written in their two places. */
  const format = (mask: number) => {
    let rest = mask
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537)
    const bits = ((mask << 10) | rest) ^ 0x5412
    const bit = (i: number) => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6))
    set(8, 8, bit(7))
    set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
    set(8, size - 8, true)
  }
  format(0)

  const data = codewords(bytes, version)
  let at = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step
        if (fixed[y]![x] || at >= data.length * 8) continue
        grid[y]![x] = ((data[at >>> 3]! >>> (7 - (at & 7))) & 1) === 1
        at++
      }
    }
  }

  const flip = (mask: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y]![x] && masks[mask]!(x, y)) grid[y]![x] = !grid[y]![x]
  }
  let best = 0
  let lowest = Infinity
  for (let mask = 0; mask < 8; mask++) {
    flip(mask)
    format(mask)
    const score = penalty(grid)
    if (score < lowest) [best, lowest] = [mask, score]
    flip(mask)
  }
  flip(best)
  format(best)
  return grid
}
