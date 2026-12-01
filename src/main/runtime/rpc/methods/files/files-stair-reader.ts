import { defineMethod, type RpcContext } from '../../core'
import {
  StairReaderRead,
  StairReaderUpdate
} from '../../../../../shared/rpc-contract/filesystem/stair-reader-params'
import { normalizeRuntimeRelativePath } from '../../../files/paths/runtime-relative-paths'
import { assertRuntimeFileMutationExpectation } from '../../../files/file-mutation-expectation'
import type { z } from 'zod'

async function resolveBook(params: z.infer<typeof StairReaderRead>, { runtime }: RpcContext) {
  const target = await runtime.resolveRuntimeFileTarget(params.worktree)
  assertRuntimeFileMutationExpectation(
    target.executionHostId,
    params.expectedExecutionHostId,
    params.expectedSshTargetId,
    params.expectedSshConnectionGeneration
  )
  const directory = runtime.requireStore().getProfileStorageDirectory?.()
  if (!directory) {
    throw new Error('The host profile is unavailable.')
  }
  const relativePath = normalizeRuntimeRelativePath(params.relativePath, target.worktree.path)
  const key = JSON.stringify([
    target.executionHostId,
    target.worktree.id,
    target.worktree.path,
    relativePath,
    params.revision
  ])
  return { directory, key }
}

export const STAIR_READER_METHODS = [
  defineMethod({
    name: 'files.stairReaderRead',
    permission: 'workspace',
    params: StairReaderRead,
    handler: async (params, context) => {
      const { directory, key } = await resolveBook(params, context)
      const { readStairReaderState } = await import('../../../files/stair-reader-store')
      return readStairReaderState(directory, key)
    }
  }),
  defineMethod({
    name: 'files.stairReaderUpdate',
    permission: 'workspace',
    params: StairReaderUpdate,
    handler: async (params, context) => {
      const { directory, key } = await resolveBook(params, context)
      const { change } = params
      const kind = params.relativePath.toLowerCase().endsWith('.pdf') ? 'pdf' : 'epub'
      if (
        (change.kind === 'progress' && change.progress.kind !== kind) ||
        (change.kind === 'highlight' &&
          (change.highlight.locator.kind !== kind ||
            change.highlight.locator.revision !== params.revision))
      ) {
        throw new Error('The reading location does not belong to this book.')
      }
      const { updateStairReaderState } = await import('../../../files/stair-reader-store')
      return updateStairReaderState(directory, key, change)
    }
  })
]
