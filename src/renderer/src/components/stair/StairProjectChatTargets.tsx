import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import { getFileExplorerOperationOwnerFromState } from '@/components/right-sidebar/file-explorer/navigation/file-explorer-operation-owner'
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { addQuoteToWorkspaceChat } from '../native-chat/selection-quotes/native-chat-workspace-selection'

function siblingWorktrees(state: AppState, sourceId: string) {
  const owner = getFileExplorerOperationOwnerFromState(state, sourceId)
  if (owner.kind === 'unresolved') {
    return []
  }
  const rows = selectWorktreesByRepo(state)[getRepoIdFromWorktreeId(sourceId)] ?? []
  return rows.filter(
    (row) =>
      row.id !== sourceId &&
      JSON.stringify(getFileExplorerOperationOwnerFromState(state, row.id, row.hostId)) ===
        JSON.stringify(owner) &&
      state.unifiedTabsByWorktree[row.id]?.some((tab) => tab.contentType === 'agent-session')
  )
}

export function StairProjectChatTargets({ sourceId, quote }: { sourceId: string; quote: string }) {
  const siblings = useAppStore(useShallow((state) => siblingWorktrees(state, sourceId)))
  return siblings.map((worktree) => (
    <DropdownMenuSub key={worktree.id}>
      <DropdownMenuSubTrigger>{worktree.displayName || worktree.path}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <SiblingChats worktreeId={worktree.id} sourceId={sourceId} quote={quote} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  ))
}

function SiblingChats({
  sourceId,
  worktreeId,
  quote
}: {
  sourceId: string
  worktreeId: string
  quote: string
}) {
  const tabs = useAppStore(
    useShallow(
      (state) =>
        state.unifiedTabsByWorktree[worktreeId]?.filter(
          (tab) => tab.contentType === 'agent-session'
        ) ?? []
    )
  )
  return tabs.map((tab) => (
    <DropdownMenuItem
      key={tab.id}
      onSelect={() => {
        const state = useAppStore.getState()
        const target = siblingWorktrees(state, sourceId).find(
          (worktree) => worktree.id === worktreeId
        )
        if (
          !target ||
          !state.unifiedTabsByWorktree[worktreeId]?.some((current) => current.id === tab.id)
        ) {
          return
        }
        state.setActiveWorktree(worktreeId, target.hostId)
        addQuoteToWorkspaceChat(
          worktreeId,
          { kind: 'structured-session', sessionId: tab.entityId },
          quote
        )
      }}
    >
      {tab.label}
    </DropdownMenuItem>
  ))
}
