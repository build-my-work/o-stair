import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { expect, it } from 'vitest'
import { LOCAL_BUILD_COMPATIBILITY_CONTRACT } from '../../shared/remote-runtime/orcad-distribution/local-build-compatibility-contract'
import { loadLocalBuildCandidate } from './local-build-candidate'

it.skipIf(process.platform !== 'darwin')(
  'opens the O Stair ZIP and refuses another app identity',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'o-stair-local-build-'))
    const manifest = join(root, 'latest-mac.yml')
    const version = '1.2.3'
    async function writeBuild(appId: string) {
      const zip = new JSZip()
      zip.file(
        'O Stair.app/Contents/Resources/orca-local-build.json',
        JSON.stringify({
          ...LOCAL_BUILD_COMPATIBILITY_CONTRACT,
          appId,
          version,
          buildId: 'test-build',
          commit: 'test-commit',
          platform: 'darwin',
          architecture: 'arm64'
        })
      )
      const bytes = await zip.generateAsync({ type: 'nodebuffer' })
      const url = 'O-Stair-arm64.zip'
      await writeFile(join(root, url), bytes)
      await writeFile(
        manifest,
        JSON.stringify({
          version,
          files: [
            {
              url,
              size: bytes.length,
              sha512: createHash('sha512').update(bytes).digest('base64')
            }
          ]
        })
      )
    }
    try {
      await writeBuild('com.ostair.desktop')
      const candidate = await loadLocalBuildCandidate(manifest, 'arm64')
      try {
        expect(candidate.compatibility.appId).toBe('com.ostair.desktop')
      } finally {
        await candidate.close()
      }
      await writeBuild('com.stablyai.orca')
      await expect(loadLocalBuildCandidate(manifest, 'arm64')).rejects.toThrow('compatibility')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
)
