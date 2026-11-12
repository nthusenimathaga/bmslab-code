import { expect, test } from 'vitest'
import { contrast, readableOn, textOn } from './color'

test('contrast matches the WCAG figures for black and white', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 1)
})

test('text on the primary colour is white on dark colours and dark on light ones', () => {
  expect(textOn('#18181b')).toBe('#ffffff')
  expect(textOn('#fde047')).toBe('#0a0a0a')
})

test('a colour is darkened on white and lightened on black until it reads', () => {
  const onWhite = readableOn('#fde047', '#ffffff', 4.5)
  expect(contrast(onWhite, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  const onDark = readableOn('#18181b', '#18181b', 3)
  expect(contrast(onDark, '#18181b')).toBeGreaterThanOrEqual(3)
  expect(readableOn('#1d4ed8', '#ffffff', 4.5)).toBe('#1d4ed8')
})
