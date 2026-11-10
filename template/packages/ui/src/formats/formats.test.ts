import { describe, expect, it } from 'vitest'
import {
  addVat,
  banks,
  dateWords,
  formatCipcNumber,
  formatDate,
  formatDateTime,
  formatDateTyping,
  formatDateWords,
  formatPhone,
  formatPhoneNational,
  formatRand,
  formatTime,
  formatTimeTyping,
  isAccountNumber,
  isBranchCode,
  isCipcNumber,
  isPassportNumber,
  isPostalCode,
  isSaId,
  isVatNumber,
  minutesToTime,
  parseDate,
  parsePhone,
  phoneCountryOf,
  parseRand,
  parseSaId,
  parseTime,
  percentOf,
  provinces,
  sastToDate,
  toIsoDate,
  vatPortion,
} from './index'

const today = new Date('2026-11-10T08:00:00Z')

describe('SA ID number', () => {
  it('reads the birth date, gender and citizenship', () => {
    expect(parseSaId('8001015009087', today)).toEqual({ birthDate: '1980-01-01', gender: 'male', citizen: true })
    expect(parseSaId('9202204720083', today)).toEqual({ birthDate: '1992-02-20', gender: 'female', citizen: true })
  })

  it('accepts spaces between the groups', () => {
    expect(isSaId('800101 5009 087', today)).toBe(true)
  })

  it('puts a two-digit year in the right century', () => {
    // 05 is not after 26, so this person was born in 2005.
    expect(parseSaId('0501015009084', today)?.birthDate).toBe('2005-01-01')
    // 80 is after 26, so 1980.
    expect(parseSaId('8001015009087', today)?.birthDate).toBe('1980-01-01')
  })

  it('reads a permanent resident', () => {
    expect(parseSaId('8001015009186', today)?.citizen).toBe(false)
  })

  it('rejects a wrong check digit', () => {
    expect(isSaId('8001015009086', today)).toBe(false)
  })

  it('rejects a date that does not exist', () => {
    // 31 February, with a check digit that would otherwise pass.
    expect(isSaId('8002315009082', today)).toBe(false)
  })

  it('rejects the wrong length and letters', () => {
    expect(isSaId('800101500908', today)).toBe(false)
    expect(isSaId('80010150090877', today)).toBe(false)
    expect(isSaId('80010150090AB', today)).toBe(false)
  })
})

describe('VAT and CIPC numbers', () => {
  it('accepts 10 digits starting with 4', () => {
    expect(isVatNumber('4123456789')).toBe(true)
    expect(isVatNumber('4123 456 789')).toBe(true)
  })

  it('rejects other shapes', () => {
    expect(isVatNumber('5123456789')).toBe(false)
    expect(isVatNumber('412345678')).toBe(false)
    expect(isVatNumber('41234567890')).toBe(false)
  })

  it('checks a CIPC registration number', () => {
    expect(isCipcNumber('2019/123456/07', today)).toBe(true)
    expect(isCipcNumber('2019/12345/07', today)).toBe(false)
    expect(isCipcNumber('2031/123456/07', today)).toBe(false)
    expect(isCipcNumber('2019-123456-07', today)).toBe(false)
  })

  it('adds the slashes to a CIPC number as it is typed', () => {
    expect(formatCipcNumber('2019')).toBe('2019')
    expect(formatCipcNumber('20191234')).toBe('2019/1234')
    expect(formatCipcNumber('201912345607')).toBe('2019/123456/07')
  })
})

describe('phone numbers', () => {
  it('stores a local number in E.164 form', () => {
    expect(parsePhone('082 123 4567')).toBe('+27821234567')
    expect(parsePhone('0821234567')).toBe('+27821234567')
    expect(parsePhone('+27 82 123 4567')).toBe('+27821234567')
  })

  it('reads a number from another country in the picker', () => {
    expect(parsePhone('71 234 567', 'BW')).toBe('+26771234567')
    expect(parsePhone('+44 7400 123456')).toBe('+447400123456')
  })

  it('rejects numbers that cannot exist', () => {
    expect(parsePhone('082 123')).toBeNull()
    expect(parsePhone('hello')).toBeNull()
  })

  it('shows a South African number the local way', () => {
    expect(formatPhone('+27821234567')).toBe('082 123 4567')
  })
})

describe('rand', () => {
  it('puts a space between thousands and a comma before cents', () => {
    expect(formatRand(125000)).toBe('R1 250,00')
    expect(formatRand(1234567890)).toBe('R12 345 678,90')
    expect(formatRand(5)).toBe('R0,05')
    expect(formatRand(-45050)).toBe('-R450,50')
  })

  it('can leave the cents out', () => {
    expect(formatRand(125000, { showCents: false })).toBe('R1 250')
  })

  it('reads typed amounts as cents', () => {
    expect(parseRand('R1 250,00')).toBe(125000)
    expect(parseRand('1250.5')).toBe(125050)
    expect(parseRand('1 250')).toBe(125000)
    expect(parseRand('0,05')).toBe(5)
  })

  it('rejects text that is not an amount', () => {
    expect(parseRand('')).toBeNull()
    expect(parseRand('12,345')).toBeNull()
    expect(parseRand('abc')).toBeNull()
    expect(parseRand('-50')).toBeNull()
  })

  it('works out 15% VAT both ways', () => {
    expect(addVat(100000)).toBe(115000)
    expect(vatPortion(115000)).toBe(15000)
    expect(vatPortion(125000)).toBe(16304)
  })

  it('works out a deposit', () => {
    expect(percentOf(45000, 30)).toBe(13500)
  })
})

describe('dates and times', () => {
  it('formats in South African time as DD/MM/YYYY and the 24-hour clock', () => {
    // 22:30 UTC is 00:30 the next day in South Africa.
    const late = '2026-11-14T22:30:00Z'
    expect(formatDate(late)).toBe('15/11/2026')
    expect(formatTime(late)).toBe('00:30')
    expect(formatDateTime(late)).toBe('15/11/2026 00:30')
    expect(toIsoDate(late)).toBe('2026-11-15')
  })

  it('reads DD/MM/YYYY', () => {
    expect(parseDate('14/11/2026')).toBe('2026-11-14')
    expect(parseDate('1/2/2026')).toBe('2026-02-01')
  })

  it('rejects dates that do not exist or are written another way', () => {
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseDate('2026-11-14')).toBeNull()
    expect(parseDate('11/14/2026')).toBeNull()
  })

  it('reads 24-hour times as minutes after midnight', () => {
    expect(parseTime('08:30')).toBe(510)
    expect(parseTime('23:59')).toBe(1439)
    expect(parseTime('24:00')).toBeNull()
    expect(parseTime('8.30')).toBeNull()
  })

  it('turns a South African day and time into the right moment', () => {
    expect(sastToDate('2026-11-14', '09:00').toISOString()).toBe('2026-11-14T07:00:00.000Z')
  })
})

describe('address and bank details', () => {
  it('lists the nine provinces', () => {
    expect(provinces).toHaveLength(9)
    expect(provinces).toContain('KwaZulu-Natal')
  })

  it('checks a four-digit postal code', () => {
    expect(isPostalCode('0152')).toBe(true)
    expect(isPostalCode('152')).toBe(false)
    expect(isPostalCode('01520')).toBe(false)
  })

  it('knows each bank universal branch code', () => {
    const code = (name: string) => banks.find((b) => b.name === name)?.branchCode
    expect(code('FNB')).toBe('250655')
    expect(code('Capitec')).toBe('470010')
    expect(code('Standard Bank')).toBe('051001')
    expect(banks).toHaveLength(8)
  })

  it('checks an account number is 7 to 11 digits', () => {
    expect(isAccountNumber('62123456789')).toBe(true)
    expect(isAccountNumber('12345')).toBe(false)
  })
})

describe('helpers the inputs use', () => {
  it('finds the country of a stored phone number', () => {
    expect(phoneCountryOf('+27821234567')).toBe('ZA')
    expect(phoneCountryOf('+26771234567')).toBe('BW')
    expect(phoneCountryOf('hello')).toBeNull()
  })

  it('writes a stored phone number the way it is dialled at home', () => {
    expect(formatPhoneNational('+27821234567')).toBe('082 123 4567')
    expect(parsePhone(formatPhoneNational('+26771234567'), 'BW')).toBe('+26771234567')
    expect(parsePhone(formatPhoneNational('+447400123456'), 'GB')).toBe('+447400123456')
  })

  it('puts a day into words', () => {
    expect(dateWords('2026-11-14')).toEqual({ weekday: 'Sat', day: 14, month: 'Nov', year: 2026 })
    expect(dateWords('2026-02-31')).toBeNull()
    expect(dateWords('14/11/2026')).toBeNull()
    expect(formatDateWords('1992-02-20')).toBe('20 Feb 1992')
    expect(formatDateWords('2026-09-05')).toBe('5 Sep 2026')
  })

  it('writes minutes after midnight as a time', () => {
    expect(minutesToTime(510)).toBe('08:30')
    expect(minutesToTime(0)).toBe('00:00')
    expect(minutesToTime(1439)).toBe('23:59')
  })

  it('adds the slashes to a date as it is typed', () => {
    expect(formatDateTyping('14')).toBe('14')
    expect(formatDateTyping('141')).toBe('14/1')
    expect(formatDateTyping('14112026')).toBe('14/11/2026')
    expect(formatDateTyping('141120269')).toBe('14/11/2026')
    // Typed with its own separators, it is left alone.
    expect(formatDateTyping('1/2/2026')).toBe('1/2/2026')
    expect(formatDateTyping('14.11.2026')).toBe('14/11/2026')
    expect(formatDateTyping('14/')).toBe('14/')
  })

  it('adds the colon to a time as it is typed', () => {
    expect(formatTimeTyping('10')).toBe('10')
    expect(formatTimeTyping('1030')).toBe('10:30')
    expect(formatTimeTyping('830')).toBe('8:30')
    expect(formatTimeTyping('08h30')).toBe('08:30')
    expect(formatTimeTyping('8.30')).toBe('8:30')
    expect(formatTimeTyping('10:3')).toBe('10:3')
  })

  it('checks the shape of a passport number', () => {
    expect(isPassportNumber('A12345678')).toBe(true)
    expect(isPassportNumber('m 0099 8877')).toBe(true)
    expect(isPassportNumber('A123')).toBe(false)
    expect(isPassportNumber('A1234-5678')).toBe(false)
  })

  it('checks a branch code is six digits', () => {
    expect(isBranchCode('250655')).toBe(true)
    expect(isBranchCode('25065')).toBe(false)
    expect(isBranchCode('25065A')).toBe(false)
  })
})
