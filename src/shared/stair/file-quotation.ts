import { getDiskBaselineSignature } from '../file-write/disk-baseline-signature'

type FileQuoteLocator = { revision?: string; start?: number }

function textLocation(content: string, text: string, knownStart?: number) {
  if (!text) {
    return null
  }
  let start = knownStart
  if (start === undefined || start < 0 || !content.startsWith(text, start)) {
    start = content.indexOf(text)
    if (start === -1 || content.lastIndexOf(text) !== start) {
      return null
    }
  }
  const lines = content.slice(0, start).split(/\r\n?|\n/u)
  return { start, line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 }
}

export function captureFileQuoteLocation(content: string, text: string, knownStart?: number) {
  return { revision: getDiskBaselineSignature(content), ...textLocation(content, text, knownStart) }
}

export function resolveFileQuoteLocation(content: string, text: string, saved: FileQuoteLocator) {
  const start =
    saved.start !== undefined && saved.revision === getDiskBaselineSignature(content)
      ? saved.start
      : undefined
  return textLocation(content, text, start)
}

/** A rendered Markdown block can carry lines but no character offsets. Only use a unique literal match in its source. */
export function markdownQuoteStart(
  content: string,
  text: string,
  fromLine: number,
  toLine: number,
  rendered?: { blockText: string; offset: number }
) {
  if (
    !Number.isInteger(fromLine) ||
    !Number.isInteger(toLine) ||
    fromLine < 1 ||
    toLine < fromLine
  ) {
    return undefined
  }
  const lines = content.match(/[^\r\n]*(?:\r\n?|\n|$)/gu) ?? []
  const start = lines.slice(0, fromLine - 1).join('').length
  const block = lines.slice(fromLine - 1, toLine).join('')
  if (rendered?.blockText && rendered.blockText.startsWith(text, rendered.offset)) {
    const blockStart = block.indexOf(rendered.blockText)
    if (blockStart !== -1 && block.lastIndexOf(rendered.blockText) === blockStart) {
      return start + blockStart + rendered.offset
    }
  }
  const offset = block.indexOf(text)
  return text && offset !== -1 && block.lastIndexOf(text) === offset ? start + offset : undefined
}
