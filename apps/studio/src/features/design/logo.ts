import { MAX_LOGO_CHARS } from '@bmslab/sdk/manifest'

/**
 * A logo the owner picked, read in the browser: a small copy for the app to show, and the
 * colours it is made of, strongest first, for the owner to choose a primary colour from.
 */
export async function readLogo(file: File): Promise<{ dataUrl: string; colours: string[] }> {
  const image = await createImageBitmap(file)
  let dataUrl = ''
  for (const size of [256, 192, 128]) {
    dataUrl = draw(image, size).toDataURL('image/webp', 0.9)
    // Browsers that cannot write WebP hand back a PNG instead, which is also allowed.
    if (dataUrl.length <= MAX_LOGO_CHARS) break
  }
  if (dataUrl.length > MAX_LOGO_CHARS) throw new Error('That picture is too detailed to use as a logo. Try a simpler one.')
  return { dataUrl, colours: coloursOf(draw(image, 48)) }
}

function draw(image: ImageBitmap, size: number): HTMLCanvasElement {
  const scale = Math.min(1, size / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase()

/** The picture's main colours. Background white, black and see-through parts are left out. */
function coloursOf(canvas: HTMLCanvasElement): string[] {
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  const bins = new Map<string, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!]
    if (a < 200 || Math.min(r, g, b) > 235 || Math.max(r, g, b) < 20) continue
    const key = `${r >> 5},${g >> 5},${b >> 5}`
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
    bins.set(key, { n: bin.n + 1, r: bin.r + r, g: bin.g + g, b: bin.b + b })
  }
  // Colourful shades count for more than greys of the same size, so a brand colour wins over its outline.
  const ranked = [...bins.values()]
    .map((bin) => {
      const [r, g, b] = [bin.r / bin.n, bin.g / bin.n, bin.b / bin.n].map(Math.round) as [number, number, number]
      const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / 255
      return { r, g, b, score: bin.n * (0.4 + saturation) }
    })
    .sort((x, y) => y.score - x.score)
  const picked: { r: number; g: number; b: number }[] = []
  for (const c of ranked) {
    if (picked.every((p) => Math.hypot(p.r - c.r, p.g - c.g, p.b - c.b) > 64)) picked.push(c)
    if (picked.length === 4) break
  }
  return picked.map((c) => hex(c.r, c.g, c.b))
}
