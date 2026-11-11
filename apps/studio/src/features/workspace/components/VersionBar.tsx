/** The bar above the preview in history: the version being looked at, the page it is on, and the way back to the latest. */
export function VersionBar({ picked, path, onLatest }: { picked: number | null; path: string | null; onLatest?: () => void }) {
  return (
    <div className="addr old">
      {picked !== null && <span className="tag navy">Version {picked}</span>}
      <span className="url">{path}</span>
      {onLatest && (
        <button className="link" onClick={onLatest}>
          Back to latest
        </button>
      )}
    </div>
  )
}
