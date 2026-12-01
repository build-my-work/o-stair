import { addQuoteToWorkspaceChat } from '../../selection-quotes/native-chat-workspace-selection'
import { requestNativeChatComposerFocus } from '../../composer/focus/native-chat-composer-focus-intent'
import { useAppStore } from '@/store/index'
import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  NativeChatForkContext,
  NativeChatSideChatForkPointContext
} from './native-chat-fork-context'
import type {
  NativeChatSideChatForkOffer,
  NativeChatSideChatForkPoint
} from './native-chat-side-chat-fork-point'
import type { NativeChatForkSurface } from './use-native-chat-fork'

/** `/btw`: fork the chat through its newest finished response and ask there, beside the chat. */
export type NativeChatSideChat = {
  /** Why no side chat can start now. */
  notReadyReason: string | null
  /** The newest finished response a fork can copy through now; a running reply never is one. */
  finishedForkItemId: string | null
  /** Starts one; the reason when it can't start now, else whether it started (with a question:
   *  whether the question went out). */
  open: (
    question: string,
    draft?: { text: string; mayFocus: () => boolean }
  ) => Promise<{ refused: string } | { started: boolean }>
  /** The transcript's newest response that offers Fork, as drawn. */
  reportForkPoint: (point: NativeChatSideChatForkPoint) => void
}

/** Undefined where Orca can't fork this chat, so `/btw` stays the agent's. */
export function useNativeChatSideChat(
  fork: NativeChatForkSurface | undefined,
  worktreeId: string | null,
  sourceSessionId: string
): NativeChatSideChat | undefined {
  // Nothing drawn yet means no response to fork through.
  const [point, reportForkPoint] = useState<NativeChatSideChatForkPoint>({ kind: 'no-reply' })
  const lastSideChat = useRef<{ sourceSessionId: string; sessionId: string } | null>(null)
  const t = useTranslate()
  return useMemo(() => {
    if (!fork) {
      return undefined
    }
    // A rewind may have dropped the reported response before the list said so.
    const finishedForkItemId =
      point.kind === 'ready' && fork.forkableItemIds.has(point.throughItemId)
        ? point.throughItemId
        : null
    const start = (): { refused: string } | { throughItemId: string } => {
      // Another fork from this chat is still opening.
      if (fork.support.kind === 'unknown' || fork.pendingItemId !== null) {
        return {
          refused: t(
            'components.native-chat.sideChat.notReady',
            'Side chats are not ready yet. Try again in a moment.'
          )
        }
      }
      return finishedForkItemId
        ? { throughItemId: finishedForkItemId }
        : { refused: sideChatRefusal(point.kind === 'ready' ? { kind: 'no-reply' } : point, t) }
    }
    const now = start()
    return {
      notReadyReason: 'refused' in now ? now.refused : null,
      finishedForkItemId,
      reportForkPoint,
      open: async (question, draft) => {
        const existing = lastSideChat.current
        if (draft && worktreeId && existing?.sourceSessionId === sourceSessionId) {
          const tab = useAppStore
            .getState()
            .unifiedTabsByWorktree[worktreeId]?.find((tab) => tab.entityId === existing.sessionId)
          if (
            tab &&
            addQuoteToWorkspaceChat(
              worktreeId,
              { kind: 'structured-session', sessionId: existing.sessionId },
              draft.text
            )
          ) {
            requestNativeChatComposerFocus(tab.id)
            return { started: true }
          }
        }
        const next = start()
        if ('refused' in next) {
          return next
        }
        const outcome = await fork.request(
          next.throughItemId,
          draft ? { draft: draft.text, mayFocus: draft.mayFocus } : question ? { question } : {}
        )
        if (draft && outcome?.chat) {
          lastSideChat.current = { sourceSessionId, sessionId: outcome.chat.sessionId }
        }
        return { started: question ? outcome?.question === 'sent' : outcome?.chat !== undefined }
      }
    }
  }, [fork, point, t, worktreeId, sourceSessionId])
}

/** What the transcript needs to find the response `/btw` forks through; undefined where nothing
 *  listens, so it does no fork work at all. */
export function useNativeChatSideChatForkOffer(
  latestTurnKey: string | undefined
): NativeChatSideChatForkOffer | undefined {
  const fork = useContext(NativeChatForkContext)
  const listening = useContext(NativeChatSideChatForkPointContext) !== undefined
  const mode = fork?.support.kind === 'known' ? fork.support.fork : undefined
  const inheritedOriginal =
    fork?.support.kind === 'known' && fork.support.inheritedOriginal === true
  const forkableItemIds = fork?.forkableItemIds
  const contextFloorSequence = fork?.contextFloorSequence
  const inheritedThroughSequence = fork?.inheritedThroughSequence
  return useMemo(
    () =>
      listening && mode && forkableItemIds && contextFloorSequence !== undefined
        ? {
            chat: {
              support: { kind: 'known', fork: mode, inheritedOriginal },
              contextFloorSequence,
              forkableItemIds,
              inheritedThroughSequence
            },
            latestTurnKey
          }
        : undefined,
    [
      contextFloorSequence,
      forkableItemIds,
      inheritedThroughSequence,
      inheritedOriginal,
      latestTurnKey,
      listening,
      mode
    ]
  )
}

/** Tells `/btw` where the drawn transcript offers Fork, each time that changes. */
export function useNativeChatSideChatForkPointReport(
  point: NativeChatSideChatForkPoint | null
): void {
  const report = useContext(NativeChatSideChatForkPointContext)
  const kind = point?.kind
  const throughItemId = point?.kind === 'ready' ? point.throughItemId : undefined
  useLayoutEffect(() => {
    if (kind === 'ready' && throughItemId) {
      report?.({ kind, throughItemId })
    } else if (kind === 'reply-running' || kind === 'no-reply') {
      report?.({ kind })
    }
  }, [kind, report, throughItemId])
  // An unmounted transcript (an empty conversation) has nothing to fork.
  useLayoutEffect(() => () => report?.({ kind: 'no-reply' }), [report])
}

function sideChatRefusal(
  point: Exclude<NativeChatSideChatForkPoint, { kind: 'ready' }>,
  t: Translate
): string {
  if (point.kind === 'reply-running') {
    return t('components.native-chat.sideChat.replyRunning', 'Available when this reply finishes.')
  }
  return t('components.native-chat.sideChat.noReply', 'Available after the first reply.')
}
