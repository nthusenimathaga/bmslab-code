import type { Device } from '@bms/shared/workspace'
import { Icon } from '../../../components/Icon'
import type { Preview } from '../usePreview'

const devices: { id: Device; label: string }[] = [
  { id: 'desktop', label: 'Desktop' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'phone', label: 'Phone' },
]

/** The bar above the preview: the screen size, the page being shown, reload, and open in a tab. */
export function AddressBar({ preview }: { preview: Preview }) {
  return (
    <div className="addr">
      {devices.map((d) => (
        <button key={d.id} className="mini" aria-label={d.label} aria-pressed={preview.device === d.id} onClick={() => preview.setDevice(d.id)}>
          <Icon name={d.id} size={14} />
        </button>
      ))}
      <span className="sep" aria-hidden="true" />
      <span className="url">
        {preview.host}
        {preview.address && <b>{preview.path}</b>}
      </span>
      {preview.address && (
        <>
          <button className="mini" aria-label="Reload" onClick={preview.reload}>
            <Icon name="reload" size={14} />
          </button>
          <a className="mini" aria-label="Open in a new tab" href={preview.address} target="_blank" rel="noreferrer">
            <Icon name="open" size={14} />
          </a>
        </>
      )}
    </div>
  )
}
