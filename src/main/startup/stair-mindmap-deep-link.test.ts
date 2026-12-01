import { describe, expect, it } from 'vitest'
import { DeepLinkState } from './deep-link-state'

describe('O Stair macOS links', () => {
  it('hands the link from a cold launch to the active instance exactly once', () => {
    const url =
      'ostair://mindmap?repository=example.com%2Fowner%2Frepo&project=&file=Maps%2FLesson.drawnix'
    const cold = new DeepLinkState()
    expect(cold.accepts(url)).toBe(true)
    expect(cold.capture(['O Stair', url])).toBe(true)
    const active = new DeepLinkState()
    expect(active.capture(cold.drainArguments())).toBe(true)
    expect(cold.drainArguments()).toEqual([])
    expect(active.consumeStairLink()).toBe(url)
    expect(active.consumeStairLink()).toBeNull()
  })

  it('opens a saved source citation by its profile-local identifier', () => {
    const url = 'ostair://source/c40b0d5b-3819-4924-b3a4-75fe03d13bd4'
    const state = new DeepLinkState()
    expect(state.capture([url])).toBe(true)
    expect(state.consumeStairLink()).toBe(url)
    expect(state.consumeStairLink()).toBeNull()
    expect(state.capture(['ostair://source/../../example'])).toBe(false)
  })

  it('leaves a malformed or unrelated link unclaimed', () => {
    const state = new DeepLinkState()
    expect(
      state.capture([
        'ostair://mindmap?repository=owner%2Frepo&project=&file=..%2Fmap.drawnix',
        'ostair://settings'
      ])
    ).toBe(false)
    expect(state.consumeStairLink()).toBeNull()
  })
})
