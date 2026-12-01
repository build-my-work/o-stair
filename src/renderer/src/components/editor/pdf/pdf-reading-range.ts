import type { StairReaderLocator, StairReadingSelection } from '@/components/stair/reader-location'

type PdfLocator = Extract<StairReaderLocator, { kind: 'pdf' }>

function textFingerprint(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; ++i) {
    hash = Math.imul(hash ^ value.charCodeAt(i), 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function elementAt(node: Node): Element | null {
  return node instanceof Element ? node : node.parentElement
}

export function capturePdfPassage(
  root: HTMLElement,
  revision: string
): StairReadingSelection | null {
  const selected = root.ownerDocument.getSelection()
  if (!selected || selected.isCollapsed || selected.rangeCount !== 1) {
    return null
  }
  const range = selected.getRangeAt(0)
  const layer = elementAt(range.startContainer)?.closest('.textLayer')
  if (!layer || !root.contains(layer) || !layer.contains(range.endContainer)) {
    return null
  }
  const page = Number(layer.closest('[data-page-number]')?.getAttribute('data-page-number'))
  const raw = range.toString()
  const text = selected.toString().trim().slice(0, 8000)
  if (!Number.isSafeInteger(page) || page < 1 || !raw.trim() || !text) {
    return null
  }
  const before = range.cloneRange()
  before.selectNodeContents(layer)
  before.setEnd(range.startContainer, range.startOffset)
  const passage = raw.trim()
  const start = before.toString().length + raw.length - raw.trimStart().length
  return {
    text,
    locator: {
      kind: 'pdf',
      page,
      start,
      end: start + passage.length,
      fingerprint: textFingerprint(passage),
      revision
    }
  }
}

export function findPdfPassage(root: HTMLElement, locator: PdfLocator): Range | null {
  const layer = root.querySelector(`.page[data-page-number="${locator.page}"] .textLayer`)
  if (!layer || locator.end <= locator.start) {
    return null
  }
  const text = layer.textContent ?? ''
  if (
    locator.end > text.length ||
    textFingerprint(text.slice(locator.start, locator.end)) !== locator.fingerprint
  ) {
    return null
  }
  const walker = root.ownerDocument.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
  const range = root.ownerDocument.createRange()
  let started = false
  let offset = 0
  while (walker.nextNode()) {
    const node = walker.currentNode
    const next = offset + (node.nodeValue?.length ?? 0)
    if (!started && locator.start < next) {
      range.setStart(node, locator.start - offset)
      started = true
    }
    if (started && locator.end <= next) {
      range.setEnd(node, locator.end - offset)
      return range
    }
    offset = next
  }
  return null
}
