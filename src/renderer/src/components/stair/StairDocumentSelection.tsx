import type { RefObject } from 'react'
import type { Editor } from '@tiptap/react'
import {
  captureFileQuoteLocation,
  markdownQuoteStart
} from '../../../../shared/stair/file-quotation'
import { getRichMarkdownCommentBlocks } from '../editor/rich-markdown/review/rich-markdown-comment-blocks'
import { SelectionAddToChatPopover } from '../native-chat/selection-quotes/SelectionAddToChatPopover'
import { chooseStairChat, StairNoteActions } from './StairQuoteActions'
import { markdownQuoteBlock } from './markdown-quote-block'
import type { StairExcerpt } from './stair-citation'

export function StairDocumentSelection({
  rootRef,
  worktreeId,
  filePath,
  editor,
  sourceLineOffset,
  content
}: {
  rootRef: RefObject<HTMLElement | null>
  worktreeId: string
  filePath: string
  editor: Editor | null
  sourceLineOffset: number
  content: string
}) {
  function excerpt(text: string, range: Range): StairExcerpt {
    let start: number | undefined
    if (editor && !editor.isDestroyed && editor.view.dom.contains(range.commonAncestorContainer)) {
      const from = editor.view.posAtDOM(range.startContainer, range.startOffset)
      const to = editor.view.posAtDOM(range.endContainer, range.endOffset)
      const blocks = getRichMarkdownCommentBlocks(editor).filter(
        (b) => from <= b.to && to >= b.from
      )
      const first = blocks[0]
      const last = blocks.at(-1)
      if (first && last) {
        start = markdownQuoteStart(
          content,
          text,
          first.startLine + sourceLineOffset,
          last.endLine + sourceLineOffset,
          markdownQuoteBlock(range, editor.view.nodeDOM(first.from - 1), text)
        )
      }
    }
    return {
      worktreeId,
      text,
      source: { kind: 'file', filePath, ...captureFileQuoteLocation(content, text, start) }
    }
  }
  return (
    <SelectionAddToChatPopover
      rootRef={rootRef}
      enabled={!!worktreeId}
      readQuotable={(root) => {
        const selection = root.ownerDocument.getSelection()
        const body = root.querySelector('.ProseMirror')
        if (!body || !selection || selection.isCollapsed || selection.rangeCount !== 1) {
          return null
        }
        const range = selection.getRangeAt(0)
        const text = selection.toString().trim()
        return body.contains(range.commonAncestorContainer) && text ? { range, text } : null
      }}
      onAdd={(text, rect, range) =>
        chooseStairChat(excerpt(text, range), { x: rect.left, y: rect.bottom })
      }
      extraActions={({ text, range }, dismiss) => (
        <StairNoteActions excerpt={excerpt(text, range)} dismiss={dismiss} />
      )}
    />
  )
}
