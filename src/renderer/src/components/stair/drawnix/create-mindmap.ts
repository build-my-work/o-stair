import { loadChunkWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useAppStore } from '@/store/index'
import { createUntitledFileInActiveWorkspace } from '@/store/slices/editor/opening/untitled-file-creation'
import { translate } from '@/i18n/i18n'

export async function createMindmapFile(groupId?: string): Promise<void> {
  await createUntitledFileInActiveWorkspace(
    useAppStore.getState,
    groupId,
    async (context) => {
      const [{ createUntitledMarkdownFile }, { createMindmapDocument }] = await Promise.all([
        loadChunkWithRetry(() => import('@/lib/editor/file-operations/create-untitled-markdown')),
        import('@ttsworld/drawnix/editor')
      ])
      return createUntitledMarkdownFile(
        context.worktreePath,
        context.worktreeId,
        context.connectionId,
        context.target,
        {
          newFile: {
            extension: '.drawnix',
            content: JSON.stringify(
              createMindmapDocument(translate('stair.drawnix.untitled', '# Mind map'))
            )
          },
          operationProvenance: context.operationProvenance,
          expectedSshTargetId: context.expectedSshTargetId,
          expectedSshConnectionGeneration: context.expectedSshConnectionGeneration,
          expectedExecutionHostId: context.expectedExecutionHostId,
          assertOperationCurrent: context.assertOperationCurrent
        }
      )
    },
    translate('stair.drawnix.createFailed', "Couldn't create the mind map.")
  )
}
