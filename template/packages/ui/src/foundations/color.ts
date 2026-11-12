/** Colour sums for the theme: contrast as WCAG defines it, and mixing toward white or black. */

type Rgb = [number, number, number]

function parse(hex: string): Rgb {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? '000000'
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb
}

function format(rgb: Rgb): string {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The contrast ratio of two colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** `amount` of the way from `from` to `to`, 0 to 1. */
export function mix(from: string, to: string, amount: number): string {
  const a = parse(from)
  const b = parse(to)
  return format(a.map((c, i) => c + (b[i]! - c) * amount) as Rgb)
}

/**
 * The colour, moved toward white or black only as far as it takes to reach `ratio` against
 * `background`. A colour that already reaches it comes back unchanged.
 */
export function readableOn(color: string, background: string, ratio: number): string {
  const toward = luminance(background) > 0.18 ? '#000000' : '#ffffff'
  for (let step = 0; step <= 20; step++) {
    const candidate = mix(color, toward, step / 20)
    if (contrast(candidate, background) >= ratio) return candidate
  }
  return toward
}

/** White text where it reads well on the colour, otherwise near-black. */
export function textOn(color: string): string {
  if (contrast('#ffffff', color) >= 4.5) return '#ffffff'
  return contrast('#0a0a0a', color) > contrast('#ffffff', color) ? '#0a0a0a' : '#ffffff'
}
