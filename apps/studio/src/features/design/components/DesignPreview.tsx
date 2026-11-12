import { KitProvider } from '@app/ui'
import type { Theme } from '@bmslab/sdk/manifest'
import { useState } from 'react'
import { Icon } from '../../../components/Icon'
import type { Sample } from '../sample'
import { SampleCustomerPage, SampleDashboard } from './SampleApp'

type Props = { sample: Sample; theme: Theme; mode: 'light' | 'dark'; onMode: (mode: 'light' | 'dark') => void }

const pages = [
  ['dashboard', 'Dashboard'],
  ['public', 'Customer page'],
] as const

/** The web address an app gets, for the preview's address bar. */
const addressOf = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'your-app'}.bmslab.site`

/** A browser window showing a sample app in the chosen look, on a computer or a phone. */
export function DesignPreview({ sample, theme, mode, onMode }: Props) {
  const [page, setPage] = useState<'dashboard' | 'public'>('dashboard')
  const [phone, setPhone] = useState(false)

  return (
    <section className="dz-preview" aria-label="Preview">
      <div className="dz-window">
        <div className="dz-chrome">
          <span className="dz-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <div className="dz-tabs" role="tablist" aria-label="Page">
            {pages.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={page === key} onClick={() => setPage(key)}>
                <span className="dz-favicon" style={theme.logo ? undefined : { background: theme.primary }}>
                  {theme.logo && <img src={theme.logo} alt="" />}
                </span>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="dz-address">
          <span className="dz-url">
            <Icon name="lock" size={12} />
            {addressOf(sample.brand)}
          </span>
          <button type="button" className="dz-tool" aria-label={mode === 'dark' ? 'Show light' : 'Show dark'} title={mode === 'dark' ? 'Light' : 'Dark'} onClick={() => onMode(mode === 'dark' ? 'light' : 'dark')}>
            <Icon name={mode === 'dark' ? 'sun' : 'moon'} size={15} />
          </button>
          <button type="button" className="dz-tool" aria-label={phone ? 'Show on a computer' : 'Show on a phone'} title={phone ? 'Computer' : 'Phone'} onClick={() => setPhone(!phone)}>
            <Icon name={phone ? 'desktop' : 'phone'} size={15} />
          </button>
        </div>
        <div className={`dz-view${phone ? ' dz-view--phone' : ''}`}>
          <div className="dz-screen">
            <KitProvider theme={theme} mode={mode}>
              {page === 'dashboard' ? <SampleDashboard sample={sample} phone={phone} /> : <SampleCustomerPage sample={sample} />}
            </KitProvider>
          </div>
        </div>
      </div>
      <p className="sub dz-note">Sample screens. Yours are made when your app is built.</p>
    </section>
  )
}
