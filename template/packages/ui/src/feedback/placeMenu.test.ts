import { describe, expect, it } from 'vitest'
import { placeMenu } from './placeMenu'

const screen = { width: 400, height: 800 }
const menu = { width: 220, height: 160 }

describe('placeMenu', () => {
  it('opens under the trigger, lined up with its start', () => {
    const trigger = { left: 20, right: 120, top: 100, bottom: 130 }
    expect(placeMenu(trigger, menu, screen, 'start')).toEqual({ left: 20, top: 136 })
  })

  it('lines up with the end of the trigger', () => {
    const trigger = { left: 300, right: 380, top: 100, bottom: 130 }
    expect(placeMenu(trigger, menu, screen, 'end')).toEqual({ left: 160, top: 136 })
  })

  it('stays on the screen sideways', () => {
    const nearRight = { left: 300, right: 380, top: 100, bottom: 130 }
    expect(placeMenu(nearRight, menu, screen, 'start').left).toBe(172)
    const nearLeft = { left: 10, right: 60, top: 100, bottom: 130 }
    expect(placeMenu(nearLeft, menu, screen, 'end').left).toBe(8)
  })

  it('opens above the trigger when there is no room below', () => {
    const trigger = { left: 20, right: 120, top: 700, bottom: 730 }
    expect(placeMenu(trigger, menu, screen, 'start').top).toBe(534)
  })

  it('stays below when there is no room above either', () => {
    const trigger = { left: 20, right: 120, top: 40, bottom: 70 }
    expect(placeMenu(trigger, menu, { width: 400, height: 200 }, 'start').top).toBe(76)
  })
})
