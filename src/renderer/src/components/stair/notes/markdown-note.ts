import { useAppStore } from '@/store/index'
import { getEditorFileOperationContext } from '@/lib/editor/file-operations/editor-file-operation-owner'
import {
  assertEditorFileOperationCurrent,
  captureEditorFileOperationProvenance
} from '@/lib/editor/file-operations/editor-file-operation-provenance'
import {
  createRuntimePath,
  writeRuntimeFile
} from '@/runtime/files/mutations/runtime-file-mutation-client'
import { readWorktreeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import { requestSharedMarkdownDocumentList } from '@/components/editor/markdown/documents/markdown-document-list-request'
import {
  normalizeRuntimePathForComparison,
  resolveRuntimePath
} from '../../../../../shared/file-access/cross-platform-path'
import { getDiskBaselineSignature } from '../../../../../shared/file-write/disk-baseline-signature'
import { notePath } from './excerpt'

function workspaceFiles(worktreeId: string) {
  const state = useAppStore.getState()
  const workspace = state.getKnownWorktreeById(worktreeId)
  if (!workspace) {
    throw new Error('The source workspace is no longer open.')
  }
  const operationProvenance = captureEditorFileOperationProvenance(
    state,
    worktreeId,
    undefined,
    false
  )
  const context = getEditorFileOperationContext(
    state,
    { worktreeId, operationProvenance },
    workspace.path
  )
  return {
    context,
    root: workspace.path,
    assertCurrent: () =>
      assertEditorFileOperationCurrent(useAppStore.getState(), worktreeId, operationProvenance)
  }
}

export async function listMarkdownNotes(worktreeId: string): Promise<string[]> {
  const { context, root } = workspaceFiles(worktreeId)
  const docs = await requestSharedMarkdownDocumentList(context, root)
  return docs.map((doc) => doc.relativePath)
}

export async function writeMarkdownNote(
  worktreeId: string,
  path: string,
  create: boolean,
  markdown: string
): Promise<void> {
  const { context, root, assertCurrent } = workspaceFiles(worktreeId)
  const filePath = resolveRuntimePath(root, notePath(path, create))
  if (create) {
    await createRuntimePath(context, filePath, 'file')
    if (!markdown) {
      return
    }
  }
  const file = await readWorktreeFileContent(context, filePath)
  if (file.isBinary || file.readOnly) {
    throw new Error('Choose a writable Markdown file.')
  }
  const pathKey = normalizeRuntimePathForComparison(filePath)
  const check = (): void => {
    assertCurrent()
    if (
      useAppStore
        .getState()
        .openFiles.some(
          (f) =>
            f.isDirty &&
            f.worktreeId === worktreeId &&
            normalizeRuntimePathForComparison(f.filePath) === pathKey
        )
    ) {
      throw new Error('Save your edits to this note first.')
    }
  }
  const gap =
    !file.content || /\r?\n\r?\n$/.test(file.content)
      ? ''
      : file.content.endsWith('\n')
        ? '\n'
        : '\n\n'
  const appended = (gap + markdown).replaceAll('\n', file.content.includes('\r\n') ? '\r\n' : '\n')
  const result = await writeRuntimeFile(
    context,
    filePath,
    file.content + appended,
    undefined,
    {
      expectedSignature: getDiskBaselineSignature(file.content),
      requireLosslessUtf8: true
    },
    check
  )
  if (!result.ok) {
    throw new Error('The note changed on disk. Reopen it and try again.')
  }
}
