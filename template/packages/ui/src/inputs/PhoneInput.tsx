import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Field, useFieldIds } from '../atoms/Field'
import { describedBy } from '../atoms/fieldIds'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import {
  formatPhone,
  formatPhoneNational,
  parsePhone,
  phoneCountries,
  phoneCountryOf,
  type PhoneCountry,
} from '../formats/phone'
import { flags } from './flags'
import { useTextValue } from './useTextValue'
import type { ValueInputProps } from './ValueInput'

export type PhoneInputProps = ValueInputProps<string> & {
  /** The country the picker starts on, as a two-letter code. */
  defaultCountry?: PhoneCountry['code']
  /** The countries in the picker. A country with a `group` starts a new headed section. */
  countries?: PhoneCountry[]
}

function Flag({ code }: { code: string }) {
  return (
    <svg className="k-flag" viewBox="0 0 30 20" aria-hidden="true">
      {(flags[code] ?? []).map((shape, index) => (
        <polygon key={index} points={shape.points} fill={shape.fill} />
      ))}
    </svg>
  )
}

/** Cut the list into the picker's sections: each country with a `group` starts a new one. */
function sections(countries: PhoneCountry[]) {
  const out: { title?: string; countries: PhoneCountry[] }[] = []
  for (const country of countries) {
    const last = out[out.length - 1]
    if (country.group || !last) out.push({ title: country.group, countries: [country] })
    else last.countries.push(country)
  }
  return out
}

/**
 * A phone number with a country picker. The value is the number in E.164 form (+27821234567);
 * the text is shown the way people in the chosen country write it.
 */
export function PhoneInput({
  label,
  help,
  error,
  optional,
  hideLabel,
  value,
  defaultValue,
  onChange,
  defaultCountry = 'ZA',
  countries = phoneCountries,
  name,
  className,
  id,
  onBlur,
  ...rest
}: PhoneInputProps) {
  const ids = useFieldIds(id)
  const listId = `${ids.id}-countries`
  const listed = (e164: string | null | undefined) =>
    e164 ? countries.find((c) => c.code === phoneCountryOf(e164)) : undefined

  const [country, setCountry] = useState<PhoneCountry>(
    () =>
      listed(value ?? defaultValue) ??
      countries.find((c) => c.code === defaultCountry) ??
      countries[0] ?? { code: 'ZA', name: 'South Africa', dial: '+27', sample: '082 123 4567' },
  )
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)

  const field = useTextValue<string>({
    value,
    defaultValue,
    onChange,
    read: (text) => parsePhone(text, country.code),
    // A number from a country outside the picker keeps its dialling code in the text.
    write: (e164) => (listed(e164) ? formatPhoneNational(e164) : formatPhone(e164)),
    onReplace: (e164) => setCountry(listed(e164) ?? country),
  })

  // Once open, the list takes focus on the current country, and a press anywhere else closes it.
  useEffect(() => {
    if (!open) return
    const current = list.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    const first = list.current?.querySelector<HTMLElement>('[role="option"]')
    ;(current ?? first)?.focus()
    function closeOnOutsidePress(event: PointerEvent) {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePress)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress)
  }, [open])

  function close() {
    setOpen(false)
    button.current?.focus()
  }

  function pick(next: PhoneCountry) {
    setCountry(next)
    close()
    // The same digits can be a valid number in one country and not in another.
    field.type(field.text, (text) => parsePhone(text, next.code))
  }

  function onListKey(event: KeyboardEvent<HTMLDivElement>) {
    const options = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'))
    const at = options.indexOf(document.activeElement as HTMLElement)
    let to: HTMLElement | undefined
    if (event.key === 'ArrowDown') to = options[Math.min(at + 1, options.length - 1)]
    else if (event.key === 'ArrowUp') to = options[Math.max(at - 1, 0)]
    else if (event.key === 'Home') to = options[0]
    else if (event.key === 'End') to = options[options.length - 1]
    else if (event.key === 'Escape') close()
    else if (event.key === 'Tab') setOpen(false)
    else if (event.key.length === 1 && event.key !== ' ') {
      // Typing a letter jumps to the next country that starts with it.
      const letter = event.key.toLowerCase()
      const starts = (el: HTMLElement) => el.textContent?.toLowerCase().startsWith(letter)
      to = options.slice(at + 1).find(starts) ?? options.find(starts)
    } else return
    if (event.key !== 'Tab') event.preventDefault()
    to?.focus()
  }

  const unreadable = field.text.trim() !== '' && field.parsed === null
  const shownError =
    error ||
    (field.left && unreadable ? `Enter a full ${country.name} phone number, like ${country.sample}` : undefined)
  const invalid = Boolean(shownError)

  return (
    <Field
      label={label}
      help={help}
      error={shownError}
      optional={optional}
      hideLabel={hideLabel}
      htmlFor={ids.id}
      className={className}
    >
      <div className="k-phone" ref={box}>
        <div className={cn('k-group', invalid && 'k-group--error')}>
          <button
            ref={button}
            type="button"
            className="k-addon k-phone-cc"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-label={`Country: ${country.name} ${country.dial}`}
            disabled={rest.disabled}
            onClick={() => setOpen(!open)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                setOpen(true)
              }
            }}
          >
            <Flag code={country.code} />
            {country.dial}
            <Icon name="chevron-down" size={12} className="k-phone-caret" />
          </button>
          <input
            inputMode="tel"
            autoComplete="tel"
            placeholder={country.sample}
            {...rest}
            id={ids.id}
            value={field.text}
            onChange={(event) => field.type(event.target.value)}
            onBlur={(event) => {
              // A number typed with another country's dialling code moves the picker to that country.
              const typedCountry = listed(field.parsed)
              if (typedCountry) setCountry(typedCountry)
              field.leave()
              onBlur?.(event)
            }}
            aria-invalid={invalid || rest['aria-invalid']}
            aria-describedby={describedBy(ids, { help, error: shownError }, rest['aria-describedby'])}
          />
        </div>
        {open && (
          <div ref={list} id={listId} className="k-menu" role="listbox" aria-label="Country" onKeyDown={onListKey}>
            {sections(countries).map((section, index) => (
              <div key={index} role="group" aria-labelledby={section.title ? `${listId}-${index}` : undefined}>
                {section.title && (
                  <div className="k-menu-h" id={`${listId}-${index}`} role="presentation">
                    {section.title}
                  </div>
                )}
                {section.countries.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    role="option"
                    className="k-opt"
                    aria-selected={c.code === country.code}
                    tabIndex={-1}
                    onClick={() => pick(c)}
                  >
                    <Flag code={c.code} />
                    <span className="k-opt-name">{c.name}</span>
                    <span className="k-opt-code">{c.dial}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      {name && <input type="hidden" name={name} value={field.parsed ?? ''} disabled={rest.disabled} />}
    </Field>
  )
}
