import { expect, it } from 'vitest'
import { getPlatformUserDataPath } from './metadata'

it('uses the macOS O Stair profile for CLI runtime discovery', () => {
  expect(getPlatformUserDataPath('darwin', '/Users/example')).toBe(
    '/Users/example/Library/Application Support/o-stair'
  )
})
