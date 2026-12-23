import type { Book, Contents, Location, Rendition } from 'epubjs'
import type { NavItem } from 'epubjs/types/navigation'
import { openEpubDocument } from './epub-document'

export type EpubMetadata = {
  title: string
  fixed: boolean
  contents: { href: string; label: string; depth: number }[]
  chapters: { index: number; href: string; linear: boolean }[]
}

function flattenContents(items: NavItem[], depth = 0): EpubMetadata['contents'] {
  return items.flatMap((entry) => [
    { href: entry.href, label: entry.label.trim(), depth },
    ...flattenContents(entry.subitems ?? [], depth + 1)
  ])
}

export function mountEpubReading({
  mount,
  bytes,
  onMetadata,
  onContent,
  onLocation,
  onError
}: {
  mount: HTMLDivElement
  bytes: Uint8Array
  onMetadata: (metadata: EpubMetadata) => void
  onContent: (contents: Contents) => void
  onLocation: (location: Location) => void
  onError: (cause: unknown) => void
}) {
  let disposed = false
  let book: Book | null = null
  let rendition: Rendition | null = null
  let resize: ResizeObserver | null = null
  const attach = (contents: Contents): void => {
    if (!disposed) {
      onContent(contents)
    }
  }
  const relocate = (location: Location): void => {
    if (!disposed) {
      onLocation(location)
    }
  }
  const fail = (cause: unknown): void => {
    if (!disposed) {
      onError(cause)
    }
  }
  const ready = (async () => {
    book = await openEpubDocument(bytes)
    if (disposed) {
      return
    }
    const chapters: EpubMetadata['chapters'] = []
    book.spine.each((section: { index: number; href: string; linear: boolean }) => {
      chapters.push({ index: section.index, href: section.href, linear: section.linear })
    })
    const fixed = book.packaging.metadata.layout === 'pre-paginated'
    onMetadata({
      title: book.packaging.metadata.title,
      fixed,
      chapters,
      contents: flattenContents(book.navigation.toc)
    })
    rendition = book.renderTo(mount, {
      width: '100%',
      height: '100%',
      manager: 'continuous',
      flow: 'scrolled',
      spread: 'none',
      layout: fixed ? 'pre-paginated' : 'reflowable',
      allowScriptedContent: false
    })
    const attached = new Promise<void>((resolve) => rendition?.once('attached', () => resolve()))
    rendition.hooks.content.register(attach)
    rendition.on('relocated', relocate)
    rendition.on('displayError', fail)
    await rendition.started
    await attached
  })()

  return {
    async display(target?: string | number): Promise<void> {
      await ready
      if (disposed || !rendition) {
        return
      }
      try {
        await (typeof target === 'string' ? rendition.display(target) : rendition.display(target))
        if (!disposed && !resize) {
          let width = mount.clientWidth
          let height = mount.clientHeight
          resize = new ResizeObserver(() => {
            const nextWidth = mount.clientWidth
            const nextHeight = mount.clientHeight
            if (
              disposed ||
              !rendition ||
              !nextWidth ||
              !nextHeight ||
              (width === nextWidth && height === nextHeight)
            ) {
              return
            }
            width = nextWidth
            height = nextHeight
            rendition.resize(width, height)
          })
          resize.observe(mount)
        }
      } catch (cause) {
        if (!disposed) {
          throw cause
        }
      }
    },
    fontSize(value: number): void {
      void ready
        .then(() => {
          if (!disposed) {
            rendition?.themes.fontSize(`${value}%`)
          }
        })
        .catch(fail)
    },
    location(): Location | null {
      return disposed ? null : (rendition?.location ?? null)
    },
    dispose(): void {
      disposed = true
      resize?.disconnect()
      rendition?.hooks.content.deregister(attach)
      rendition?.off('relocated', relocate)
      rendition?.off('displayError', fail)
      // epub.js queues start(), which reads Book metadata before its manager exists.
      void ready
        .catch(() => undefined)
        .then(() => {
          rendition?.q.clear()
          book?.destroy()
        })
    }
  }
}

export type EpubReadingSession = ReturnType<typeof mountEpubReading>
