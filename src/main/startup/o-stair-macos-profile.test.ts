import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { join } from 'node:path'
import { getDevInstanceIdentity } from './profile-startup/dev-instance-identity'

const { setPath, getSwitchValue } = vi.hoisted(() => ({
  setPath: vi.fn(),
  getSwitchValue: vi.fn(() => '')
}))
vi.mock('electron', () => ({
  app: {
    getPath: () => '/Users/example/Library/Application Support',
    setPath,
    commandLine: { getSwitchValue }
  }
}))

describe.skipIf(process.platform !== 'darwin')('O Stair macOS profile isolation', () => {
  beforeEach(() => {
    vi.stubEnv('ORCA_E2E_USER_DATA_DIR', '')
    vi.stubEnv('ORCA_DEV_USER_DATA_PATH', '')
    setPath.mockClear()
    getSwitchValue.mockReturnValue('')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('gives packaged Electron its independent data directory', async () => {
    const { configureDevUserDataPath } = await import('./configure-process')
    configureDevUserDataPath(false)
    const expected = join('/Users/example', 'Library', 'Application Support', 'o-stair')
    expect(setPath).toHaveBeenCalledWith('userData', expected)
    expect(getDevInstanceIdentity(false).appName).toBe('O Stair')
  })

  it('keeps a development launch in a separate profile', async () => {
    const { configureDevUserDataPath } = await import('./configure-process')
    configureDevUserDataPath(true)
    expect(setPath).toHaveBeenCalledWith(
      'userData',
      '/Users/example/Library/Application Support/o-stair-dev'
    )
  })

  it('respects an explicit Electron user data directory', async () => {
    const { configureDevUserDataPath } = await import('./configure-process')
    getSwitchValue.mockReturnValue('/tmp/explicit-profile')
    configureDevUserDataPath(false)
    expect(setPath).not.toHaveBeenCalled()
  })
})
