import { PAGE, pdfPage, plain, text, widthOf } from './pdf'

/**
 * A one-page A4 poster for the front desk: the business's name, a QR code that opens the
 * app, and its address.
 */
export function posterPdf(poster: { name: string; address: string; code: boolean[][] }): Blob {
  const draw: string[] = []
  /** One centred line, shrunk to fit the page if it is long. */
  const line = (words: string, wanted: number, y: number, grey = 0) => {
    const size = Math.min(wanted, (wanted * (PAGE.width - 96)) / Math.max(1, widthOf(plain(words), wanted)))
    draw.push(text(words, size, (PAGE.width - widthOf(plain(words), size)) / 2, y, { grey }))
  }

  line(poster.name, 40, 690)
  line('Scan to open on your phone', 20, 640, 0.35)
  // The code, with the quiet border around it that scanners need.
  const side = 330
  const module = side / (poster.code.length + 8)
  const left = (PAGE.width - side) / 2 + 4 * module
  const top = 590 - 4 * module
  draw.push('0 g')
  poster.code.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) draw.push(`${(left + x * module).toFixed(2)} ${(top - (y + 1) * module).toFixed(2)} ${(module + 0.05).toFixed(2)} ${(module + 0.05).toFixed(2)} re f`)
    }),
  )
  line(poster.address, 22, 215)
  line('Hosted by BMS Lab', 10, 60, 0.5)
  return pdfPage(draw)
}
