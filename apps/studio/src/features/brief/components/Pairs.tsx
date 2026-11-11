import { Icon } from '../../../components/Icon'

export type Pair = { label: string; value: string }

/** A list of pairs to edit, such as a kind of user and what they do. */
export function Pairs(props: { rows: Pair[]; onChange: (rows: Pair[]) => void; what: string; label: string; value: string; labelMax: number }) {
  const set = (i: number, change: Partial<Pair>) => props.onChange(props.rows.map((row, j) => (j === i ? { ...row, ...change } : row)))
  return (
    <>
      {props.rows.map((row, i) => (
        <div className="edit-row" key={i}>
          <input
            className="in in-sm"
            aria-label={props.label}
            maxLength={props.labelMax}
            placeholder={props.label}
            value={row.label}
            onChange={(e) => set(i, { label: e.target.value })}
          />
          <input
            className="in in-sm"
            aria-label={`${props.value}: ${row.label || props.what}`}
            maxLength={240}
            placeholder={props.value}
            value={row.value}
            onChange={(e) => set(i, { value: e.target.value })}
          />
          <button type="button" className="icon-b" aria-label={`Remove ${row.label || props.what}`} onClick={() => props.onChange(props.rows.filter((_, j) => j !== i))}>
            <Icon name="close" size={15} />
          </button>
        </div>
      ))}
      {props.rows.length < 8 && (
        <button type="button" className="link small" style={{ marginTop: 6 }} onClick={() => props.onChange([...props.rows, { label: '', value: '' }])}>
          Add {props.what}
        </button>
      )}
    </>
  )
}
