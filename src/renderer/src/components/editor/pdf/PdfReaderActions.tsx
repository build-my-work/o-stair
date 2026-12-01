import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { EventBus, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import { ReaderActions } from '@/components/stair/ReaderActions'
import {
  consumeStairReaderReveal,
  useStairReaderReveal,
  type StairReadingSelection
} from '@/components/stair/reader-location'
import { useReadingHighlights, type StairReaderClient } from '@/components/stair/reading-highlights'
import { useTranslate } from '@/i18n/use-translate'
import { capturePdfPassage, findPdfPassage } from './pdf-reading-range'

export type PdfReadingDocument = {
  viewer: PDFViewer
  eventBus: EventBus
  revision: string
  client: StairReaderClient | null
  root: HTMLDivElement
}

export function PdfReaderActions({
  worktreeId,
  filePath,
  reading
}: {
  worktreeId: string
  filePath: string
  reading: PdfReadingDocument
}) {
  const t = useTranslate()
  const marks = useReadingHighlights(reading.client)
  const [selection, setSelection] = useState<StairReadingSelection | null>(null)
  const show = useRef<StairReadingSelection | null>(null)
  const quote = useStairReaderReveal(worktreeId, filePath)
  const highlightName = `stair-pdf-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const { viewer, eventBus, root, revision } = reading
  const locate = useCallback(() => {
    const locator = show.current?.locator
    if (locator?.kind !== 'pdf') {
      return
    }
    const range = findPdfPassage(root, locator)
    if (!range) {
      return
    }
    show.current = null
    const selected = root.ownerDocument.getSelection()
    selected?.removeAllRanges()
    selected?.addRange(range)
    range.startContainer.parentElement?.scrollIntoView({ block: 'center' })
    setSelection(capturePdfPassage(root, revision))
  }, [root, revision])
  const reveal = useCallback(
    (target: StairReadingSelection) => {
      if (target.locator.kind !== 'pdf') {
        return
      }
      if (target.locator.revision !== revision || target.locator.page > viewer.pagesCount) {
        toast.warning(
          t(
            'stair.reader.sourceChanged',
            'The source file has changed. Your quotation is still available.'
          )
        )
        return
      }
      eventBus.dispatch('stairreaderreveal', { source: viewer })
      show.current = target
      viewer.scrollPageIntoView({ pageNumber: target.locator.page })
      locate()
    },
    [eventBus, locate, revision, t, viewer]
  )
  useEffect(() => {
    if (!quote) {
      return
    }
    // Page views are allocated during pagesinit, after the React toolbar can mount.
    const open = () => {
      consumeStairReaderReveal(quote)
      reveal(quote)
    }
    if (viewer.getPageView(0)) {
      open()
    } else {
      eventBus.on('pagesinit', open)
    }
    return () => eventBus.off('pagesinit', open)
  }, [eventBus, quote, reveal, viewer])
  useEffect(() => {
    const doc = root.ownerDocument
    const capture = () => {
      const anchor = doc.getSelection()?.anchorNode
      if (anchor && root.contains(anchor)) {
        setSelection(capturePdfPassage(root, revision))
      }
    }
    doc.addEventListener('selectionchange', capture)
    return () => doc.removeEventListener('selectionchange', capture)
  }, [root, revision])
  useEffect(() => {
    const style = root.ownerDocument.createElement('style')
    style.textContent = `::highlight(${highlightName}){background-color:Mark;color:MarkText}`
    root.ownerDocument.head.append(style)
    const paint = () => {
      const ranges = marks.highlights.flatMap(({ locator }) => {
        const range =
          locator.kind === 'pdf' && locator.revision === revision
            ? findPdfPassage(root, locator)
            : null
        return range ? [range] : []
      })
      CSS.highlights.set(highlightName, new Highlight(...ranges))
      locate()
    }
    eventBus.on('textlayerrendered', paint)
    paint()
    return () => {
      eventBus.off('textlayerrendered', paint)
      CSS.highlights.delete(highlightName)
      style.remove()
    }
  }, [root, revision, locate, eventBus, highlightName, marks.highlights])
  return <ReaderActions {...{ worktreeId, filePath, selection, marks }} onReveal={reveal} />
}
