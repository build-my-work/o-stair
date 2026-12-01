// Pin before layout; scrollMessageToTop releases the bottom pin so streaming cannot undo the jump; release once to avoid repeated scrolling or blocking diff reveals.

import { findDomTextSearchRanges } from '@/lib/text-search/dom-text-search-highlights'
import {
  nativeChatFindGeometry,
  nativeChatFindScrollDelta
} from '../find/native-chat-find-visibility'
import { useLayoutEffect, useRef } from 'react'
import { nativeChatSlotIndexOf } from '../../conversation/slots/native-chat-transcript-slot-selection'
import type { NativeChatTranscriptSlot } from '../../conversation/slots/native-chat-transcript-slots'

/** The transcript window's own slot row; an expanded tool run nests rows with the same `data-index`. */
export function nativeChatTranscriptSlotRow(
  scrollRoot: HTMLElement | null,
  index: number
): HTMLElement | null {
  const transcriptWindow = scrollRoot?.querySelector('[data-native-chat-window]')
  for (const child of transcriptWindow?.children ?? []) {
    if (child instanceof HTMLElement && child.dataset.index === String(index)) {
      return child
    }
  }
  return null
}

const QUOTE_SOURCE = '[data-native-chat-quote-source]'
const QUOTE_EXCLUDED =
  '[data-native-chat-secret], [data-native-chat-find-skip], [hidden], [aria-hidden="true"], .sr-only, button, input, textarea, select, [contenteditable="true"]'

function selectQuotedPassage(
  row: HTMLElement,
  scroller: HTMLElement,
  messageId: string,
  text: string
): void {
  // A single virtual slot sometimes contains multiple messages and tool rows.
  const sources = [...row.querySelectorAll<HTMLElement>(QUOTE_SOURCE)].filter(
    (source) =>
      source.closest<HTMLElement>('[data-native-chat-message-id]')?.dataset.nativeChatMessageId ===
        messageId &&
      !source.closest(QUOTE_EXCLUDED) &&
      source.textContent?.includes(text)
  )
  if (sources.length !== 1) {
    return
  }
  const source = sources[0]
  const [range] = findDomTextSearchRanges(source, text, {
    uniqueQuotation: true,
    joinedTextSelector: QUOTE_SOURCE
  })
  if (
    !range ||
    [...source.querySelectorAll(`${QUOTE_EXCLUDED}, [data-native-chat-message-id]`)].some(
      (element) => range.intersectsNode(element)
    )
  ) {
    return
  }
  const geometry = nativeChatFindGeometry(scroller)
  if (geometry.clippedAway(range)) {
    return
  }
  const selection = source.ownerDocument.getSelection()
  if (!selection) {
    return
  }
  // Give the transcript focus before selecting; the newly revealed pane otherwise focuses its composer and collapses the range.
  scroller.focus({ preventScroll: true })
  selection.removeAllRanges()
  selection.addRange(range)
  geometry.scrollIntoBoxes(range)
  const view = scroller.getBoundingClientRect()
  if (!geometry.inView(range, null)) {
    scroller.scrollTop += nativeChatFindScrollDelta(range.getBoundingClientRect(), view, null)
  }
}

export type NativeChatRailJump = {
  messageId: string
  requestId: number
  fromLink?: true
  offset?: number
  quotation?: string
}

export function useNativeChatRailJumpLanding({
  railJump,
  slots,
  scrollRef,
  scrollMessageToTop,
  onActivate,
  onScroll,
  release
}: {
  railJump: NativeChatRailJump | null
  slots: readonly NativeChatTranscriptSlot[]
  scrollRef: React.RefObject<HTMLDivElement | null>
  scrollMessageToTop: (element: HTMLElement, edge?: 'start', inset?: number) => void
  onActivate: (id: string) => void
  onScroll?: () => void
  release: (request: null) => void
}): void {
  const servicedRef = useRef(0)
  useLayoutEffect(() => {
    if (railJump === null || servicedRef.current === railJump.requestId) {
      return
    }
    servicedRef.current = railJump.requestId
    const index = nativeChatSlotIndexOf(slots, railJump.messageId)
    // The message left the transcript: nothing to scroll to or light.
    if (index < 0) {
      release(null)
      return
    }
    const row = nativeChatTranscriptSlotRow(scrollRef.current, index)
    if (row) {
      onScroll?.()
      scrollMessageToTop(row, 'start', railJump.offset)
      if (railJump.quotation && scrollRef.current) {
        selectQuotedPassage(row, scrollRef.current, railJump.messageId, railJump.quotation)
      }
    }
    onActivate(railJump.messageId)
    release(null)
  }, [onActivate, onScroll, railJump, release, scrollMessageToTop, scrollRef, slots])
}
