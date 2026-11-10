// South African formats. No React here, so an app's server can use them too.
export { isPassportNumber, isSaId, parseSaId, type SaIdInfo } from './saId'
export { formatCipcNumber, isCipcNumber, isVatNumber } from './business'
export { VAT_RATE, addVat, formatRand, parseRand, percentOf, vatPortion } from './money'
export {
  TIME_ZONE,
  dateWords,
  formatDate,
  formatDateTime,
  formatDateTyping,
  formatDateWords,
  formatTime,
  formatTimeTyping,
  minutesToTime,
  parseDate,
  parseTime,
  sastToDate,
  toIsoDate,
  type DateWords,
} from './dates'
export {
  formatPhone,
  formatPhoneNational,
  parsePhone,
  phoneCountries,
  phoneCountryOf,
  type PhoneCountry,
} from './phone'
export { isPostalCode, provinces, type Province } from './address'
export { banks, isAccountNumber, isBranchCode, type Bank } from './banks'
