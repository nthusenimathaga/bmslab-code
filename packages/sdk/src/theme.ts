import { z } from 'zod'

/**
 * An app's look: one of six styles, a primary colour, a font pairing, light or dark, and a few
 * adjustments the owner can make within the style's limits. The kit (@app/ui) draws it.
 */

export const styleNames = ['minimal', 'brutalist', 'glass', 'soft', 'clay', 'editorial'] as const
export type StyleName = (typeof styleNames)[number]

export const fontPairings = ['clean', 'bold', 'modern', 'smooth', 'friendly', 'classic'] as const
export type FontPairing = (typeof fontPairings)[number]

export const borderColors = ['soft', 'strong', 'primary'] as const
export type BorderColor = (typeof borderColors)[number]

export const backgrounds = ['plain', 'gradient'] as const
export type Background = (typeof backgrounds)[number]

type Range = readonly [min: number, max: number]

export type StyleRule = {
  /** The name the owner sees. */
  label: string
  /** The font pairing shown as Suggested. */
  font: FontPairing
  radius: Range
  border: Range
  shadow: Range
  borderColors: readonly BorderColor[]
  /** What the style uses when the owner adjusts nothing. The kit's CSS starts from the same values. */
  defaults: { radius: number; border: number; shadow: number; borderColor: BorderColor; background: Background }
}

/** Each style's suggested fonts, its own values, and how far the owner may move them. */
export const styleRules: Record<StyleName, StyleRule> = {
  minimal: {
    label: 'Minimal Modern',
    font: 'clean',
    radius: [0, 16],
    border: [0, 2],
    shadow: [0, 3],
    borderColors: ['soft', 'strong', 'primary'],
    defaults: { radius: 8, border: 1, shadow: 0, borderColor: 'soft', background: 'plain' },
  },
  brutalist: {
    label: 'Neo Brutalist',
    font: 'bold',
    radius: [0, 12],
    border: [2, 4],
    shadow: [1, 3],
    borderColors: ['strong', 'primary'],
    defaults: { radius: 4, border: 2, shadow: 2, borderColor: 'strong', background: 'plain' },
  },
  glass: {
    label: 'Liquid Glass',
    font: 'modern',
    radius: [8, 28],
    border: [0, 1],
    shadow: [0, 3],
    borderColors: ['soft', 'strong'],
    defaults: { radius: 16, border: 1, shadow: 1, borderColor: 'soft', background: 'gradient' },
  },
  soft: {
    label: 'Soft UI',
    font: 'smooth',
    radius: [8, 28],
    border: [0, 1],
    shadow: [1, 3],
    borderColors: ['soft', 'strong'],
    defaults: { radius: 16, border: 0, shadow: 2, borderColor: 'soft', background: 'plain' },
  },
  clay: {
    label: 'Claymorphism',
    font: 'friendly',
    radius: [16, 32],
    border: [0, 2],
    shadow: [1, 3],
    borderColors: ['soft', 'primary'],
    defaults: { radius: 24, border: 0, shadow: 2, borderColor: 'soft', background: 'plain' },
  },
  editorial: {
    label: 'Editorial',
    font: 'classic',
    radius: [0, 4],
    border: [1, 2],
    shadow: [0, 1],
    borderColors: ['soft', 'strong'],
    defaults: { radius: 0, border: 1, shadow: 0, borderColor: 'strong', background: 'plain' },
  },
}

/** The fonts of each pairing, heading then body. The kit self-hosts them all. */
export const pairingFonts: Record<FontPairing, { label: string; heading: string; body: string }> = {
  clean: { label: 'Clean', heading: 'Inter', body: 'Inter' },
  bold: { label: 'Bold', heading: 'Space Grotesk', body: 'Inter' },
  modern: { label: 'Modern', heading: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans' },
  smooth: { label: 'Smooth', heading: 'Manrope', body: 'Manrope' },
  friendly: { label: 'Friendly', heading: 'Nunito', body: 'Nunito' },
  classic: { label: 'Classic', heading: 'Fraunces', body: 'DM Sans' },
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * The primary colour darkened only as far as it takes to carry white text and to read on a light
 * page (contrast 4.5), for pages drawn outside the kit.
 */
export function darkEnoughForWhite(hex: string): string {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  for (let step = 0; step <= 20; step++) {
    const out = `#${rgb.map((c) => Math.round(c * (1 - step / 20)).toString(16).padStart(2, '0')).join('')}`
    if (1.05 / (luminance(out) + 0.05) >= 4.5) return out
  }
  return '#000000'
}

const legacyFonts: Record<string, FontPairing> = { Inter: 'clean', Manrope: 'smooth', 'DM Sans': 'modern' }

/** Apps made before styles wrote { accent, radius, font }. That reads as Minimal Modern. */
function upgrade(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('accent' in input)) return input
  const old = input as { accent?: unknown; radius?: unknown; font?: unknown }
  return {
    style: 'minimal',
    primary: old.accent,
    font: legacyFonts[String(old.font)] ?? 'clean',
    mode: 'light',
    sidebar: 'light',
    ...(typeof old.radius === 'number' ? { radius: old.radius } : {}),
  }
}

const whole = z.number().int()

/** About 75 KB of picture once decoded: plenty for a logo drawn at 256 pixels. */
export const MAX_LOGO_CHARS = 100_000

export const themeSchema = z.preprocess(
  upgrade,
  z
    .strictObject({
      style: z.enum(styleNames),
      /** Any colour works: the kit picks readable text for it. */
      primary: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #0F766E'),
      font: z.enum(fontPairings),
      /** How the app opens. Visitors can switch between light and dark. */
      mode: z.enum(['light', 'dark', 'system']).default('light'),
      sidebar: z.enum(['light', 'dark']).default('light'),
      /** Corner radius in pixels. This and the adjustments after it are optional: left out, the style's own value applies. */
      radius: whole.optional(),
      /** Outline width in pixels. */
      border: whole.optional(),
      borderColor: z.enum(borderColors).optional(),
      /** Shadow strength: 0 none, 1 soft, 2 medium, 3 strong. */
      shadow: whole.optional(),
      background: z.enum(backgrounds).optional(),
      /** The business logo, made small by the studio: a PNG, JPEG or WebP data URL. The kit shows it in the app's bars. */
      logo: z
        .string()
        .max(MAX_LOGO_CHARS, 'The logo is too big. Use a smaller picture.')
        .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'The logo must be a PNG, JPEG or WebP picture')
        .optional(),
    })
    .superRefine((theme, ctx) => {
      const rule = styleRules[theme.style]
      const ranges = { radius: ['Corners', rule.radius], border: ['Borders', rule.border], shadow: ['Shadows', rule.shadow] } as const
      for (const [key, [word, [min, max]]] of Object.entries(ranges)) {
        const value = theme[key as keyof typeof ranges]
        if (value != null && (value < min || value > max)) {
          ctx.addIssue({ code: 'custom', path: [key], message: `${word} for ${rule.label} go from ${min} to ${max}` })
        }
      }
      if (theme.borderColor && !rule.borderColors.includes(theme.borderColor)) {
        ctx.addIssue({
          code: 'custom',
          path: ['borderColor'],
          message: `${rule.label} borders can be ${rule.borderColors.join(' or ')}`,
        })
      }
    }),
)

export type Theme = z.infer<typeof themeSchema>
