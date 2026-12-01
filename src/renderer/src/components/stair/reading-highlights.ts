import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  STAIR_HIGHLIGHT_LIMIT,
  STAIR_HIGHLIGHT_TEXT_LIMIT,
  type StairReaderChange,
  type StairReaderProgress,
  type StairReaderState,
  type StairReadingHighlight
} from '../../../../shared/stair/reader-state'
import {
  captureFileExplorerOperationGuard,
  getFileExplorerOperationOwner,
  type FileExplorerOperationGuard
} from '@/components/right-sidebar/file-explorer/navigation/file-explorer-operation-owner'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import type { StairReadingSelection } from './reader-location'

export function createReaderClient(worktreeId: string, relativePath: string, revision: string) {
  const owner = getFileExplorerOperationOwner(worktreeId)
  let guard: FileExplorerOperationGuard | undefined
  const worktree = toRuntimeWorktreeSelector(worktreeId)
  const read = async (change?: StairReaderChange) => {
    guard ??= captureFileExplorerOperationGuard(
      worktreeId,
      owner.kind === 'unresolved' ? getFileExplorerOperationOwner(worktreeId) : owner
    )
    const { target, ...expected } = guard.assertCurrent()
    const params = { worktree, relativePath, revision, ...expected }
    const result = change
      ? await callRuntimeRpc<StairReaderState>(target, 'files.stairReaderUpdate', {
          ...params,
          change
        })
      : await callRuntimeRpc<StairReaderState>(target, 'files.stairReaderRead', params)
    guard.assertCurrent()
    return result
  }
  let initial: Promise<StairReaderState> | null = null
  let pending: StairReaderProgress | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let last: StairReaderProgress | null = null
  let writes = Promise.resolve()
  function flush() {
    clearTimeout(timer)
    timer = undefined
    const progress = pending
    pending = null
    if (progress) {
      writes = writes
        .then(async () => {
          await read({ kind: 'progress', progress })
        })
        .catch(() => {
          last = null
          toast.error(translate('stair.reader.progressFailed', 'Could not save reading progress.'))
        })
    }
  }
  return {
    initial: () =>
      (initial ??= read().catch((error: unknown) => {
        initial = null
        throw error
      })),
    read,
    saveProgress: (progress: StairReaderProgress) => {
      if (JSON.stringify(last) === JSON.stringify(progress)) {
        return
      }
      last = progress
      pending = progress
      timer ??= setTimeout(flush, 400)
    },
    flush
  }
}

export type StairReaderClient = ReturnType<typeof createReaderClient>

export function useReadingHighlights(client: StairReaderClient | null) {
  const t = useTranslate()
  const [highlights, setHighlights] = useState<StairReadingHighlight[]>([])
  const [generation, setGeneration] = useState(0)
  const refresh = useCallback(() => setGeneration((version) => version + 1), [])
  useEffect(() => {
    if (!client) {
      setHighlights([])
      return
    }
    let active = true
    const load = generation === 0 ? client.initial() : client.read()
    void load
      .then((state) => {
        if (active) {
          setHighlights(state.highlights)
        }
      })
      .catch(() => {
        if (active) {
          toast.error(t('stair.reader.readFailed', 'Could not load highlights.'))
        }
      })
    return () => {
      active = false
    }
  }, [client, generation, t])
  useEffect(() => {
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])
  async function change(update: StairReaderChange) {
    if (!client) {
      return
    }
    try {
      await client.read(update)
      refresh()
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t('stair.reader.saveFailed', 'Could not save highlight.')
      )
    }
  }
  return {
    highlights,
    refresh,
    add: (selection: StairReadingSelection) => {
      if (highlights.length >= STAIR_HIGHLIGHT_LIMIT) {
        toast.error(t('stair.reader.limit', 'Remove a highlight before adding another.'))
        return
      }
      return change({
        kind: 'highlight',
        highlight: {
          id: createNonSecureContextUuid(),
          text: selection.text.slice(0, STAIR_HIGHLIGHT_TEXT_LIMIT),
          locator: selection.locator
        }
      })
    },
    remove: (id: string) => change({ kind: 'remove', id })
  }
}
