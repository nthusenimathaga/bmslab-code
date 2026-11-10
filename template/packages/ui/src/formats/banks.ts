export type Bank = { name: string; branchCode: string }

/**
 * Banks with their universal branch codes, which the bank details field fills in.
 * Banks change these from time to time, so this list is data to keep current.
 */
export const banks: Bank[] = [
  { name: 'Absa', branchCode: '632005' },
  { name: 'Capitec', branchCode: '470010' },
  { name: 'FNB', branchCode: '250655' },
  { name: 'Nedbank', branchCode: '198765' },
  { name: 'Standard Bank', branchCode: '051001' },
  { name: 'TymeBank', branchCode: '678910' },
  { name: 'Discovery Bank', branchCode: '679000' },
  { name: 'African Bank', branchCode: '430000' },
]

/** Account numbers are digits only; South African banks use between 7 and 11. */
export function isAccountNumber(value: string): boolean {
  return /^\d{7,11}$/.test(value.replace(/\s/g, ''))
}

/** Branch codes are six digits. */
export function isBranchCode(value: string): boolean {
  return /^\d{6}$/.test(value.trim())
}
