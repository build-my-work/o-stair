import type { StairReadingRange } from '../../../../../shared/stair/stair-file-link'

function pdfSelectionText(range: Range): string {
  const selected = range.cloneContents()
  const walker = range.startContainer.ownerDocument?.createTreeWalker(
    selected,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
  )
  let text = ''
  for (let node = walker?.nextNode(); node; node = walker?.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent
    } else if (node.nodeName === 'BR') {
      text += '\n'
    }
  }
  return text.trim()
}

export function captureReadingRange(root: HTMLElement): StairReadingRange | null {
  const selection = root.ownerDocument.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) {
    return null
  }
  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return null
  }
  const raw = range.toString()
  const text = raw.trim()
  if (!text) {
    return null
  }
  const before = root.ownerDocument.createRange()
  before.selectNodeContents(root)
  before.setEnd(range.startContainer, range.startOffset)
  const start = before.toString().length + raw.length - raw.trimStart().length
  const displayText = root.classList.contains('textLayer')
    ? pdfSelectionText(range)
    : selection.toString().trim()
  return {
    start,
    end: start + text.length,
    text,
    ...(displayText && displayText !== text ? { displayText } : {})
  }
}

export function findReadingRange(root: HTMLElement, selection: StairReadingRange): Range | null {
  const contents = root.textContent ?? ''
  let { start, end } = selection
  const matches = (at: number): boolean => {
    const found = contents.slice(at, at + selection.end - selection.start)
    return selection.compact
      ? found.startsWith(selection.text) && found.endsWith(selection.tail ?? '')
      : found === selection.text
  }
  if (!matches(start)) {
    const candidates: number[] = []
    for (
      let candidate = contents.indexOf(selection.text);
      candidate >= 0;
      candidate = contents.indexOf(selection.text, candidate + 1)
    ) {
      if (matches(candidate)) {
        candidates.push(candidate)
      }
      if (candidates.length > 1) {
        return null
      }
    }
    if (candidates.length !== 1) {
      return null
    }
    start = candidates[0]
    end = start + selection.end - selection.start
  }
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = root.ownerDocument.createRange()
  let offset = 0
  let began = false
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const next = offset + (node.textContent?.length ?? 0)
    if (!began && start < next) {
      range.setStart(node, start - offset)
      began = true
    }
    if (began && end <= next) {
      range.setEnd(node, end - offset)
      return range
    }
    offset = next
  }
  return null
}

export function observeReadingHighlights(
  root: HTMLElement,
  name: string,
  highlights: readonly StairReadingRange[],
  reveal?: StairReadingRange,
  onRevealed?: () => void
): () => void {
  const doc = root.ownerDocument
  const view = doc.defaultView
  const registry = view?.CSS.highlights
  const style = doc.createElement('style')
  style.textContent = `::highlight(${name}){background:color-mix(in srgb,var(--stair-reader-mark,Highlight) 35%,transparent);text-decoration:underline}`
  doc.head.append(style)
  let revealed = false
  const update = (): void => {
    if (registry && typeof Highlight === 'function') {
      const paint = new Highlight()
      for (const entry of highlights) {
        const range = findReadingRange(root, entry)
        if (range) {
          paint.add(range)
        }
      }
      registry.set(name, paint)
    }
    if (!reveal || revealed) {
      return
    }
    const range = findReadingRange(root, reveal)
    if (!range) {
      return
    }
    revealed = true
    const selected = doc.getSelection()
    selected?.removeAllRanges()
    selected?.addRange(range)
    range.startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' })
    onRevealed?.()
  }
  const observer = new MutationObserver(update)
  observer.observe(root, { childList: true, subtree: true, characterData: true })
  update()
  return () => {
    observer.disconnect()
    registry?.delete(name)
    style.remove()
  }
}
