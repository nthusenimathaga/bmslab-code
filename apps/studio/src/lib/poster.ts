/**
 * A one-page A4 poster for the front desk: the business's name, a QR code that opens the
 * app, and its address. Written out as a PDF by hand, with one built-in font, so it needs
 * no library and prints sharply at any size.
 */

// How wide Helvetica draws each character from space to ~, in thousandths of the font size.
const widths = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]

/** Only what the built-in font can draw. */
const plain = (text: string) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7e]/g, '')
const widthOf = (text: string, size: number) => ([...text].reduce((sum, c) => sum + (widths[c.charCodeAt(0) - 32] ?? 556), 0) * size) / 1000

export function posterPdf(poster: { name: string; address: string; code: boolean[][] }): Blob {
  const [pageWidth, pageHeight] = [595, 842]
  const draw: string[] = []
  /** One centred line, shrunk to fit the page if it is long. */
  const line = (words: string, wanted: number, y: number, grey = 0) => {
    const text = plain(words)
    const size = Math.min(wanted, (wanted * (pageWidth - 96)) / Math.max(1, widthOf(text, wanted)))
    const x = (pageWidth - widthOf(text, size)) / 2
    draw.push(`${grey} g BT /F1 ${size.toFixed(1)} Tf ${x.toFixed(1)} ${y} Td (${text.replace(/[\\()]/g, '\\$&')}) Tj ET`)
  }

  line(poster.name, 40, 690)
  line('Scan to open on your phone', 20, 640, 0.35)
  // The code, with the quiet border around it that scanners need.
  const side = 330
  const module = side / (poster.code.length + 8)
  const left = (pageWidth - side) / 2 + 4 * module
  const top = 590 - 4 * module
  draw.push('0 g')
  poster.code.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) draw.push(`${(left + x * module).toFixed(2)} ${(top - (y + 1) * module).toFixed(2)} ${(module + 0.05).toFixed(2)} ${(module + 0.05).toFixed(2)} re f`)
    }),
  )
  line(poster.address, 22, 215)
  line('Hosted by BMS Lab', 10, 60, 0.5)

  const content = draw.join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const offset = pdf.length
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new Blob([pdf], { type: 'application/pdf' })
}
