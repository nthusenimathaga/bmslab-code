export const provinces = [
  'Eastern Cape',
  'Free State',
  'Gauteng',
  'KwaZulu-Natal',
  'Limpopo',
  'Mpumalanga',
  'North West',
  'Northern Cape',
  'Western Cape',
] as const

export type Province = (typeof provinces)[number]

/** South African postal codes are four digits. */
export function isPostalCode(value: string): boolean {
  return /^\d{4}$/.test(value.trim())
}
