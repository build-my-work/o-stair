import ePub, { type Book, type NavItem } from 'epubjs'
import JSZip from 'jszip'
import type { FileContent } from '../loading/editor-panel-content-types'
import {
  PAGED_REMOTE_FILE_MAX_BYTES,
  readRuntimeFileBytes
} from '@/runtime/files/reads/runtime-paged-file-read'
import { sha256Hex } from '../save/bytes/editor-bytes-documents'

export type EpubBook = { book: Book; revision: string; chapters: { href: string; label: string }[] }

// JSZip 3 exposes ZipObject.internalStream, but its declarations only describe the stream helper.
function hasInflationStream(entry: JSZip.JSZipObject): entry is JSZip.JSZipObject & {
  internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>
} {
  return 'internalStream' in entry && typeof entry.internalStream === 'function'
}

async function checkExpandedSize(bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  const archive = await JSZip.loadAsync(bytes)
  const entries = Object.values(archive.files)
  if (entries.length > 10000) {
    throw new Error('Too many EPUB archive entries.')
  }
  let total = 0
  for (const entry of entries) {
    if (entry.dir) {
      continue
    }
    if (!hasInflationStream(entry)) {
      throw new Error('This ZIP entry cannot be read as a stream.')
    }
    const stream = entry.internalStream('uint8array')
    await new Promise<void>((resolve, reject) => {
      stream
        .on('data', (chunk) => {
          total += chunk.length
          if (total > 128 * 1024 * 1024) {
            stream.pause()
            reject(new Error('The expanded EPUB exceeds 128 MiB.'))
          }
        })
        .on('end', resolve)
        .on('error', reject)
        .resume()
    })
  }
}

// The iframe's sandbox disables scripts and forms. Keep all chapter resources inside the book.
function constrainChapter(doc: Document): void {
  for (const el of doc.querySelectorAll('script,iframe,frame,object,embed,base,meta[http-equiv]')) {
    el.remove()
  }
  const meta = doc.createElementNS('http://www.w3.org/1999/xhtml', 'meta')
  meta.setAttribute('http-equiv', 'Content-Security-Policy')
  meta.setAttribute(
    'content',
    "default-src 'none'; img-src blob: data:; font-src blob: data:; media-src blob: data:; style-src 'unsafe-inline' blob: data:; base-uri 'none'; form-action 'none'"
  )
  doc.getElementsByTagName('head')[0]?.prepend(meta)
}

export async function loadEpubBook(file: FileContent): Promise<EpubBook> {
  if (!file.byteSource) {
    throw new Error('EPUB bytes are unavailable on this host.')
  }
  const data = await readRuntimeFileBytes(file.byteSource, PAGED_REMOTE_FILE_MAX_BYTES)
  if (data.kind !== 'ok') {
    throw new Error(
      data.kind === 'too_large'
        ? 'The EPUB exceeds the preview size limit.'
        : 'The file host cannot read this EPUB.'
    )
  }
  await checkExpandedSize(data.bytes)
  const revision = await sha256Hex(data.bytes)
  const book = ePub({
    replacements: 'blobUrl',
    requestMethod: async () => {
      throw new Error('External EPUB resources are unavailable.')
    }
  })
  book.spine.hooks.content.register(constrainChapter)
  try {
    await book.open(data.bytes.buffer, 'binary')
    await book.ready
    const chapters: EpubBook['chapters'] = []
    const collect = (items: NavItem[]) => {
      for (const item of items) {
        chapters.push({ href: item.href, label: item.label.trim() || item.href })
        if (item.subitems) {
          collect(item.subitems)
        }
      }
    }
    collect(book.navigation.toc)
    if (!chapters.length) {
      book.spine.each((section: { href: string }) =>
        chapters.push({ href: section.href, label: section.href })
      )
    }
    return { book, revision, chapters }
  } catch (error) {
    book.destroy()
    throw error
  }
}
