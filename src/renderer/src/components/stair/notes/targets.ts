import { useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import {
  getDefaultNotionNote,
  setDefaultNotionNote,
  projectForNotionWorkspace
} from '../notion/notion-client'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { NotionNoteTarget } from '../../../../../shared/stair/notion'
import { notePath } from './excerpt'

export type NoteTarget =
  | { kind: 'markdown'; path: string }
  | { kind: 'notion'; page: NotionNoteTarget }

export function targetLabel(target: NoteTarget): string {
  return target.kind === 'markdown' ? target.path : target.page.title
}

function projectKey(id: string, hostId: ExecutionHostId): string {
  return `stair.note.${JSON.stringify([hostId, id])}`
}

function keyFor(worktreeId: string): string | undefined {
  const state = useAppStore.getState()
  const workspace = state.getKnownWorktreeById(worktreeId)
  if (!workspace) {
    return
  }
  const project = projectForNotionWorkspace(state, worktreeId)
  return projectKey(
    project?.id ?? workspace.projectId ?? workspace.repoId,
    getExecutionHostIdForWorktree(state, worktreeId)
  )
}

const eventName = 'stair-note-target-changed'
function subscribe(change: () => void): () => void {
  window.addEventListener('storage', change)
  window.addEventListener(eventName, change)
  return () => {
    window.removeEventListener('storage', change)
    window.removeEventListener(eventName, change)
  }
}

export function useNoteTarget(worktreeId: string): NoteTarget | null {
  const binding = useAppStoreFields(
    ['projects', 'projectHostSetups', 'folderWorkspaces'],
    (state) => projectForNotionWorkspace(state, worktreeId)?.config?.notion
  )
  const raw = useSyncExternalStore(subscribe, () => {
    const key = keyFor(worktreeId)
    return key ? localStorage.getItem(key) : null
  })
  const page = binding?.defaultNote
  if (
    binding &&
    page &&
    page.rootPageId === binding.rootPageId &&
    page.serverId === binding.serverId
  ) {
    return { kind: 'notion', page }
  }
  if (!raw) {
    return null
  }
  try {
    return { kind: 'markdown', path: notePath(raw, false) }
  } catch {
    return null
  }
}

export function clearRememberedNoteForProject(projectId: string, hostId: ExecutionHostId): void {
  localStorage.removeItem(projectKey(projectId, hostId))
  window.dispatchEvent(new Event(eventName))
}

export async function rememberNote(worktreeId: string, target: NoteTarget): Promise<void> {
  const key = keyFor(worktreeId)
  if (!key) {
    throw new Error('The source workspace is no longer open.')
  }
  if (target.kind === 'notion') {
    await setDefaultNotionNote(worktreeId, target.page)
    localStorage.removeItem(key)
  } else {
    if (getDefaultNotionNote(worktreeId)) {
      await setDefaultNotionNote(worktreeId, undefined)
    }
    localStorage.setItem(key, target.path)
  }
  window.dispatchEvent(new Event(eventName))
}
