import { useEffect, useId, useState, type RefObject } from 'react'
import type { EventBus, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import type {
  StairFileSource,
  StairReaderLocator
} from '../../../../../shared/stair/stair-file-link'
import { captureReadingRange, observeReadingHighlights } from '../reader/reading-range'
import { clearReaderReveal, readerSourceKey, useReaderReveal } from '../reader/reader-reveal'
import { useReaderState } from '../reader/reader-state'

export function usePdfReading({
  source,
  containerRef,
  viewerRef,
  eventBusRef,
  documentVersion
}: {
  source: StairFileSource | null
  containerRef: RefObject<HTMLDivElement | null>
  viewerRef: RefObject<PDFViewer | null>
  eventBusRef: RefObject<EventBus | null>
  documentVersion: number
}) {
  const stateKey = source ? readerSourceKey(source) : null
  const state = useReaderState(stateKey)
  const incoming = useReaderReveal(source)
  const [localReveal, setLocalReveal] = useState<StairReaderLocator | null>(null)
  const reveal = incoming?.locator ?? localReveal
  const [selection, setSelection] = useState<StairReaderLocator | null>(null)
  const markName = `stair-pdf-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    const read = (): void => {
      const selected = container.ownerDocument.getSelection()
      const page =
        selected?.anchorNode?.parentElement?.closest<HTMLElement>('.page[data-page-number]')
      const root = page?.querySelector<HTMLElement>('.textLayer')
      const range = root && captureReadingRange(root)
      const number = Number(page?.dataset.pageNumber)
      if (!range || !Number.isInteger(number) || number < 1) {
        setSelection(null)
        return
      }
      const pageLabel = viewerRef.current?.getPageView(number - 1)?.pageLabel
      setSelection({
        ...range,
        kind: 'pdf',
        page: number,
        label: `Page ${pageLabel || number}`.slice(0, 500)
      })
    }
    container.addEventListener('mouseup', read)
    container.addEventListener('keyup', read)
    return () => {
      container.removeEventListener('mouseup', read)
      container.removeEventListener('keyup', read)
    }
  }, [containerRef, viewerRef])

  useEffect(() => {
    const viewer = viewerRef.current
    const bus = eventBusRef.current
    if (!viewer || reveal?.kind !== 'pdf') {
      return
    }
    const show = (): void => {
      if (reveal.page > viewer.pagesCount) {
        return
      }
      viewer.currentPageNumber = reveal.page
      viewer.update()
    }
    bus?.on('pagesinit', show)
    if (viewer.pagesCount > 0) {
      show()
    }
    return () => bus?.off('pagesinit', show)
  }, [reveal, documentVersion, viewerRef, eventBusRef])

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    const painted = new Map<HTMLElement, () => void>()
    const sync = (): void => {
      for (const [root, dispose] of painted) {
        if (!container.contains(root)) {
          dispose()
          painted.delete(root)
        }
      }
      for (const page of container.querySelectorAll<HTMLElement>('.page[data-page-number]')) {
        const root = page.querySelector<HTMLElement>('.textLayer')
        if (!root || painted.has(root)) {
          continue
        }
        const number = Number(page.dataset.pageNumber)
        const highlights = state.highlights.filter(
          (entry) => entry.locator.kind === 'pdf' && entry.locator.page === number
        )
        const target = reveal?.kind === 'pdf' && reveal.page === number ? reveal : undefined
        const dispose = observeReadingHighlights(
          root,
          `${markName}-${number}`,
          highlights.map((entry) => entry.locator),
          target,
          () => {
            setLocalReveal(null)
            if (source && incoming) {
              clearReaderReveal(source, incoming.id)
            }
          }
        )
        painted.set(root, dispose)
      }
    }
    const observer = new MutationObserver(sync)
    observer.observe(container, { childList: true, subtree: true })
    sync()
    return () => {
      observer.disconnect()
      for (const dispose of painted.values()) {
        dispose()
      }
    }
  }, [state.highlights, reveal, incoming, documentVersion, source, containerRef, markName])

  return { stateKey, selection, onReveal: setLocalReveal }
}
