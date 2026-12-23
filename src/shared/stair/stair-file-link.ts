export type StairReadingRange = {
  start: number
  end: number
  text: string
  displayText?: string
  compact?: true
  tail?: string
}

export type StairReaderLocator = StairReadingRange &
  (
    | { kind: 'pdf'; page: number; label: string }
    | { kind: 'epub'; chapter: number; label: string; cfi?: string }
  )

export type StairFileSource = {
  worktreeId: string
  filePath?: string
  relativePath: string
  runtimeEnvironmentId?: string | null
  line?: number
  column?: number
}

export type StairFileLink = StairFileSource & { reader?: StairReaderLocator }

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function boundedString(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' && value.length > 0 && value.length <= max && !value.includes('\0')
  )
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function isStairReaderLocator(value: unknown): value is StairReaderLocator {
  if (
    !record(value) ||
    !integer(value.start) ||
    !integer(value.end) ||
    value.end <= value.start ||
    !boundedString(value.text, Number.MAX_SAFE_INTEGER) ||
    !boundedString(value.label, 500)
  ) {
    return false
  }
  if (
    value.displayText !== undefined &&
    !boundedString(value.displayText, Number.MAX_SAFE_INTEGER)
  ) {
    return false
  }
  if (
    value.compact !== undefined &&
    (value.compact !== true || !boundedString(value.tail, 32) || value.text.length > 32)
  ) {
    return false
  }
  if (value.kind === 'pdf') {
    return integer(value.page) && value.page >= 1
  }
  return (
    value.kind === 'epub' &&
    integer(value.chapter) &&
    (value.cfi === undefined ||
      (boundedString(value.cfi, 2_048) && /^epubcfi\(\/\d+[\d/,:!]+\)$/.test(value.cfi)))
  )
}

export function isStairFileLink(value: unknown): value is StairFileLink {
  if (
    !record(value) ||
    !boundedString(value.worktreeId, 2_048) ||
    (value.filePath !== undefined && !boundedString(value.filePath, 4_096)) ||
    !boundedString(value.relativePath, 4_096) ||
    /^(?:[\\/]|[a-zA-Z]:)/.test(value.relativePath) ||
    value.relativePath.split(/[\\/]/).some((part) => part === '..' || part === '') ||
    (value.runtimeEnvironmentId !== undefined &&
      value.runtimeEnvironmentId !== null &&
      !boundedString(value.runtimeEnvironmentId, 2_048)) ||
    (value.line !== undefined && (!integer(value.line) || value.line < 1)) ||
    (value.column !== undefined && (!integer(value.column) || value.column < 1))
  ) {
    return false
  }
  return (
    value.reader === undefined ||
    (isStairReaderLocator(value.reader) &&
      (value.reader.kind === 'pdf' ? /\.pdf$/i : /\.epub$/i).test(value.relativePath))
  )
}

export function buildStairFileLink(source: StairFileSource, reader?: StairReaderLocator): string {
  const target = reader
    ? {
        ...reader,
        text: reader.text.slice(0, 32),
        tail: reader.compact ? reader.tail : reader.text.slice(-32),
        compact: true as const,
        displayText: undefined,
        label: reader.label.slice(0, 80)
      }
    : undefined
  const link: StairFileLink = {
    worktreeId: source.worktreeId,
    relativePath: source.relativePath,
    ...(source.runtimeEnvironmentId ? { runtimeEnvironmentId: source.runtimeEnvironmentId } : {}),
    ...(source.line ? { line: source.line } : {}),
    ...(source.column ? { column: source.column } : {}),
    ...(target ? { reader: target } : {})
  }
  if (!isStairFileLink(link)) {
    throw new Error('Invalid Stair file source')
  }
  const payload = encodeURIComponent(JSON.stringify(link))
    .replaceAll('(', '%28')
    .replaceAll(')', '%29')
  const url = `orca://stair/open?payload=${payload}`
  if (url.length > 64_000) {
    throw new Error('The source path is too long to link.')
  }
  return url
}

export function parseStairFileLink(value: string): StairFileLink | null {
  if (value.length > 64_000) {
    return null
  }
  try {
    const url = new URL(value)
    if (
      url.protocol !== 'orca:' ||
      url.hostname !== 'stair' ||
      url.pathname !== '/open' ||
      url.username ||
      url.password ||
      url.port
    ) {
      return null
    }
    const payload = url.searchParams.get('payload')
    if (!payload) {
      return null
    }
    const link: unknown = JSON.parse(payload)
    return isStairFileLink(link) ? link : null
  } catch {
    return null
  }
}
