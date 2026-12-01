import { STAIR_READER_METHODS } from './files-stair-reader'
import { defineMethod } from '../../core'
import { AppendStairNote } from '../../../../../shared/rpc-contract/filesystem/stair-note-params'
import { requireLocalRuntimeFileRoute } from '../../../files/file-target'
import { assertRuntimeFileMutationExpectation } from '../../../files/file-mutation-expectation'
import {
  MindmapRead,
  MindmapCreate,
  MindmapUpdate
} from '../../../../../shared/rpc-contract/filesystem/mindmap-params'

export const STAIR_FILE_METHODS = [
  ...STAIR_READER_METHODS,
  defineMethod({
    name: 'files.appendStairNote',
    permission: 'workspace',
    params: AppendStairNote,
    handler: async (params, { runtime }) => {
      const target = await runtime.resolveRuntimeFileTarget(params.worktree)
      assertRuntimeFileMutationExpectation(
        target.executionHostId,
        params.expectedExecutionHostId,
        params.expectedSshTargetId,
        params.expectedSshConnectionGeneration
      )
      requireLocalRuntimeFileRoute(target)
      const { appendWorkspaceNote } = await import('../../../files/stair-note-append')
      await appendWorkspaceNote(
        target.worktree.path,
        params.relativePath,
        params.markdown,
        params.id,
        params.create
      )
      return { ok: true }
    }
  }),
  defineMethod({
    name: 'files.mindmapRead',
    permission: 'workspace',
    params: MindmapRead,
    handler: async (params, { runtime }) =>
      (await import('../../../files/mindmap-documents')).readMindmap(runtime, params)
  }),
  defineMethod({
    name: 'files.mindmapCreate',
    permission: 'workspace',
    params: MindmapCreate,
    handler: async (params, { runtime }) =>
      (await import('../../../files/mindmap-documents')).createMindmap(runtime, params)
  }),
  defineMethod({
    name: 'files.mindmapUpdate',
    permission: 'workspace',
    params: MindmapUpdate,
    handler: async (params, { runtime }) =>
      (await import('../../../files/mindmap-documents')).updateMindmap(runtime, params)
  })
]
