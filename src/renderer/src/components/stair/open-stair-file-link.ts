import { toast } from 'sonner'
import { parseStairFileLink, type StairFileLink } from '../../../../shared/stair/stair-file-link'
import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { relativePathInsideRoot } from '../../../../shared/file-access/cross-platform-path'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { resolveWorkspaceDirectory } from '@/lib/workspace/paths/workspace-directory'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { toRuntimeExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { afterPendingEntityTabs } from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'
import { scheduleEditorLineReveal } from '@/store/slices/editor/focus/editor-focus-reveal'
import { joinPath } from '@/lib/path'
import { requestReaderReveal } from '../editor/reader/reader-reveal'
import { translate } from '@/i18n/i18n'

export async function openStairFileSource(link: StairFileLink): Promise<void> {
  const state = useAppStore.getState()
  const executionHostId = link.runtimeEnvironmentId
    ? toRuntimeExecutionHostId(link.runtimeEnvironmentId)
    : undefined
  const root = resolveWorkspaceDirectory(state, link.worktreeId, executionHostId)
  if (!root) {
    toast.error(
      translate('stair.links.workspaceUnavailable', 'The source workspace is not available.')
    )
    return
  }
  const filePath = joinPath(root, link.relativePath)
  if (relativePathInsideRoot(root, filePath) === null) {
    return
  }
  const activation = activateAndRevealWorkspace(link.worktreeId, { executionHostId })
  if (activation === false) {
    return
  }
  if (link.reader) {
    requestReaderReveal(link, link.reader)
  }
  const fileId = await appStoreActions.openFile(
    {
      filePath,
      relativePath: link.relativePath,
      worktreeId: link.worktreeId,
      runtimeEnvironmentId: link.runtimeEnvironmentId,
      language: detectLanguage(link.relativePath),
      mode: 'edit'
    },
    { focusEditor: true, preview: false, suppressActiveRuntimeFallback: true }
  )
  if (fileId && link.line) {
    appStoreActions.setMarkdownViewMode(fileId, 'source')
    afterPendingEntityTabs(link.worktreeId, fileId, () =>
      scheduleEditorLineReveal(useAppStore.getState, filePath, link.line!, link.column, fileId)
    )
  }
}

export async function openStairFileLink(value: string): Promise<boolean> {
  const link = parseStairFileLink(value)
  if (!link) {
    return false
  }
  await openStairFileSource(link)
  return true
}
