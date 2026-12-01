/** Map the selection to the visible block before resolving it against its Markdown source. */
export function markdownQuoteBlock(range: Range, block: Node | null | undefined, text: string) {
  if (!block?.contains(range.commonAncestorContainer) || !block.textContent) {
    return undefined
  }
  const leading = range.toString().indexOf(text)
  if (leading === -1) {
    return undefined
  }
  const before = range.cloneRange()
  before.selectNodeContents(block)
  before.setEnd(range.startContainer, range.startOffset)
  return { blockText: block.textContent, offset: before.toString().length + leading }
}
