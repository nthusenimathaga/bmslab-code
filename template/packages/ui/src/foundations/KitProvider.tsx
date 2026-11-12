import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { readableOn, textOn } from './color'

/** The six looks an app can take. Minimal Modern is the base; the others are in ./styles. */
export const styleNames = ['minimal', 'brutalist', 'glass', 'soft', 'clay', 'editorial'] as const
export type StyleName = (typeof styleNames)[number]

/** Six font pairings: a heading font and a body font. Every font is self-hosted. */
export const fontPairings = {
  clean: { heading: "'Inter Variable'", body: "'Inter Variable'" },
  bold: { heading: "'Space Grotesk Variable'", body: "'Inter Variable'" },
  modern: { heading: "'Plus Jakarta Sans Variable'", body: "'Plus Jakarta Sans Variable'" },
  smooth: { heading: "'Manrope Variable'", body: "'Manrope Variable'" },
  friendly: { heading: "'Nunito Variable'", body: "'Nunito Variable'" },
  classic: { heading: "'Fraunces Variable'", body: "'DM Sans Variable'" },
} as const
export type FontPairing = keyof typeof fontPairings

export type ColorMode = 'light' | 'dark'

/**
 * An app's look, from the theme in manifest.json. The adjustments at the end are optional: left
 * out, the style's own value applies.
 */
export type Theme = {
  style: StyleName
  /** The primary colour as a hex value. Text on it and beside it is made readable automatically. */
  primary: string
  font: FontPairing
  /** How the app opens. Visitors can switch, and their choice is remembered on their device. */
  mode: ColorMode | 'system'
  /** A dark sidebar works in light mode too. */
  sidebar: 'light' | 'dark'
  /** Corner radius in pixels. */
  radius?: number
  /** Outline width in pixels. */
  border?: number
  borderColor?: 'soft' | 'strong' | 'primary'
  /** Shadow strength, 0 (none) to 3 (strong). */
  shadow?: number
  background?: 'plain' | 'gradient'
  /** The business logo as a data URL. The shells show it when a page passes no logo of its own. */
  logo?: string
}

/** The theme as apps wrote it before styles: three values. It still works, as Minimal Modern. */
export type LegacyTheme = { accent: string; radius: number; font: string }

export const defaultTheme: Theme = {
  style: 'minimal',
  primary: '#18181B',
  font: 'clean',
  mode: 'light',
  sidebar: 'light',
}

const legacyFonts: Record<string, FontPairing> = { Inter: 'clean', Manrope: 'smooth', 'DM Sans': 'modern' }

/** A theme as manifest.json holds it: either shape, with values not yet checked. */
export type ThemeInput = Theme | LegacyTheme | Record<string, unknown>

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback
const whole = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)

/** A theme in either shape, made whole: values that are missing or unknown fall back to the defaults. */
export function resolveTheme(input?: ThemeInput | null): Theme {
  if (!input) return defaultTheme
  const t = input as Record<string, unknown>
  const hex = (value: unknown) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : defaultTheme.primary)
  if ('accent' in t) {
    const radius = whole(t.radius)
    return { ...defaultTheme, primary: hex(t.accent), font: legacyFonts[String(t.font)] ?? 'clean', ...(radius != null && { radius }) }
  }
  const theme: Theme = {
    style: pick(t.style, styleNames, 'minimal'),
    primary: hex(t.primary),
    font: pick(t.font, Object.keys(fontPairings) as FontPairing[], 'clean'),
    mode: pick(t.mode, ['light', 'dark', 'system'] as const, 'light'),
    sidebar: pick(t.sidebar, ['light', 'dark'] as const, 'light'),
  }
  const radius = whole(t.radius)
  const border = whole(t.border)
  const shadow = whole(t.shadow)
  if (radius != null) theme.radius = radius
  if (border != null) theme.border = border
  if (shadow != null) theme.shadow = shadow
  if (t.borderColor != null) theme.borderColor = pick(t.borderColor, ['soft', 'strong', 'primary'] as const, 'soft')
  if (t.background != null) theme.background = pick(t.background, ['plain', 'gradient'] as const, 'plain')
  if (typeof t.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(t.logo)) theme.logo = t.logo
  return theme
}

/** The reference fills the primary colour is checked against: a light page and a dark one. */
const referenceBg: Record<ColorMode, string> = { light: '#ffffff', dark: '#18181b' }

const borderColors = {
  soft: 'var(--k-border-soft)',
  strong: 'var(--k-border-strong)',
  primary: 'var(--k-primary)',
} as const

/** The CSS values a theme sets on .kit in one mode. */
export function themeStyle(theme: Theme, mode: ColorMode): CSSProperties {
  const bg = referenceBg[mode]
  // On a dark page a dark primary is lifted until it stands out as a fill.
  const primary = mode === 'dark' ? readableOn(theme.primary, bg, 3) : theme.primary
  const fonts = fontPairings[theme.font] ?? fontPairings.clean
  const style: Record<string, string> = {
    '--k-primary': primary,
    '--k-primary-fg': textOn(primary),
    '--k-primary-text': readableOn(primary, bg, 4.5),
    '--k-font': fonts.body,
    '--k-font-heading': fonts.heading,
  }
  if (theme.radius != null) style['--k-radius'] = `${theme.radius}px`
  if (theme.border != null) style['--k-bw'] = `${theme.border}px`
  if (theme.borderColor) style['--k-border'] = borderColors[theme.borderColor]
  if (theme.shadow != null) style['--k-depth'] = String(theme.shadow)
  if (theme.background) style['--k-page'] = `var(--k-page-${theme.background})`
  return style as CSSProperties
}

/** The dashboard layouts. Below 768 pixels every one of them becomes a top bar with bottom tabs. */
export type LayoutName = 'sidebar' | 'topbar' | 'rail' | 'split'

/** What the kit needs from a link to another page of the app. */
export type LinkProps = {
  href: string
  className?: string
  'aria-current'?: 'page'
  'aria-label'?: string
  onClick?: () => void
  children?: ReactNode
}

const PlainLink = ({ href, children, ...rest }: LinkProps) => (
  <a href={href} {...rest}>
    {children}
  </a>
)

type ModeState = { mode: ColorMode; setMode: (mode: ColorMode) => void }

const LayoutContext = createContext<LayoutName>('sidebar')
const LinkContext = createContext<ComponentType<LinkProps>>(PlainLink)
const ThemeContext = createContext<Theme>(defaultTheme)
const ModeContext = createContext<ModeState>({ mode: 'light', setMode: () => {} })

/** The layout the app's manifest names. AppShell reads it, so every page follows one choice. */
export function useLayout(): LayoutName {
  return useContext(LayoutContext)
}

/** The app's theme, made whole. */
export function useKitTheme(): Theme {
  return useContext(ThemeContext)
}

/** Light or dark, as shown now, and a way to change it. */
export function useColorMode(): ModeState {
  return useContext(ModeContext)
}

/**
 * A link to another page of the app. Kit components use this for navigation, so the app's
 * router handles the click instead of the browser reloading the page.
 */
export function KitLink(props: LinkProps) {
  const Link = useContext(LinkContext)
  return <Link {...props} />
}

const modeKey = 'k-mode'

function storedMode(): ColorMode | null {
  try {
    const value = localStorage.getItem(modeKey)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

const darkQuery = '(prefers-color-scheme: dark)'

function subscribeToSystem(onChange: () => void) {
  if (typeof matchMedia !== 'function') return () => {}
  const query = matchMedia(darkQuery)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function systemIsDark() {
  return typeof matchMedia === 'function' && matchMedia(darkQuery).matches
}

export type KitProviderProps = {
  /** The theme from manifest.json, in either shape. */
  theme?: ThemeInput
  /** One of the four layout names; anything else falls back to the sidebar. */
  layout?: string
  /** The app router's link, adapted to LinkProps. Without it, links are plain anchors. */
  link?: ComponentType<LinkProps>
  /**
   * Shows this mode and ignores the visitor's remembered choice, for a preview. The mode switch
   * still works inside the preview but is not remembered.
   */
  mode?: ColorMode
  children: ReactNode
}

const layouts: readonly string[] = ['sidebar', 'topbar', 'rail', 'split'] satisfies LayoutName[]

/** Wraps the whole app once: gives every component its style, colours, fonts and mode, and names the layout. */
export function KitProvider({ theme: input, layout = 'sidebar', link = PlainLink, mode: forced, children }: KitProviderProps) {
  const theme = useMemo(() => resolveTheme(input), [input])
  const systemDark = useSyncExternalStore(subscribeToSystem, systemIsDark, () => false)
  // A forced mode starts fresh each time it changes; otherwise the visitor's remembered choice wins.
  const [chosen, setChosen] = useState<{ mode: ColorMode; for?: ColorMode } | null>(() => {
    const stored = forced ? null : storedMode()
    return stored ? { mode: stored } : null
  })
  const fallback: ColorMode = forced ?? (theme.mode === 'system' ? (systemDark ? 'dark' : 'light') : theme.mode)
  const mode = chosen && chosen.for === forced ? chosen.mode : fallback

  const setMode = useCallback(
    (next: ColorMode) => {
      setChosen({ mode: next, for: forced })
      if (forced) return
      try {
        localStorage.setItem(modeKey, next)
      } catch {
        // Private windows can refuse storage; the choice then lasts until the page reloads.
      }
    },
    [forced],
  )
  const modeState = useMemo(() => ({ mode, setMode }), [mode, setMode])

  return (
    <div
      className="kit"
      data-style={theme.style}
      data-mode={mode}
      data-sidebar={theme.sidebar}
      style={themeStyle(theme, mode)}
    >
      <ThemeContext.Provider value={theme}>
        <ModeContext.Provider value={modeState}>
          <LayoutContext.Provider value={layouts.includes(layout) ? (layout as LayoutName) : 'sidebar'}>
            <LinkContext.Provider value={link}>{children}</LinkContext.Provider>
          </LayoutContext.Provider>
        </ModeContext.Provider>
      </ThemeContext.Provider>
    </div>
  )
}
