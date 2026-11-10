import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { KitProvider, type FontName, type Theme } from '../src'
import '../src/styles.css'
import './gallery.css'
import { demos } from './demos'

const accents = ['#18181B', '#1D4ED8', '#0F766E', '#C2255C']
const radii = [0, 4, 8, 12]
const fonts: FontName[] = ['Inter', 'DM Sans', 'Manrope']

/** Every component on one page, with the three theme values to try, as on the design boards. */
function Gallery() {
  const [theme, setTheme] = useState<Theme>({ accent: '#18181B', radius: 8, font: 'Inter' })
  const [group, setGroup] = useState(() => location.hash.slice(1) || demos[0]!.id)
  // Follow the address, so a link to #data opens that page.
  useEffect(() => {
    const follow = () => setGroup(location.hash.slice(1) || demos[0]!.id)
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  const Demo = (demos.find((d) => d.id === group) ?? demos[0]!).component

  return (
    <KitProvider theme={theme}>
      <div className="g-bar">
        <strong>@app/ui</strong>
        {demos.map((d) => (
          <a
            key={d.id}
            href={`#${d.id}`}
            className={d.id === group ? 'g-on' : undefined}
          >
            {d.title}
          </a>
        ))}
        <span className="g-gap" />
        <select value={theme.accent} onChange={(e) => setTheme({ ...theme, accent: e.target.value })}>
          {accents.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <select value={theme.radius} onChange={(e) => setTheme({ ...theme, radius: Number(e.target.value) })}>
          {radii.map((r) => (
            <option key={r} value={r}>
              {r}px
            </option>
          ))}
        </select>
        <select value={theme.font} onChange={(e) => setTheme({ ...theme, font: e.target.value as FontName })}>
          {fonts.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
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
