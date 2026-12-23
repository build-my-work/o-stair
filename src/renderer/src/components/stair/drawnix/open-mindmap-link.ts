import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { openStairFileSource } from '../open-stair-file-link'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import {
  isStairMindmapLink,
  parseStairMindmapLink,
  resolveLegacyMindmapFile
} from '../../../../../shared/stair/stair-mindmap-link'

export async function openLegacyMindmapLink(
  value: string,
  sourceWorktreeId?: string | null
): Promise<boolean> {
  if (!isStairMindmapLink(value)) {
    return false
  }
  const link = parseStairMindmapLink(value)
  if (!link) {
    toast.error(translate('stair.drawnix.invalidLink', 'This mind map link is invalid.'))
    return true
  }
  const state = useAppStore.getState()
  const worktrees = Object.values(selectWorktreesByRepo(state)).flat()
  const workspaces = worktrees.flatMap((worktree) => {
    if (worktree.isArchived) {
      return []
    }
    const repos = state.repos.filter(
      (repo) =>
        repo.id === worktree.repoId &&
        (!worktree.hostId || getRepoExecutionHostId(repo) === worktree.hostId)
    )
    const repo = repos.length === 1 ? repos[0] : undefined
    const repository = repo?.gitRemoteIdentity?.canonicalKey
    return repository
      ? [
          {
            worktreeId: worktree.id,
            rootPath: worktree.path,
            repository,
            runtimeEnvironmentId: worktree.runtimeOwnerEnvironmentId
          }
        ]
      : []
  })
  const source = resolveLegacyMindmapFile(
    link,
    workspaces,
    sourceWorktreeId ?? state.activeWorktreeId
  )
  if (!source) {
    toast.error(
      translate(
        'stair.drawnix.projectUnavailable',
        'Open the matching project workspace to follow this mind map link.'
      )
    )
    return true
  }
  await openStairFileSource(source)
  return true
}
