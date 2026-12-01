import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { joinPath } from '@/lib/path'
import { getKnownExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { getRepoIdFromWorktreeId, getRepoMainWorktreeId } from '../../../../../shared/worktree/id'
import {
  getRepoExecutionHostId,
  parseExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import {
  stairMindmapUrl,
  parseStairMindmapUrl
} from '../../../../../shared/stair/mindmap/mindmap-link'

export async function copyMindmapLink(file: OpenFile): Promise<void> {
  const state = useAppStore.getState()
  const owner =
    file.operationProvenance?.generation.route.executionHostId ??
    getKnownExecutionHostIdForWorktree(state, file.worktreeId)
  const repo = state.repos.find(
    (item) =>
      item.id === getRepoIdFromWorktreeId(file.worktreeId) && getRepoExecutionHostId(item) === owner
  )
  const repository = repo?.gitRemoteIdentity?.canonicalKey
  const url =
    repository &&
    stairMindmapUrl({ repository, projectPath: '', file: file.relativePath.replaceAll('\\', '/') })
  if (!url) {
    toast.error(
      translate(
        'stair.mindmap.noRemote',
        'A portable link requires a registered repository with a Git remote.'
      )
    )
    return
  }
  try {
    await navigator.clipboard.writeText(url)
    toast.success(translate('stair.mindmap.copied', 'Mind map link copied.'))
  } catch {
    toast.error(translate('stair.mindmap.copyFailed', 'Could not copy the mind map link.'))
  }
}

export function openStairMindmapLink(url: string, sourceWorktreeId?: string | null): void {
  const link = parseStairMindmapUrl(url)
  if (!link) {
    toast.error(translate('stair.mindmap.invalidLink', 'Invalid mind map link.'))
    return
  }
  const state = useAppStore.getState()
  const source = sourceWorktreeId ?? state.activeWorktreeId
  const owner = source ? getKnownExecutionHostIdForWorktree(state, source) : null
  const candidates = state.repos.filter(
    (item) =>
      (!source || getRepoExecutionHostId(item) === owner) &&
      item.gitRemoteIdentity?.canonicalKey === link.repository
  )
  if (candidates.length !== 1) {
    toast.error(
      translate(
        'stair.mindmap.repoRequired',
        'The mind map link needs one matching repository on this host.'
      )
    )
    return
  }
  const repo = candidates[0]!
  const hostId = getRepoExecutionHostId(repo)
  const worktreeId = getRepoMainWorktreeId(repo)
  const relativePath = link.projectPath ? `${link.projectPath}/${link.file}` : link.file
  const host = parseExecutionHostId(hostId)
  const runtimeEnvironmentId = host?.kind === 'runtime' ? host.environmentId : null
  state.setActiveWorktree(worktreeId, hostId)
  state.openFile(
    {
      filePath: joinPath(repo.path, relativePath),
      relativePath,
      worktreeId,
      runtimeEnvironmentId,
      language: 'json',
      mode: 'edit'
    },
    { suppressActiveRuntimeFallback: !runtimeEnvironmentId }
  )
}
