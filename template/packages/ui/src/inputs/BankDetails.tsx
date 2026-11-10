import { useState, type ReactNode } from 'react'
import { useFieldIds, type FieldTextProps } from '../atoms/Field'
import { Input } from '../atoms/Input'
import { Select } from '../atoms/Select'
import { banks as allBanks, isAccountNumber, isBranchCode, type Bank } from '../formats/banks'
import { Compound } from './Compound'
import { useControlled } from './useTextValue'

export type AccountType = 'cheque' | 'savings' | 'business'

/** A bank account for payouts and EFT. Every part is the text as typed; an empty part is an empty string. */
export type BankDetailsValue = {
  /** The bank's name, as in the list of banks. */
  bank: string
  accountType: AccountType
  /** Six digits. Filled in with the bank's universal code when a bank is chosen. */
  branchCode: string
  /** Digits only. */
  accountNumber: string
}

export const emptyBankDetails: BankDetailsValue = { bank: '', accountType: 'cheque', branchCode: '', accountNumber: '' }

export type BankDetailsProps = FieldTextProps & {
  value?: BankDetailsValue
  defaultValue?: BankDetailsValue
  onChange?: (value: BankDetailsValue) => void
  /** The banks to choose from, each with its universal branch code. The kit's own list unless set. */
  banks?: Bank[]
  /** Messages for single fields, such as ones a server sent back. */
  errors?: Partial<Record<keyof BankDetailsValue, ReactNode>>
  /** The form field name. The details are posted as JSON. */
  name?: string
  disabled?: boolean
  /** Makes every part required. */
  required?: boolean
  id?: string
  className?: string
}

const accountTypes: { value: AccountType; label: string }[] = [
  { value: 'cheque', label: 'Cheque / current' },
  { value: 'savings', label: 'Savings' },
  { value: 'business', label: 'Business' },
]

const digits = (text: string, most: number) => text.replace(/\D/g, '').slice(0, most)

/** Bank, account type, branch code and account number as one value. Choosing a bank fills in its branch code. */
export function BankDetails({
  label,
  help,
  error,
  optional,
  hideLabel,
  value,
  defaultValue = emptyBankDetails,
  onChange,
  banks = allBanks,
  errors,
  name,
  disabled,
  required,
  id,
  className,
}: BankDetailsProps) {
  const ids = useFieldIds(id)
  const [details, setDetails] = useControlled(value, defaultValue, onChange)
  const [left, setLeft] = useState({ branchCode: false, accountNumber: false })
  const set = (part: Partial<BankDetailsValue>) => setDetails({ ...details, ...part })

  function chooseBank(bank: string) {
    const branchCode = banks.find((b) => b.name === bank)?.branchCode
    set(branchCode ? { bank, branchCode } : { bank })
  }

  const branchCodeWrong = left.branchCode && details.branchCode !== '' && !isBranchCode(details.branchCode)
  const accountNumberWrong =
    left.accountNumber && details.accountNumber !== '' && !isAccountNumber(details.accountNumber)
  const shared = { disabled, required }

  return (
    <Compound
      id={ids.id}
      label={label}
      help={help}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      name={name}
      value={details}
      disabled={disabled}
      className={className}
    >
      <Select
        {...shared}
        id={`${ids.id}-bank`}
        label="Bank"
        options={banks.map((b) => ({ value: b.name, label: b.name }))}
        placeholder="Choose a bank"
        value={details.bank}
        onChange={(event) => chooseBank(event.target.value)}
        error={errors?.bank}
      />
      <div className="k-compound-grid">
        <Select
          {...shared}
          id={`${ids.id}-account-type`}
          label="Account type"
          options={accountTypes}
          value={details.accountType}
          onChange={(event) => set({ accountType: event.target.value as AccountType })}
          error={errors?.accountType}
        />
        <Input
          {...shared}
          id={`${ids.id}-branch-code`}
          label="Branch code"
          inputMode="numeric"
          value={details.branchCode}
          onChange={(event) => set({ branchCode: digits(event.target.value, 6) })}
          onBlur={() => setLeft({ ...left, branchCode: true })}
          error={errors?.branchCode || (branchCodeWrong ? 'A branch code has 6 digits' : undefined)}
        />
      </div>
      <Input
        {...shared}
        id={`${ids.id}-account-number`}
        label="Account number"
        placeholder="Account number"
        inputMode="numeric"
        autoComplete="off"
        value={details.accountNumber}
        onChange={(event) => set({ accountNumber: digits(event.target.value, 11) })}
        onBlur={() => setLeft({ ...left, accountNumber: true })}
        error={errors?.accountNumber || (accountNumberWrong ? 'An account number has 7 to 11 digits' : undefined)}
      />
    </Compound>
  )
}
