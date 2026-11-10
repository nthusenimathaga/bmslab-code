import { Icon } from '../foundations/Icon'
import { formatDateWords } from '../formats/dates'
import { isPassportNumber, parseSaId } from '../formats/saId'
import { ValueInput, type ValueInputProps, type ValueShape } from './ValueInput'

const digitsOnly = (text: string) => text.replace(/\D/g, '')

const idShape: ValueShape<string> = {
  read: (text) => (parseSaId(text) ? digitsOnly(text) : null),
  write: (id) => id,
  typing: (text) => digitsOnly(text).slice(0, 13),
  problem: (text) =>
    digitsOnly(text).length < 13
      ? 'An ID number has 13 digits'
      : 'This is not a valid ID number. Check it against the ID document.',
  inputClassName: 'k-input--spaced',
  ok: (id) => {
    const info = parseSaId(id)
    return (
      <>
        <Icon name="check" size={14} />
        Valid{info ? ` · born ${formatDateWords(info.birthDate)}` : ''}
      </>
    )
  },
}

export type IdNumberInputProps = ValueInputProps<string>

/**
 * A South African ID number. It checks the birth date and the check digit, and once the number
 * is valid it shows the date of birth it holds. The value is the 13-digit string.
 */
export function IdNumberInput(props: IdNumberInputProps) {
  return <ValueInput inputMode="numeric" autoComplete="off" {...props} shape={idShape} />
}

const passportShape: ValueShape<string> = {
  read: (text) => (isPassportNumber(text) ? text.replace(/\s/g, '') : null),
  write: (passport) => passport,
  typing: (text) => text.toUpperCase().replace(/[^A-Z0-9\s]/g, ''),
  problem: () => 'A passport number has 6 to 12 letters and digits',
  inputClassName: 'k-input--spaced',
}

export type PassportInputProps = ValueInputProps<string>

/** A passport number, for people without a South African ID. Only the shape is checked. */
export function PassportInput(props: PassportInputProps) {
  return <ValueInput autoComplete="off" autoCapitalize="characters" {...props} shape={passportShape} />
}
