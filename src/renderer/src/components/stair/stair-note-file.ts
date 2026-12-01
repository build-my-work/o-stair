import type { RuntimeFileListResult } from '../../../../shared/file-listing/runtime-file-list'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import { useAppStore } from '@/store/index'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  captureFileExplorerOperationGuard,
  getFileExplorerOperationOwner
} from '@/components/right-sidebar/file-explorer/navigation/file-explorer-operation-owner'

export function stairNoteProject(sourceId: string) {
  const state = useAppStore.getState()
  const source = selectKnownWorktreeById(state, sourceId)
  if (!source) {
    throw new Error('The source workspace is unavailable.')
  }
  const sourceOwner = getFileExplorerOperationOwner(sourceId)
  const ownerKey = JSON.stringify(sourceOwner)
  const project =
    source.isMainWorktree || parseWorkspaceKey(sourceId)?.type === 'folder'
      ? source
      : selectWorktreesByRepo(state)[getRepoIdFromWorktreeId(sourceId)]?.find(
          (row) =>
            row.isMainWorktree && JSON.stringify(getFileExplorerOperationOwner(row.id)) === ownerKey
        )
  if (!project) {
    throw new Error('Open the primary workspace to add a project note.')
  }
  return {
    worktreeId: project.id,
    worktreePath: project.path,
    guard: captureFileExplorerOperationGuard(project.id, sourceOwner),
    preference: `stair.note.path:${JSON.stringify([ownerKey, project.id])}`
  }
}

export async function findProjectNotes(
  project: ReturnType<typeof stairNoteProject>,
  query: string,
  signal: AbortSignal
) {
  const { target } = project.guard.assertCurrent()
  const result = await callRuntimeRpc<RuntimeFileListResult>(
    target,
    'files.searchPaths',
    {
      worktree: toRuntimeWorktreeSelector(project.worktreeId),
      query: query.trim() || '.md',
      mode: 'quick-open',
      limit: 64,
      includeIgnored: false
    },
    { signal, timeoutMs: 5000 }
  )
  project.guard.assertCurrent()
  return result.files
    .map((file) => file.relativePath)
    .filter((path) => /\.(md|markdown)$/i.test(path))
}

export async function saveStairNote(
  project: ReturnType<typeof stairNoteProject>,
  relativePath: string,
  markdown: string,
  id: string,
  create: boolean
): Promise<void> {
  const { target, ...expected } = project.guard.assertCurrent()
  await callRuntimeRpc(target, 'files.appendStairNote', {
    worktree: toRuntimeWorktreeSelector(project.worktreeId),
    relativePath,
    markdown,
    id,
    create,
    ...expected
  })
}
