/**
 * One-page PDFs written out by hand, with the two built-in Helvetica fonts, so they need no
 * library and print sharply at any size.
 */

// How wide Helvetica draws each character from space to ~, in thousandths of the font size.
const widths = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]

export const PAGE = { width: 595, height: 842 }

/** Only what the built-in font can draw. */
export const plain = (text: string) => text.replace(/\u00a0/g, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/·/g, '-').replace(/[^\x20-\x7e]/g, '')
export const widthOf = (text: string, size: number) => ([...text].reduce((sum, c) => sum + (widths[c.charCodeAt(0) - 32] ?? 556), 0) * size) / 1000

/** Text at a point, in the regular font (F1) or the bold one (F2). x is the left edge, or the right one when `right` is set. */
export function text(words: string, size: number, x: number, y: number, options: { bold?: boolean; grey?: number; right?: boolean } = {}): string {
  const drawn = plain(words)
  const left = options.right ? x - widthOf(drawn, size) : x
  return `${options.grey ?? 0} g BT /${options.bold ? 'F2' : 'F1'} ${size.toFixed(1)} Tf ${left.toFixed(1)} ${y} Td (${drawn.replace(/[\\()]/g, '\\$&')}) Tj ET`
}

/** An A4 page holding these drawing commands. */
export function pdfPage(draw: string[]): Blob {
  const content = draw.join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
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
