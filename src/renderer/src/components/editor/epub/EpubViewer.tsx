import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Contents, Location, Rendition } from 'epubjs'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ReaderActions } from '@/components/stair/ReaderActions'
import {
  consumeStairReaderReveal,
  stairReaderLocatorSchema,
  useStairReaderReveal,
  type StairReadingSelection
} from '@/components/stair/reader-location'
import { createReaderClient, useReadingHighlights } from '@/components/stair/reading-highlights'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import type { FileContent } from '../loading/editor-panel-content-types'
import {
  readFileViewPreference,
  writeFileViewPreference
} from '../view-mode/file-view-preference-storage'
import { loadEpubBook, type EpubBook } from './epub-book'

const FONT_KEY = 'o-stair.epub.font-size.v1'

// EPUB CFI offsets refer to characters; a DOM Range on an element counts child nodes.
function selectedTextRange(contents: Contents): Range | null {
  const selection = contents.window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) {
    return null
  }
  const range = selection.getRangeAt(0).cloneRange()
  if (
    range.startContainer.nodeType !== Node.TEXT_NODE ||
    range.endContainer.nodeType !== Node.TEXT_NODE
  ) {
    const walker = contents.document.createTreeWalker(
      range.commonAncestorContainer,
      NodeFilter.SHOW_TEXT
    )
    let first: Node | null = null
    let last: Node | null = null
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (range.intersectsNode(node) && node.textContent?.length) {
        first ??= node
        last = node
      }
    }
    if (!first || !last) {
      return null
    }
    if (range.startContainer.nodeType !== Node.TEXT_NODE) {
      range.setStart(first, 0)
    }
    if (range.endContainer.nodeType !== Node.TEXT_NODE) {
      range.setEnd(last, last.textContent?.length ?? 0)
    }
  }
  return range
}

function subscribeToRendition(
  view: Rendition,
  events: {
    selected: (cfi: string, contents: Contents) => void
    relocated: (location: Location) => void
    displayed: () => void
    displayError: (cause: unknown) => void
  }
): () => void {
  for (const [name, listener] of Object.entries(events)) {
    view.on(name, listener)
  }
  return () => {
    for (const [name, listener] of Object.entries(events)) {
      view.off(name, listener)
    }
  }
}

export default function EpubViewer(props: {
  fileContent: FileContent
  filePath: string
  relativePath: string
  worktreeId: string
  preferenceKey: string
}) {
  const t = useTranslate()
  const [loaded, setLoaded] = useState<EpubBook | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let closed = false
    let owned: EpubBook | null = null
    setError('')
    setLoaded(null)
    void loadEpubBook(props.fileContent)
      .then((next) => {
        if (closed) {
          next.book.destroy()
        } else {
          owned = next
          setLoaded(next)
        }
      })
      .catch((cause: unknown) => {
        if (!closed) {
          setError(cause instanceof Error ? cause.message : String(cause))
        }
      })
    return () => {
      closed = true
      owned?.book.destroy()
    }
  }, [props.fileContent])
  if (error) {
    return (
      <div role="alert" className="p-4 text-sm">
        {t('stair.epub.openFailed', 'Could not open EPUB.')} {error}
      </div>
    )
  }
  if (!loaded) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        {t('stair.epub.loading', 'Opening EPUB…')}
      </div>
    )
  }
  return <EpubPages key={loaded.revision} {...props} loaded={loaded} />
}

function EpubPages({
  loaded,
  preferenceKey,
  filePath,
  worktreeId,
  relativePath
}: {
  loaded: EpubBook
  preferenceKey: string
  filePath: string
  relativePath: string
  worktreeId: string
}) {
  const t = useTranslate()
  const { book, revision, chapters } = loaded
  const profile = useAppStore((state) => state.activeOrcaProfileId)
  const key = profile ? JSON.stringify([profile, preferenceKey, revision]) : null
  const client = useMemo(
    () => createReaderClient(worktreeId, relativePath, revision),
    [worktreeId, relativePath, revision]
  )
  const marks = useReadingHighlights(client)
  const frame = useRef<HTMLDivElement>(null)
  const [rendition, setRendition] = useState<Rendition | null>(null)
  const [selection, setSelection] = useState<StairReadingSelection | null>(null)
  const [current, setCurrent] = useState('')
  const [percent, setPercent] = useState(100)
  const [error, setError] = useState('')
  const quote = useStairReaderReveal(worktreeId, filePath)
  useEffect(() => {
    if (!frame.current || !key) {
      return
    }
    let active = true
    const target = frame.current
    let dispose: (() => void) | undefined
    void Promise.all([book.opened, client.initial().catch(() => null)])
      .then(([, saved]) => {
        if (!active) {
          return
        }
        const view = book.renderTo(target, {
          width: '100%',
          height: '100%',
          spread: 'none',
          allowScriptedContent: false
        })
        const existingFont = readFileViewPreference(FONT_KEY, key)
        const font =
          typeof existingFont === 'number' && existingFont >= 50 && existingFont <= 200
            ? existingFont
            : 100
        setPercent(font)
        const showError = (cause: unknown) => {
          if (active) {
            setError(cause instanceof Error ? cause.message : String(cause))
          }
        }
        const onLocation = (location: Location) => {
          if (!active || !location?.start?.cfi) {
            return
          }
          setCurrent(location.start.href)
          if (saved) {
            client.saveProgress({
              kind: 'epub',
              cfi: location.start.cfi.replace(/\[[^\]]*\]/g, '')
            })
          }
        }
        const onSelection = (_cfi: string, contents: Contents) => {
          if (!active) {
            return
          }
          const range = selectedTextRange(contents)
          if (!range) {
            setSelection(null)
            return
          }
          const cfi = contents.cfiFromRange(range)
          const text = range.toString().trim().slice(0, 8000)
          const href = book.spine.get(contents.sectionIndex)?.href ?? ''
          const chapter = chapters.find((item) => item.href.split('#')[0] === href)?.label ?? href
          const locator = stairReaderLocatorSchema.safeParse({
            kind: 'epub',
            cfi: cfi.replace(/\[[^\]]*\]/g, ''),
            chapter: chapter.slice(0, 240),
            revision
          })
          setSelection(text && locator.success ? { text, locator: locator.data } : null)
        }
        const onDisplayed = () => {
          if (active) {
            setSelection(null)
          }
        }
        const unsubscribe = subscribeToRendition(view, {
          selected: onSelection,
          relocated: onLocation,
          displayed: onDisplayed,
          displayError: showError
        })
        view.themes.fontSize(`${font}%`)
        const initial = saved?.progress?.kind === 'epub' ? saved.progress.cfi : undefined
        void view
          .display(initial)
          .then(() => {
            if (active) {
              setRendition(view)
            }
          })
          .catch(showError)
        dispose = () => {
          unsubscribe()
          setRendition(null)
          if (book.isOpen) {
            view.destroy()
          }
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(String(cause))
        }
      })
    return () => {
      active = false
      dispose?.()
      client.flush()
    }
  }, [book, key, revision, chapters, client])
  useEffect(() => {
    if (!rendition) {
      return
    }
    const ranges = new Set<string>()
    for (const { locator } of marks.highlights) {
      if (locator.kind === 'epub' && locator.revision === revision && !ranges.has(locator.cfi)) {
        rendition.annotations.highlight(locator.cfi)
        ranges.add(locator.cfi)
      }
    }
    return () => {
      for (const cfi of ranges) {
        rendition.annotations.remove(cfi, 'highlight')
      }
    }
  }, [rendition, marks.highlights, revision])
  const reveal = useCallback(
    (entry: StairReadingSelection) => {
      if (!rendition || entry.locator.kind !== 'epub') {
        return
      }
      const { cfi } = entry.locator
      if (entry.locator.revision !== revision) {
        toast.warning(
          t(
            'stair.reader.sourceChanged',
            'The source file has changed. Your quotation is still available.'
          )
        )
        return
      }
      void rendition
        .display(cfi)
        .then(() => {
          const range = rendition.getRange(cfi)
          if (!range || range.collapsed) {
            throw new Error('EPUB passage has no selectable range.')
          }
          const selected = range.startContainer.ownerDocument?.getSelection()
          selected?.removeAllRanges()
          selected?.addRange(range)
          setSelection(entry)
        })
        .catch(() =>
          toast.error(t('stair.reader.rangeMissing', 'Could not locate the selected passage.'))
        )
    },
    [rendition, revision, t]
  )
  useEffect(() => {
    if (rendition && quote) {
      consumeStairReaderReveal(quote)
      reveal(quote)
    }
  }, [rendition, quote, reveal])
  const resize = (next: number) => {
    if (!rendition || !key) {
      return
    }
    setPercent(next)
    rendition.themes.fontSize(`${next}%`)
    writeFileViewPreference(FONT_KEY, key, next)
  }
  const move = (task: Promise<void> | undefined) => {
    void task?.catch(() => toast.error(t('stair.epub.pageFailed', 'Could not open this chapter.')))
  }
  const selectedChapter = chapters.find((item) => item.href.split('#')[0] === current)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ReaderActions {...{ worktreeId, filePath, selection, marks }} onReveal={reveal} />
      <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1">
        <Button
          size="sm"
          variant="ghost"
          disabled={!rendition}
          onClick={() => move(rendition?.prev())}
        >
          {t('stair.epub.previous', 'Previous')}
        </Button>
        <select
          className="min-w-0 max-w-xs rounded bg-transparent text-sm"
          aria-label={t('stair.epub.contents', 'Contents')}
          value={selectedChapter?.href ?? ''}
          onChange={(event) => move(rendition?.display(event.target.value))}
        >
          {!selectedChapter && (
            <option value="">{current || t('stair.epub.contents', 'Contents')}</option>
          )}
          {chapters.map((item, i) => (
            <option key={item.href + i} value={item.href}>
              {item.label}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant="ghost"
          disabled={!rendition}
          onClick={() => move(rendition?.next())}
        >
          {t('stair.epub.next', 'Next')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('stair.epub.smaller', 'Decrease reading size')}
          disabled={!rendition || percent <= 50}
          onClick={() => resize(percent - 10)}
        >
          {t('stair.epub.smallerSymbol', 'A−')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('stair.epub.larger', 'Increase reading size')}
          disabled={!rendition || percent >= 200}
          onClick={() => resize(percent + 10)}
        >
          {t('stair.epub.largerSymbol', 'A+')}
        </Button>
      </div>
      {error && (
        <div role="alert" className="p-2 text-sm">
          {error}
        </div>
      )}
      <div ref={frame} className="min-h-0 flex-1 overflow-hidden" />
    </div>
  )
}
