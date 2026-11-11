import { deviceWidths } from '@bms/shared/workspace'
import type { Preview } from '../usePreview'

/** The app itself, at the chosen screen size, or a quiet line while there is nothing to show. */
export function PreviewPane({ preview, empty, onLoad }: { preview: Preview; empty: string; onLoad?: () => void }) {
  const width = deviceWidths[preview.device]
  return (
    <section className="wk-view" aria-label="Preview">
      <div className={`panel${width ? ' narrow' : ''}`}>
        {preview.src ? (
          <div className="frame" data-testid="preview-frame" style={{ width: width ? `${width}px` : '100%' }}>
            <iframe key={preview.load} ref={preview.frame} title="Preview" src={preview.src} onLoad={onLoad} />
          </div>
        ) : (
          <p className="quiet">{empty}</p>
        )}
      </div>
    </section>
  )
}
