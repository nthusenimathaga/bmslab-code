import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useDismiss } from '../lib/hooks'
import { Icon } from './Icon'

/**
 * A text box with a list under it that narrows as you type. Picking from the list fills the box;
 * anything else typed is kept as it is.
 */
export function Combobox(props: { id?: string; value: string; options: readonly string[]; placeholder?: string; required?: boolean; maxLength?: number; onChange: (value: string) => void }) {
  const list = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  // What was typed since the list opened. Until something is typed, the whole list shows.
  const [query, setQuery] = useState('')
  const ref = useDismiss(open, () => setOpen(false))
  const typed = query.trim().toLowerCase()
  const shown = typed ? props.options.filter((o) => o.toLowerCase().includes(typed)) : props.options

  // Keep the highlighted option in view as the arrow keys move it.
  useEffect(() => {
    if (open) document.getElementById(`${list}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, list])

  const show = () => {
    if (open) return
    setQuery('')
    setActive(Math.max(0, props.options.indexOf(props.value)))
    setOpen(true)
  }

  const pick = (option: string) => {
    props.onChange(option)
    setOpen(false)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % Math.max(1, shown.length))
    } else if (e.key === 'Enter' && open && shown[active]) {
      e.preventDefault()
      pick(shown[active])
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <div className="combo" ref={ref}>
      <input
        id={props.id}
        className="in"
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${list}-${active}` : undefined}
        autoComplete="off"
        required={props.required}
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        value={props.value}
        onFocus={show}
        onClick={show}
        onChange={(e) => {
          props.onChange(e.target.value)
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={onKey}
      />
      <Icon name="chevronDown" size={15} />
      {open && (
        <ul className="combo-list" id={list} role="listbox">
          {shown.map((o, i) => (
            <li
              key={o}
              id={`${list}-${i}`}
              role="option"
              aria-selected={o === props.value}
              className={i === active ? 'on' : undefined}
              onMouseEnter={() => setActive(i)}
              // Keep focus in the box, so the list does not close before the pick lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              {o}
              {o === props.value && <Icon name="check" size={14} stroke={2.2} />}
            </li>
          ))}
          {!shown.length && <li className="none-left">No match. “{query.trim()}” is kept as you typed it.</li>}
        </ul>
      )}
    </div>
  )
}
