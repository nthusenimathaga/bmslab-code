import { describe, expect, it } from 'vitest'
import { acceptsFile, fileProblem, formatSize, parseSize } from './files'
import { fillOtp, otpCells, otpCode, otpDigits } from './otp'

describe('file sizes', () => {
  it('reads a size limit given as bytes or as text', () => {
    expect(parseSize(2048)).toBe(2048)
    expect(parseSize('10MB')).toBe(10 * 1024 * 1024)
    expect(parseSize('500 kb')).toBe(500 * 1024)
    expect(parseSize('1.5MB')).toBe(1.5 * 1024 * 1024)
    expect(parseSize('2,5 MB')).toBe(2.5 * 1024 * 1024)
  })

  it('rejects a limit it cannot read', () => {
    expect(parseSize('big')).toBeNull()
    expect(parseSize('10')).toBeNull()
    expect(parseSize(-1)).toBeNull()
  })

  it('writes a size for people to read', () => {
    expect(formatSize(512)).toBe('512 bytes')
    expect(formatSize(340 * 1024)).toBe('340 KB')
    expect(formatSize(10 * 1024 * 1024)).toBe('10 MB')
    expect(formatSize(2.4 * 1024 * 1024)).toBe('2,4 MB')
  })
})

describe('accepting files', () => {
  const pdf = { name: 'Proof-of-address.PDF', type: 'application/pdf', size: 3 * 1024 * 1024 }
  const photo = { name: 'salon.jpg', type: 'image/jpeg', size: 800 * 1024 }
  const sheet = { name: 'prices.xlsx', type: 'application/vnd.ms-excel', size: 20 * 1024 }

  it('matches extensions, exact types and whole families', () => {
    expect(acceptsFile(pdf, 'image/*,.pdf')).toBe(true)
    expect(acceptsFile(photo, 'image/*,.pdf')).toBe(true)
    expect(acceptsFile(sheet, 'image/*,.pdf')).toBe(false)
    expect(acceptsFile(pdf, 'application/pdf')).toBe(true)
    expect(acceptsFile(photo, 'application/pdf')).toBe(false)
  })

  it('accepts anything when nothing is asked for', () => {
    expect(acceptsFile(sheet, '')).toBe(true)
    expect(fileProblem(sheet)).toBeNull()
  })

  it('says in plain words why a file is turned away', () => {
    expect(fileProblem(sheet, 'image/*,.pdf', 10 * 1024 * 1024)).toBe(
      'prices.xlsx is not a type of file that can be added here.',
    )
    expect(fileProblem(pdf, 'image/*,.pdf', 2 * 1024 * 1024)).toBe(
      'Proof-of-address.PDF is too big. The limit is 2 MB.',
    )
    expect(fileProblem(pdf, 'image/*,.pdf', 10 * 1024 * 1024)).toBeNull()
  })
})

describe('one-time code boxes', () => {
  const empty = otpCells('', 6)

  it('lays a code out in its boxes', () => {
    expect(otpCells('482', 6)).toEqual(['4', '8', '2', '', '', ''])
    expect(otpCells(null, 4)).toEqual(['', '', '', ''])
    expect(otpCells('12345678', 6)).toEqual(['1', '2', '3', '4', '5', '6'])
  })

  it('keeps only digits', () => {
    expect(otpDigits('48 2-9a1')).toBe('48291')
  })

  it('puts a typed digit in its box and moves on', () => {
    expect(fillOtp(empty, 0, '4')).toEqual({ cells: ['4', '', '', '', '', ''], focus: 1 })
    expect(fillOtp(otpCells('48291', 6), 5, '7')).toEqual({ cells: ['4', '8', '2', '9', '1', '7'], focus: 5 })
  })

  it('fills every box from a pasted code', () => {
    expect(fillOtp(empty, 0, '482 917')).toEqual({ cells: ['4', '8', '2', '9', '1', '7'], focus: 5 })
    expect(fillOtp(empty, 0, '48291799')).toEqual({ cells: ['4', '8', '2', '9', '1', '7'], focus: 5 })
    expect(fillOtp(empty, 0, '482')).toEqual({ cells: ['4', '8', '2', '', '', ''], focus: 3 })
  })

  it('gives the code only when every box is filled', () => {
    expect(otpCode(otpCells('48291', 6))).toBeNull()
    expect(otpCode(otpCells('482917', 6))).toBe('482917')
  })
})
