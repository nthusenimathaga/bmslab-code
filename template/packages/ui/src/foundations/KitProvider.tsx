import { createContext, useContext, type ComponentType, type CSSProperties, type ReactNode } from 'react'

export const fontFamilies = {
  Inter: "'Inter Variable'",
  'DM Sans': "'DM Sans Variable'",
  Manrope: "'Manrope Variable'",
} as const

export type FontName = keyof typeof fontFamilies

/** The three values an app sets. They come from the theme in manifest.json. */
export type Theme = {
  /** Accent colour as a hex value, dark enough to carry white text. */
  accent: string
  /** Corner radius in pixels. */
  radius: number
  /** Inter, DM Sans or Manrope. */
  font: string
}

/** The dashboard layouts. Below 768 pixels every one of them becomes a top bar with bottom tabs. */
export type LayoutName = 'sidebar' | 'topbar' | 'rail' | 'split'

export const defaultTheme: Theme = { accent: '#18181B', radius: 8, font: 'Inter' }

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

const LayoutContext = createContext<LayoutName>('sidebar')
const LinkContext = createContext<ComponentType<LinkProps>>(PlainLink)

/** The layout the app's manifest names. AppShell reads it, so every page follows one choice. */
export function useLayout(): LayoutName {
  return useContext(LayoutContext)
}

/**
 * A link to another page of the app. Kit components use this for navigation, so the app's
 * router handles the click instead of the browser reloading the page.
 */
export function KitLink(props: LinkProps) {
  const Link = useContext(LinkContext)
  return <Link {...props} />
}

export type KitProviderProps = {
  theme?: Theme
  /** One of the four layout names; anything else falls back to the sidebar. */
  layout?: string
  /** The app router's link, adapted to LinkProps. Without it, links are plain anchors. */
  link?: ComponentType<LinkProps>
  children: ReactNode
}

const layouts: readonly string[] = ['sidebar', 'topbar', 'rail', 'split'] satisfies LayoutName[]

/** Wraps the whole app once: gives every component its colours, corners and font, and names the layout. */
export function KitProvider({ theme = defaultTheme, layout = 'sidebar', link = PlainLink, children }: KitProviderProps) {
  const style = {
    '--k-primary': theme.accent,
    '--k-radius': `${theme.radius}px`,
    '--k-font': fontFamilies[theme.font as FontName] ?? fontFamilies.Inter,
  } as CSSProperties
  return (
    <div className="kit" style={style}>
      <LayoutContext.Provider value={layouts.includes(layout) ? (layout as LayoutName) : 'sidebar'}>
        <LinkContext.Provider value={link}>{children}</LinkContext.Provider>
      </LayoutContext.Provider>
    </div>
  )
}
