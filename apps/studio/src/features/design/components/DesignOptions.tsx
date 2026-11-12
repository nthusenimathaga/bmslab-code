import { Badge, Card, KitProvider, fontPairings } from '@app/ui'
import { pairingFonts, styleNames, styleRules, type FontPairing, type StyleName, type Theme } from '@bmslab/sdk/manifest'
import { useState, type ReactNode } from 'react'
import { Icon } from '../../../components/Icon'
import { readLogo } from '../logo'

/** What each style is like, shown when the owner points at its card. */
const styleWords: Record<StyleName, string> = {
  minimal: 'Clean and quiet, with thin lines and lots of space.',
  brutalist: 'Bold outlines, hard shadows and strong colour.',
  glass: 'See-through panels over a soft, colourful glow.',
  soft: 'Gentle raised shapes in one calm colour.',
  clay: 'Round, puffy and playful, like soft clay.',
  editorial: 'Paper tones and elegant headings, like a magazine.',
}

const swatches = ['#18181B', '#1D4ED8', '#0F766E', '#15803D', '#7C3AED', '#C2255C', '#EA580C', '#FF90E8', '#FACC15']

const shadowWords = ['None', 'Soft', 'Medium', 'Strong']
const borderColourWords = { soft: 'Light', strong: 'Dark', primary: 'Brand' } as const

const adjustments = ['radius', 'border', 'borderColor', 'shadow', 'background'] as const

type Props = { theme: Theme; mode: 'light' | 'dark'; disabled: boolean; onChange: (theme: Theme) => void }

/** The Design card's choices: style, colour, font, light or dark, and fine-tuning. */
export function DesignOptions({ theme, mode, disabled, onChange }: Props) {
  const rule = styleRules[theme.style]
  const set = (more: Partial<Theme>) => onChange({ ...theme, ...more })
  const [logoColours, setLogoColours] = useState<string[]>([])
  const [logoProblem, setLogoProblem] = useState<string | null>(null)

  // A new style starts from its own values and its suggested font.
  const pickStyle = (style: StyleName) => {
    const next: Theme = { ...theme, style, font: styleRules[style].font }
    for (const key of adjustments) delete next[key]
    onChange(next)
  }

  const resetAdjustments = () => {
    const next = { ...theme }
    for (const key of adjustments) delete next[key]
    onChange(next)
  }

  const upload = async (file: File | undefined) => {
    if (!file) return
    setLogoProblem(null)
    try {
      const { dataUrl, colours } = await readLogo(file)
      setLogoColours(colours)
      set({ logo: dataUrl, ...(colours[0] && { primary: colours[0] }) })
    } catch (err) {
      setLogoProblem((err as Error).message || 'That picture could not be read. Try a PNG or JPEG.')
    }
  }

  const value = <K extends (typeof adjustments)[number]>(key: K) => theme[key] ?? rule.defaults[key]
  const adjusted = adjustments.some((key) => theme[key] !== undefined)

  return (
    <fieldset className="dz-options" disabled={disabled}>
      <Group title="Style">
        <div className="dz-styles">
          {styleNames.map((style) => (
            <label key={style} className="dz-style" title={styleWords[style]}>
              <input type="radio" name="dz-style" className="sr" checked={theme.style === style} onChange={() => pickStyle(style)} />
              <span className="dz-style-look" aria-hidden="true">
                <KitProvider theme={{ ...theme, style, font: styleRules[style].font, radius: undefined, border: undefined, borderColor: undefined, shadow: undefined, background: undefined }} mode={mode}>
                  <span className="dz-mini">
                    <Card>
                      <span className="k-h3">Aa</span>
                      <span className="dz-mini-row">
                        <span className="k-btn k-btn--primary k-btn--sm">Book</span>
                        <Badge tone="success">Paid</Badge>
                      </span>
                    </Card>
                  </span>
                </KitProvider>
              </span>
              <span className="dz-style-name">
                {styleRules[style].label}
                {theme.style === style && <Icon name="check" size={14} stroke={2.4} />}
              </span>
            </label>
          ))}
        </div>
      </Group>

      <Group title="Colour">
        <div className="dz-colours">
          {swatches.map((hex) => (
            <Swatch key={hex} hex={hex} on={theme.primary.toUpperCase() === hex} onPick={() => set({ primary: hex })} />
          ))}
          <label className="dz-custom" title="Any colour">
            <input type="color" value={theme.primary} onChange={(e) => set({ primary: e.target.value.toUpperCase() })} aria-label="Any colour" />
          </label>
        </div>
        <div className="dz-logo">
          {theme.logo && <img src={theme.logo} alt="Your logo" />}
          <label className="dz-link">
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr" onChange={(e) => upload(e.target.files?.[0])} />
            <Icon name="upload" size={14} />
            {theme.logo ? 'Change logo' : 'Use my logo'}
          </label>
          {theme.logo && (
            <button type="button" className="dz-link" onClick={() => set({ logo: undefined })}>
              Remove
            </button>
          )}
        </div>
        {logoColours.length > 0 && (
          <div className="dz-colours">
            <span className="sub">From your logo</span>
            {logoColours.map((hex) => (
              <Swatch key={hex} hex={hex} on={theme.primary.toUpperCase() === hex} onPick={() => set({ primary: hex })} />
            ))}
          </div>
        )}
        {logoProblem && <p className="note note-bad">{logoProblem}</p>}
      </Group>

      <Group title="Font">
        <div className="dz-fonts">
          {(Object.keys(pairingFonts) as FontPairing[]).map((font) => (
            <button
              key={font}
              type="button"
              className="dz-font"
              aria-pressed={theme.font === font}
              title={pairingFonts[font].heading === pairingFonts[font].body ? pairingFonts[font].heading : `${pairingFonts[font].heading} & ${pairingFonts[font].body}`}
              onClick={() => set({ font })}
            >
              <span className="dz-font-head" style={{ fontFamily: fontPairings[font].heading }}>
                {pairingFonts[font].label}
              </span>
              <span className="dz-font-note">{rule.font === font ? 'Suggested' : ' '}</span>
            </button>
          ))}
        </div>
      </Group>

      <Group title="Light or dark">
        <Choice
          label="Opens in"
          value={theme.mode}
          options={[
            ['light', 'Light'],
            ['dark', 'Dark'],
            ['system', 'Auto'],
          ]}
          onPick={(mode) => set({ mode })}
        />
        <Choice
          label="Menu"
          value={theme.sidebar}
          options={[
            ['light', 'Light'],
            ['dark', 'Dark'],
          ]}
          onPick={(sidebar) => set({ sidebar })}
        />
      </Group>

      <details className="dz-adjust" open={adjusted || undefined}>
        <summary>
          Fine-tune
          <Icon name="chevronDown" size={15} />
        </summary>
        <Range label="Corners" min={rule.radius[0]} max={rule.radius[1]} step={2} value={value('radius')} onPick={(radius) => set({ radius })} />
        <Range label="Borders" min={rule.border[0]} max={rule.border[1]} step={1} value={value('border')} onPick={(border) => set({ border })} />
        <Choice
          label="Border colour"
          value={value('borderColor')}
          options={rule.borderColors.map((c) => [c, borderColourWords[c]] as const)}
          onPick={(borderColor) => set({ borderColor })}
        />
        <Choice
          label="Shadow"
          value={String(value('shadow'))}
          options={shadowWords.map((word, n) => [String(n), word] as const).filter(([n]) => Number(n) >= rule.shadow[0] && Number(n) <= rule.shadow[1])}
          onPick={(shadow) => set({ shadow: Number(shadow) })}
        />
        <Choice
          label="Background"
          value={value('background')}
          options={[
            ['plain', 'Plain'],
            ['gradient', 'Gradient'],
          ]}
          onPick={(background) => set({ background })}
        />
        {adjusted && (
          <button type="button" className="dz-link" onClick={resetAdjustments}>
            Reset
          </button>
        )}
      </details>
    </fieldset>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="dz-group">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function Swatch({ hex, on, onPick }: { hex: string; on: boolean; onPick: () => void }) {
  return <button type="button" className="dz-swatch" style={{ background: hex }} aria-pressed={on} aria-label={hex} onClick={onPick} />
}

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (value: T) => void }) {
  return (
    <div className="dz-row">
      <span className="dz-row-label">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map(([v, words]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} aria-selected={value === v} onClick={() => onPick(v)}>
            {words}
          </button>
        ))}
      </div>
    </div>
  )
}

function Range({ label, min, max, step, value, onPick }: { label: string; min: number; max: number; step: number; value: number; onPick: (n: number) => void }) {
  if (min === max) return null
  return (
    <label className="dz-row">
      <span className="dz-row-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onPick(Number(e.target.value))} />
    </label>
  )
}
