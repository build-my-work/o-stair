import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import { EMPTY_DRAWNIX } from '../../../../../../shared/stair/mindmap/drawnix-format'
import {
  assertFileWriteApplied,
  missingOrIdenticalPrecondition
} from '../../../../../../shared/file-write/file-write-disk-precondition'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { detectLanguage } from '../../../../../../shared/editor-language/editor-language-detect'
import { dirname, joinPath } from '@/lib/path'
import { extractIpcErrorMessage, renameFileOnDisk } from '@/lib/editor/file-operations/rename-file'
import type { InlineInput } from './file-explorer-inline-input-row'
import type { TreeNode } from '../tree/file-explorer-types'
import type { FileExplorerRowProjection } from '../tree/file-explorer-row-projection'
import { commitFileExplorerOp } from './fileExplorerUndoRedo'
import {
  createRuntimePath,
  writeRuntimeFile,
  deleteRuntimePath
} from '@/runtime/files/mutations/runtime-file-mutation-client'
import {
  captureFileExplorerOperationGuard,
  getFileExplorerOperationOwner
} from '../navigation/file-explorer-operation-owner'
import { translate } from '@/i18n/i18n'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'

type UseFileExplorerInlineInputParams = {
  activeWorktreeId: string | null
  worktreePath: string | null
  displayRootPath?: string | null
  expanded: Set<string>
  rowProjection: FileExplorerRowProjection
  scrollRef: React.RefObject<HTMLDivElement | null>
  refreshDir: (dirPath: string) => Promise<void>
}

type UseFileExplorerInlineInputResult = {
  inlineInput: InlineInput | null
  inlineInputIndex: number
  startNew: (type: 'file' | 'folder' | 'mindmap', parentPath: string, depth: number) => void
  startRename: (node: TreeNode) => void
  dismissInlineInput: () => void
  handleInlineSubmit: (value: string) => void
}

/** Positions creation input under the displayed root while retaining true workspace paths for edits and undo. */
export function useFileExplorerInlineInput({
  activeWorktreeId,
  worktreePath,
  displayRootPath = worktreePath,
  expanded,
  rowProjection,
  scrollRef,
  refreshDir
}: UseFileExplorerInlineInputParams): UseFileExplorerInlineInputResult {
  const toggleDir = useAppStore((s) => s.toggleDir)
  const openFile = useAppStore((s) => s.openFile)
  const [inlineInput, setInlineInput] = useState<InlineInput | null>(null)
  const scrollFocusFrameRef = useRef<number | null>(null)

  const cancelScrollFocusFrame = useCallback((): void => {
    if (scrollFocusFrameRef.current === null) {
      return
    }
    cancelAnimationFrame(scrollFocusFrameRef.current)
    scrollFocusFrameRef.current = null
  }, [])

  useEffect(() => cancelScrollFocusFrame, [cancelScrollFocusFrame])

  const scheduleScrollFocus = useCallback((): void => {
    cancelScrollFocusFrame()
    scrollFocusFrameRef.current = requestAnimationFrame(() => {
      scrollFocusFrameRef.current = null
      scrollRef.current?.focus()
    })
  }, [cancelScrollFocusFrame, scrollRef])

  const inlineInputIndex = useMemo(() => {
    if (!inlineInput || inlineInput.type === 'rename') {
      return -1
    }
    return rowProjection.getInsertIndexAfterSubtree(inlineInput.parentPath, displayRootPath)
  }, [inlineInput, rowProjection, displayRootPath])

  const startNew = useCallback(
    (type: 'file' | 'folder' | 'mindmap', parentPath: string, depth: number) => {
      if (activeWorktreeId && parentPath !== displayRootPath && !expanded.has(parentPath)) {
        toggleDir(activeWorktreeId, parentPath)
      }
      setInlineInput({
        parentPath,
        type,
        depth,
        operationOwner: getFileExplorerOperationOwner(activeWorktreeId)
      })
    },
    [activeWorktreeId, displayRootPath, expanded, toggleDir]
  )

  const startRename = useCallback(
    (node: TreeNode) =>
      setInlineInput({
        parentPath: dirname(node.path),
        type: 'rename',
        depth: node.depth,
        existingName: node.name,
        existingPath: node.path,
        operationOwner: node.operationOwner
      }),
    []
  )

  const dismissInlineInput = useCallback(() => {
    setInlineInput(null)
    scheduleScrollFocus()
  }, [scheduleScrollFocus])

  const handleInlineSubmit = useCallback(
    (value: string) => {
      if (!inlineInput || !value.trim() || !activeWorktreeId || !worktreePath) {
        setInlineInput(null)
        return
      }
      const enteredName = value.trim()
      const name =
        inlineInput.type === 'mindmap' && !/\.drawnix$/i.test(enteredName)
          ? `${enteredName}.drawnix`
          : enteredName
      if (inlineInput.type === 'rename' && name === inlineInput.existingName) {
        setInlineInput(null)
        return
      }
      const run = async (): Promise<void> => {
        if (inlineInput.type === 'rename' && inlineInput.existingPath) {
          await renameFileOnDisk({
            oldPath: inlineInput.existingPath,
            newName: name,
            worktreeId: activeWorktreeId,
            worktreePath,
            operationOwner: inlineInput.operationOwner,
            refreshDir
          })
        } else {
          const fullPath = joinPath(inlineInput.parentPath, name)
          try {
            const operationGuard = captureFileExplorerOperationGuard(
              activeWorktreeId,
              inlineInput.operationOwner
            )
            const operationRoute = operationGuard.route
            const fileContext = {
              target: operationRoute.target,
              worktreeId: activeWorktreeId,
              worktreePath,
              connectionId: operationRoute.connectionId,
              expectedExecutionHostId: operationRoute.expectedExecutionHostId,
              expectedSshTargetId: operationRoute.expectedSshTargetId,
              expectedSshConnectionGeneration: operationRoute.expectedSshConnectionGeneration
            }
            operationGuard.assertCurrent()
            const createFile = async (): Promise<void> => {
              const currentRoute = operationGuard.assertCurrent()
              const context = {
                ...fileContext,
                target: currentRoute.target,
                connectionId: currentRoute.connectionId
              }
              if (!/\.drawnix$/i.test(fullPath)) {
                await createRuntimePath(context, fullPath, 'file')
                return
              }
              const written = await writeRuntimeFile(
                context,
                fullPath,
                EMPTY_DRAWNIX,
                undefined,
                missingOrIdenticalPrecondition(EMPTY_DRAWNIX)
              )
              assertFileWriteApplied(written)
              if (written.ok && written.unchanged) {
                throw new Error(
                  translate('stair.mindmap.exists', 'A mind map already exists at this path.')
                )
              }
            }
            await (inlineInput.type === 'folder'
              ? createRuntimePath(fileContext, fullPath, 'directory')
              : createFile())
            const parentForRefresh = inlineInput.parentPath
            if (inlineInput.type === 'folder') {
              commitFileExplorerOp({
                undo: async () => {
                  const currentRoute = operationGuard.assertCurrent()
                  await deleteRuntimePath(
                    {
                      ...fileContext,
                      target: currentRoute.target,
                      connectionId: currentRoute.connectionId
                    },
                    fullPath,
                    true
                  )
                  await refreshDir(parentForRefresh)
                },
                redo: async () => {
                  const currentRoute = operationGuard.assertCurrent()
                  await createRuntimePath(
                    {
                      ...fileContext,
                      target: currentRoute.target,
                      connectionId: currentRoute.connectionId
                    },
                    fullPath,
                    'directory'
                  )
                  await refreshDir(parentForRefresh)
                }
              })
            } else {
              commitFileExplorerOp({
                undo: async () => {
                  const currentRoute = operationGuard.assertCurrent()
                  await deleteRuntimePath(
                    {
                      ...fileContext,
                      target: currentRoute.target,
                      connectionId: currentRoute.connectionId
                    },
                    fullPath
                  )
                  await refreshDir(parentForRefresh)
                },
                redo: async () => {
                  await createFile()
                  await refreshDir(parentForRefresh)
                }
              })
            }
            await refreshDir(inlineInput.parentPath)
            if (inlineInput.type !== 'folder') {
              const runtimeEnvironmentId = runtimeTargetEnvironmentId(fileContext.target)
              openFile(
                {
                  filePath: fullPath,
                  relativePath: worktreePath ? fullPath.slice(worktreePath.length + 1) : name,
                  worktreeId: activeWorktreeId,
                  runtimeEnvironmentId: runtimeEnvironmentId ?? undefined,
                  language: detectLanguage(name),
                  mode: 'edit'
                },
                { suppressActiveRuntimeFallback: runtimeEnvironmentId === null }
              )
            }
          } catch (err) {
            await refreshDir(inlineInput.parentPath)
            toast.error(
              extractIpcErrorMessage(
                err,
                translate(
                  'components.toastFallbacks.fileCreateFailed',
                  "Failed to create '{{name}}'.",
                  { name }
                )
              )
            )
          }
        }
      }
      void run()
      setInlineInput(null)
      scheduleScrollFocus()
    },
    [inlineInput, activeWorktreeId, worktreePath, refreshDir, openFile, scheduleScrollFocus]
  )

  return {
    inlineInput,
    inlineInputIndex,
    startNew,
    startRename,
    dismissInlineInput,
    handleInlineSubmit
  }
}
