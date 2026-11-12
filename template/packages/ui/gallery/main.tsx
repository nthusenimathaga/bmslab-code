import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { KitProvider, fontPairings, styleNames, useColorMode, type FontPairing, type StyleName, type Theme } from '../src'
import '../src/styles.css'
import './gallery.css'
import { demos } from './demos'

const primaries = ['#18181B', '#1D4ED8', '#0F766E', '#C2255C', '#FF90E8', '#FACC15']

type Adjust = 'radius' | 'border' | 'borderColor' | 'shadow' | 'background'
const adjustments: { key: Adjust; label: string; values: (string | number)[] }[] = [
  { key: 'radius', label: 'Corners', values: [0, 4, 8, 16, 24, 32] },
  { key: 'border', label: 'Border', values: [0, 1, 2, 3, 4] },
  { key: 'borderColor', label: 'Border colour', values: ['soft', 'strong', 'primary'] },
  { key: 'shadow', label: 'Shadow', values: [0, 1, 2, 3] },
  { key: 'background', label: 'Background', values: ['plain', 'gradient'] },
]

function ModeSelect() {
  const { mode, setMode } = useColorMode()
  return (
    <select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value as 'light' | 'dark')}>
      <option>light</option>
      <option>dark</option>
    </select>
  )
}

/** Every component on one page, with the theme to try: style, colour, fonts, mode and adjustments. */
function Gallery() {
  const [theme, setTheme] = useState<Theme>({
    style: 'minimal',
    primary: '#18181B',
    font: 'clean',
    mode: 'light',
    sidebar: 'light',
  })
  const [group, setGroup] = useState(() => location.hash.slice(1) || demos[0]!.id)
  // Follow the address, so a link to #data opens that page.
  useEffect(() => {
    const follow = () => setGroup(location.hash.slice(1) || demos[0]!.id)
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  const Demo = (demos.find((d) => d.id === group) ?? demos[0]!).component

  function adjust(key: Adjust, value: string) {
    const next = { ...theme }
    if (value === '') delete next[key]
    else Object.assign(next, { [key]: /^\d+$/.test(value) ? Number(value) : value })
    setTheme(next)
  }

  return (
    <KitProvider theme={theme}>
      <div className="g-bar">
        <strong>@app/ui</strong>
        {demos.map((d) => (
          <a key={d.id} href={`#${d.id}`} className={d.id === group ? 'g-on' : undefined}>
            {d.title}
          </a>
        ))}
      </div>
      <div className="g-bar g-bar--theme">
        <select aria-label="Style" value={theme.style} onChange={(e) => setTheme({ ...theme, style: e.target.value as StyleName })}>
          {styleNames.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select aria-label="Primary colour" value={theme.primary} onChange={(e) => setTheme({ ...theme, primary: e.target.value })}>
          {primaries.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select aria-label="Fonts" value={theme.font} onChange={(e) => setTheme({ ...theme, font: e.target.value as FontPairing })}>
          {Object.keys(fontPairings).map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <ModeSelect />
        <select
          aria-label="Sidebar"
          value={theme.sidebar}
          onChange={(e) => setTheme({ ...theme, sidebar: e.target.value as 'light' | 'dark' })}
        >
          <option value="light">light sidebar</option>
          <option value="dark">dark sidebar</option>
        </select>
        {adjustments.map((a) => (
          <select key={a.key} aria-label={a.label} value={theme[a.key] ?? ''} onChange={(e) => adjust(a.key, e.target.value)}>
            <option value="">{a.label}: style</option>
            {a.values.map((v) => (
              <option key={v} value={v}>
                {a.label}: {v}
              </option>
            ))}
          </select>
        ))}
      </div>
      <main className="g-doc">
        <Demo />
      </main>
    </KitProvider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
)
