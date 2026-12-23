import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useAppStore } from '@/store/index'
import {
  relativePathInsideRoot,
  resolveRuntimePath
} from '../../../../../shared/file-access/cross-platform-path'
import { buildStairFileLink } from '../../../../../shared/stair/stair-file-link'
import type { NoteExcerpt } from './excerpt'

export type NoteRequest = { worktreeId: string; excerpt?: NoteExcerpt }
type StairDialogRequest = NoteRequest | { notionProject: RuntimeClientTarget }
let current: StairDialogRequest | null = null
const listeners = new Set<() => void>()

export function subscribeToStairDialog(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function getStairDialog(): StairDialogRequest | null {
  return current
}

export function showStairDialog(request: StairDialogRequest | null): void {
  current = request
  listeners.forEach((listener) => listener())
}

export function addNote(excerpt: NoteExcerpt): void {
  showStairDialog({ worktreeId: excerpt.worktreeId, excerpt })
}

export function addFileNote(
  worktreeId: string,
  relativePath: string,
  text: string,
  line?: number
): void {
  const workspace = useAppStore.getState().getKnownWorktreeById(worktreeId)
  if (workspace) {
    relativePath = relativePathInsideRoot(workspace.path, relativePath) ?? relativePath
  }
  let url: string | undefined
  if (workspace && relativePath) {
    try {
      url = buildStairFileLink({
        worktreeId,
        filePath: resolveRuntimePath(workspace.path, relativePath),
        relativePath,
        runtimeEnvironmentId: workspace.runtimeOwnerEnvironmentId ?? null,
        line
      })
    } catch {
      // A diff or an external file may have no linkable workspace path.
    }
  }
  addNote({ worktreeId, title: relativePath, location: line ? `L${line}` : undefined, url, text })
}
