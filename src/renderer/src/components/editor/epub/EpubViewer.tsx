import { useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react'
import type { Contents, Location } from 'epubjs'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { FileContent } from '../loading/editor-panel-content-types'
import type { StairReaderLocator } from '../../../../../shared/stair/stair-file-link'
import { ReaderActions } from '../reader/ReaderActions'
import { captureReadingRange, observeReadingHighlights } from '../reader/reading-range'
import {
  readReaderState,
  useReaderState,
  writeReaderProgress,
  type ReaderProgress
} from '../reader/reader-state'
import { clearReaderReveal, readerSourceKey, useReaderReveal } from '../reader/reader-reveal'
import { normalizeEpubCfi } from './epub-document'
import { useEpubBytes } from './use-epub-bytes'
import { mountEpubReading, type EpubMetadata, type EpubReadingSession } from './epub-rendition'
import { translate } from '@/i18n/i18n'
import { EpubReaderToolbar } from './EpubReaderToolbar'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'

export default function EpubViewer({
  file,
  fileContent
}: {
  file: OpenFile
  fileContent: FileContent
}): React.JSX.Element {
  const t = useTranslate()
  const mountRef = useRef<HTMLDivElement>(null)
  const sessionRef = useRef<EpubReadingSession | null>(null)
  const framesRef = useRef(new Map<number, Contents>())
  const marksRef = useRef<(() => void)[]>([])
  const captureRef = useRef<(() => void) | null>(null)
  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingProgress = useRef<ReaderProgress | null>(null)
  const markName = `stair-reader-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const source = useMemo(
    () => ({
      worktreeId: file.worktreeId,
      filePath: file.filePath,
      relativePath: file.relativePath,
      runtimeEnvironmentId: file.runtimeEnvironmentId
    }),
    [file.worktreeId, file.filePath, file.relativePath, file.runtimeEnvironmentId]
  )
  const stateKey = readerSourceKey(source)
  const saved = useReaderState(stateKey)
  const incomingReveal = useReaderReveal(source)
  const [localReveal, setLocalReveal] = useState<StairReaderLocator | null>(null)
  const reveal = incomingReveal?.locator ?? localReveal
  const [initial] = useState(() => readReaderState(stateKey).progress)
  const [fontSize, setFontSize] = useState(initial?.kind === 'epub' ? initial.fontSize : 100)
  const [zoom, setZoom] = useState(initial?.kind === 'epub' ? initial.zoom : 1)
  const { bytes, error: loadError, retry } = useEpubBytes(fileContent)
  const [metadata, setMetadata] = useState<EpubMetadata | null>(null)
  const title = metadata?.title || file.relativePath
  const chapters = metadata?.chapters ?? []
  const contents = metadata?.contents ?? []
  const [index, setIndex] = useState(initial?.kind === 'epub' ? initial.chapter : 0)
  const [selection, setSelection] = useState<StairReaderLocator | null>(null)
  const [navigationOpen, setNavigationOpen] = useState(false)
  const [frameVersion, setFrameVersion] = useState(0)
  const [viewError, setError] = useState<string | null>(null)
  const error = loadError ?? viewError
  const readingSettings = useEffectEvent(() => ({ fontSize, zoom }))
  const isFixed = metadata?.fixed ?? false
  const openingTarget = useEffectEvent(() => {
    const current = readReaderState(stateKey).progress
    return { progress: current?.kind === 'epub' ? current : null, reveal }
  })
  const chapterLabel = useEffectEvent((chapter: number) =>
    (
      contents.find((entry) => entry.href.split('#')[0] === chapters[chapter]?.href)?.label ||
      `Chapter ${chapter + 1}`
    ).slice(0, 500)
  )

  const flushProgress = useCallback(() => {
    if (progressTimer.current !== null) {
      clearTimeout(progressTimer.current)
    }
    progressTimer.current = null
    const progress = pendingProgress.current
    pendingProgress.current = null
    if (progress) {
      try {
        writeReaderProgress(stateKey, progress)
      } catch {
        toast.error(translate('stair.reader.saveFailed', 'The reading state could not be saved.'))
      }
    }
  }, [stateKey])

  useEffect(() => {
    const mount = mountRef.current
    if (!bytes || !mount) {
      return
    }
    let disposed = false
    let restoring = true
    const frames = framesRef.current
    const chapterEvents = new Map<number, AbortController>()
    const save = (): void => {
      if (restoring || disposed) {
        return
      }
      const location = session.location()?.start
      if (!location) {
        return
      }
      const frame = frames.get(location.index)?.window.frameElement
      const container = mount.querySelector<HTMLElement>('.epub-container')
      if (!frame?.isConnected || !container?.clientHeight) {
        return
      }
      const offset = Math.max(
        0,
        container.getBoundingClientRect().top - frame.getBoundingClientRect().top
      )
      const cfi = normalizeEpubCfi(location.cfi)
      pendingProgress.current = {
        kind: 'epub',
        chapter: location.index,
        offset,
        ...readingSettings(),
        ...(cfi ? { cfi } : {})
      }
      if (progressTimer.current !== null) {
        clearTimeout(progressTimer.current)
      }
      progressTimer.current = setTimeout(flushProgress, 300)
    }
    captureRef.current = save
    const attach = (frame: Contents): void => {
      if (disposed) {
        return
      }
      frames.set(frame.sectionIndex, frame)
      chapterEvents.get(frame.sectionIndex)?.abort()
      const frameEvents = new AbortController()
      chapterEvents.set(frame.sectionIndex, frameEvents)
      const document = frame.document
      const readSelection = (): void => {
        const range = captureReadingRange(document.body)
        if (!range) {
          setSelection(null)
          return
        }
        const selectedRange = document.getSelection()?.getRangeAt(0)
        const cfi = selectedRange ? normalizeEpubCfi(frame.cfiFromRange(selectedRange)) : undefined
        const chapter = frame.sectionIndex
        setSelection({
          ...range,
          kind: 'epub',
          chapter,
          label: chapterLabel(chapter),
          ...(cfi ? { cfi } : {})
        })
      }
      document.addEventListener('mouseup', readSelection, { signal: frameEvents.signal })
      document.addEventListener('keyup', readSelection, { signal: frameEvents.signal })
      document.addEventListener(
        'click',
        (event) => {
          const view = document.defaultView
          const target = event.target
          const anchor = view && target instanceof view.Element ? target.closest('a[href]') : null
          const href = anchor?.getAttribute('href')
          if (href && /^(?:https?:|mailto:)/i.test(href)) {
            event.preventDefault()
            event.stopImmediatePropagation()
            if (/^https?:\/\//i.test(href)) {
              openAppHttpLink(href, { worktreeId: file.worktreeId, event })
            }
          }
        },
        { capture: true, signal: frameEvents.signal }
      )
      setFrameVersion((version) => version + 1)
    }
    const relocated = (location: Location): void => {
      setIndex(location.start.index)
      save()
    }
    setMetadata(null)
    setError(null)
    const session = mountEpubReading({
      mount,
      bytes,
      onMetadata: setMetadata,
      onContent: attach,
      onLocation: relocated,
      onError: (cause) =>
        setError(
          cause instanceof Error ? cause.message : 'The EPUB chapter could not be displayed.'
        )
    })
    sessionRef.current = session
    const { progress, reveal: initialReveal } = openingTarget()
    const target =
      initialReveal?.kind === 'epub'
        ? (initialReveal.cfi ?? initialReveal.chapter)
        : (progress?.cfi ?? progress?.chapter ?? undefined)
    void session
      .display(target)
      .catch(() => (disposed ? undefined : session.display(progress?.chapter ?? 0)))
      .then(() => {
        if (disposed) {
          return
        }
        restoring = false
        if (progress && !progress.cfi && !initialReveal) {
          const container = mount.querySelector<HTMLElement>('.epub-container')
          if (container) {
            container.scrollTop += progress.offset
          }
        }
      })
      .catch((cause: unknown) => {
        if (!disposed) {
          setError(cause instanceof Error ? cause.message : 'The EPUB could not be displayed.')
        }
      })
    const prune = new MutationObserver(() => {
      let removed = false
      for (const [chapter, frame] of frames) {
        if (mount.contains(frame.window.frameElement)) {
          continue
        }
        frames.delete(chapter)
        chapterEvents.get(chapter)?.abort()
        chapterEvents.delete(chapter)
        removed = true
      }
      if (removed) {
        setFrameVersion((version) => version + 1)
      }
    })
    prune.observe(mount, { childList: true, subtree: true })
    window.addEventListener('beforeunload', flushProgress)
    return () => {
      save()
      disposed = true
      flushProgress()
      window.removeEventListener('beforeunload', flushProgress)
      prune.disconnect()
      for (const controller of chapterEvents.values()) {
        controller.abort()
      }
      session.dispose()
      if (sessionRef.current === session) {
        sessionRef.current = null
      }
      captureRef.current = null
      frames.clear()
    }
  }, [bytes, flushProgress, file.worktreeId])

  useEffect(() => {
    const session = sessionRef.current
    if (!session) {
      return
    }
    if (!isFixed) {
      session.fontSize(fontSize)
    }
    for (const frame of framesRef.current.values()) {
      if (isFixed) {
        frame.window.frameElement?.parentElement?.style.setProperty('zoom', String(zoom))
      } else {
        frame.document.documentElement.style.setProperty('zoom', String(zoom))
      }
    }
    captureRef.current?.()
  }, [fontSize, zoom, isFixed, frameVersion])

  useEffect(() => {
    for (const clear of marksRef.current) {
      clear()
    }
    marksRef.current = []
    for (const [chapter, frame] of framesRef.current) {
      const highlights = saved.highlights.filter(
        (entry) => entry.locator.kind === 'epub' && entry.locator.chapter === chapter
      )
      const target = reveal?.kind === 'epub' && reveal.chapter === chapter ? reveal : undefined
      marksRef.current.push(
        observeReadingHighlights(
          frame.document.body,
          `${markName}-${chapter}`,
          highlights.map((entry) => entry.locator),
          target,
          () => {
            setLocalReveal(null)
            if (incomingReveal) {
              clearReaderReveal(source, incomingReveal.id)
            }
          }
        )
      )
    }
    return () => {
      for (const clear of marksRef.current) {
        clear()
      }
      marksRef.current = []
    }
  }, [saved.highlights, reveal, incomingReveal, frameVersion, markName, source])

  useEffect(() => {
    if (reveal?.kind !== 'epub' || !sessionRef.current) {
      return
    }
    void sessionRef.current.display(reveal.cfi ?? reveal.chapter).catch(() => {
      toast.error(
        t('stair.reader.passageUnavailable', 'The original passage is no longer available.')
      )
    })
  }, [reveal, bytes, t])

  const navigate = (target: string | number): void => {
    setSelection(null)
    const session = sessionRef.current
    if (session) {
      void session.display(target).catch(() => setError('The EPUB chapter could not be displayed.'))
    }
  }
  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <ReaderActions
        source={source}
        stateKey={stateKey}
        title={title}
        selection={selection}
        onReveal={setLocalReveal}
      />
      <div className="relative flex min-h-0 flex-1">
        {navigationOpen ? (
          <nav
            aria-label={t('stair.reader.contents', 'Contents')}
            className="w-56 shrink-0 overflow-y-auto scrollbar-sleek border-r p-2"
          >
            {contents.map((entry, position) => (
              <button
                key={`${entry.href}-${position}`}
                type="button"
                className="block w-full rounded-md px-2 py-1 text-left text-xs hover:bg-accent"
                style={{ paddingInlineStart: `${8 + entry.depth * 12}px` }}
                onClick={() => navigate(entry.href)}
              >
                {entry.label}
              </button>
            ))}
          </nav>
        ) : null}
        <div
          ref={mountRef}
          className="relative min-w-0 flex-1 overflow-hidden"
          data-stair-epub-reader=""
        />
        {!metadata && !error ? (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-background text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t('stair.reader.loading', 'Opening book…')}
          </div>
        ) : null}
        {error ? (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background p-6 text-center text-sm text-muted-foreground"
          >
            <p>{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setError(null)
                retry()
              }}
            >
              {t('stair.reader.retry', 'Retry')}
            </Button>
          </div>
        ) : null}
      </div>
      <EpubReaderToolbar
        navigationOpen={navigationOpen}
        setNavigationOpen={setNavigationOpen}
        index={index}
        chapterCount={chapters.length}
        navigate={navigate}
        fixed={Boolean(isFixed)}
        fontSize={fontSize}
        setFontSize={setFontSize}
        zoom={zoom}
        setZoom={setZoom}
        title={title}
      />
    </div>
  )
}
