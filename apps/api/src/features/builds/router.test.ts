import { describe, expect, it } from 'vitest'
import { sizeByRules } from './router'

describe('the request router’s rules', () => {
  it('call a change to wording or looks small', () => {
    for (const ask of ['Make the heading bigger', 'Change the accent colour to navy', 'Fix the typo on the home page title', 'Rename the label to “Cellphone”']) {
      expect(sizeByRules(ask), ask).toBe('small')
    }
  })

  it('call anything that adds behaviour or data standard', () => {
    for (const ask of ['Add a page for gift vouchers', 'Let clients pay a deposit', 'Send an SMS reminder the day before', 'Change the text and add a new field for birthdays']) {
      expect(sizeByRules(ask), ask).toBe('standard')
    }
  })

  it('call a long request or one with a file standard', () => {
    expect(sizeByRules('Make the heading bigger', { attachment: { key: 'k', name: 'logo.png', type: 'image/png' } })).toBe('standard')
    expect(sizeByRules(`Make it nicer. ${'Please. '.repeat(60)}`)).toBe('standard')
  })

  it('leave what they cannot tell to the model', () => {
    expect(sizeByRules('It feels a bit off, can you sort it out?')).toBeNull()
  })
})
