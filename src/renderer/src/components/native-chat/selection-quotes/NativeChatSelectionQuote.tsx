import type { RefObject } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { StairNoteActions, chooseStairChat } from '@/components/stair/StairQuoteActions'
import { stairQuoteMarkdown, type StairExcerpt } from '@/components/stair/stair-citation'
import type { NativeChatSideChat } from '../messages/actions/use-native-chat-side-chat'
import { useAppStore } from '../../../store/index'
import type { NativeChatComposerHandle } from '../composer/native-chat-composer-types'
import {
  formatNativeChatQuote,
  readNativeChatQuotableSelection
} from '../../../../../shared/native-chat/input/quotes/native-chat-quote-selection'
import { readNativeChatTranscriptSelection } from './native-chat-transcript-selection'
import { SelectionAddToChatPopover } from './SelectionAddToChatPopover'

function copyTranscriptSelectionOnSelect(root: HTMLElement): void {
  if (!useAppStore.getState().settings?.terminalClipboardOnSelect) {
    return
  }
  const text = readNativeChatTranscriptSelection(root)
  if (text) {
    // Swallowed like the terminal's copy on select: a failed copy leaves the selection to retry.
    void window.api.ui.writeClipboardText(text).catch(() => {})
  }
}

/** A box a selection is quoted into: chat's composer, or an item's comment box. */
export type NativeChatQuoteTarget = Pick<NativeChatComposerHandle, 'acceptsText' | 'appendText'>

/** The quote target of a box built on chat's composer. */
export function composerQuoteTarget(
  composer: RefObject<NativeChatComposerHandle | null>
): NativeChatQuoteTarget {
  return {
    acceptsText: () => composer.current?.acceptsText() === true,
    appendText: (text, options) => composer.current?.appendText(text, options)
  }
}

export type StairChatSource = {
  worktreeId: string
  sessionId: string
  tabId: string
  sideChat?: NativeChatSideChat
}

function excerptAt(
  chat: StairChatSource | undefined,
  text: string,
  range: Range
): StairExcerpt | null {
  const element =
    range.startContainer instanceof Element
      ? range.startContainer
      : range.startContainer.parentElement
  const itemId = element?.closest<HTMLElement>('[data-native-chat-message-id]')?.dataset
    .nativeChatMessageId
  if (!chat || !itemId) {
    return null
  }
  return {
    worktreeId: chat.worktreeId,
    text,
    source: { kind: 'chat', itemId, tabId: chat.tabId, sessionId: chat.sessionId }
  }
}

export function NativeChatSelectionQuote({
  rootRef,
  composerRef,
  enabled,
  stairChat
}: {
  rootRef: RefObject<HTMLElement | null>
  composerRef: RefObject<NativeChatQuoteTarget | null>
  enabled: boolean
  stairChat?: StairChatSource
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <SelectionAddToChatPopover
      rootRef={rootRef}
      enabled={enabled}
      readQuotable={(root) =>
        composerRef.current?.acceptsText() ? readNativeChatQuotableSelection(root) : null
      }
      onSelectionSettled={copyTranscriptSelectionOnSelect}
      onAdd={(text, _button, range) => {
        try {
          const quote = excerptAt(stairChat, text, range)
          composerRef.current?.appendText(
            quote ? stairQuoteMarkdown(quote) : formatNativeChatQuote(text)
          )
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : t('stair.note.failed', 'Could not save the selection.')
          )
        }
      }}
      extraActions={
        stairChat &&
        (({ text, range }, dismiss) => {
          const quote = excerptAt(stairChat, text, range)
          if (!quote) {
            return null
          }
          const side = stairChat.sideChat
          const openSide = async () => {
            if (!side) {
              return
            }
            const mayFocus = () => {
              const selection = window.getSelection()
              if (!selection || selection.isCollapsed || !selection.rangeCount) {
                return true
              }
              const now = selection.getRangeAt(0)
              return (
                now.compareBoundaryPoints(Range.START_TO_START, range) === 0 &&
                now.compareBoundaryPoints(Range.END_TO_END, range) === 0
              )
            }
            try {
              const result = await side.open('', { text: stairQuoteMarkdown(quote), mayFocus })
              if ('refused' in result) {
                toast.error(result.refused)
              } else if (result.started) {
                dismiss()
              }
            } catch (error) {
              toast.error(
                error instanceof Error
                  ? error.message
                  : t('stair.chat.side.failed', 'Could not open side chat.')
              )
            }
          }
          return (
            <>
              {side && (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={!!side.notReadyReason}
                  title={side.notReadyReason ?? undefined}
                  onClick={() => void openSide()}
                >
                  {t('stair.chat.ask', 'Ask in side chat')}
                </Button>
              )}
              <Button
                size="xs"
                variant="ghost"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  dismiss()
                  chooseStairChat(quote, { x: rect.left, y: rect.bottom })
                }}
              >
                {t('stair.chat.other', 'Another chat…')}
              </Button>
              <StairNoteActions excerpt={quote} dismiss={dismiss} />
            </>
          )
        })
      }
    />
  )
}
