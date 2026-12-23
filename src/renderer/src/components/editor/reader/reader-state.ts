import { useSyncExternalStore } from 'react'
import { isRecord } from '../../../../../shared/agent-status/child-work/agent-status-child-work-value-guards'
import {
  isStairReaderLocator,
  type StairReaderLocator
} from '../../../../../shared/stair/stair-file-link'

export type ReaderProgress =
  | { kind: 'pdf'; pageNumber: number; top: number; left: number }
  | { kind: 'epub'; chapter: number; cfi?: string; offset: number; fontSize: number; zoom: number }
export type ReaderHighlight = { id: string; locator: StairReaderLocator }
export type ReaderState = { progress: ReaderProgress | null; highlights: ReaderHighlight[] }

const PREFIX = 'stair.reader.v1:'
const EMPTY: ReaderState = { progress: null, highlights: [] }
const cache = new Map<string, ReaderState>()
const listeners = new Set<() => void>()

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function isReaderProgress(value: unknown): value is ReaderProgress {
  if (!isRecord(value)) {
    return false
  }
  const entry = value
  if (entry.kind === 'pdf') {
    return (
      finite(entry.pageNumber) &&
      Number.isInteger(entry.pageNumber) &&
      entry.pageNumber >= 1 &&
      finite(entry.top) &&
      finite(entry.left)
    )
  }
  return (
    entry.kind === 'epub' &&
    finite(entry.chapter) &&
    Number.isInteger(entry.chapter) &&
    entry.chapter >= 0 &&
    finite(entry.offset) &&
    entry.offset >= 0 &&
    finite(entry.fontSize) &&
    entry.fontSize >= 50 &&
    entry.fontSize <= 200 &&
    finite(entry.zoom) &&
    entry.zoom >= 0.5 &&
    entry.zoom <= 2 &&
    (entry.cfi === undefined || (typeof entry.cfi === 'string' && entry.cfi.length <= 2_048))
  )
}

export function readReaderState(key: string | null): ReaderState {
  if (!key) {
    return EMPTY
  }
  const cached = cache.get(key)
  if (cached) {
    return cached
  }
  let state = EMPTY
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (raw) {
      const entry: unknown = JSON.parse(raw)
      if (
        typeof entry === 'object' &&
        entry !== null &&
        'highlights' in entry &&
        Array.isArray(entry.highlights)
      ) {
        state = {
          progress: 'progress' in entry && isReaderProgress(entry.progress) ? entry.progress : null,
          highlights: entry.highlights.filter(
            (item): item is ReaderHighlight =>
              typeof item === 'object' &&
              item !== null &&
              typeof item.id === 'string' &&
              item.id.length <= 100 &&
              isStairReaderLocator(item.locator)
          )
        }
      }
    }
  } catch {
    /* Storage may be disabled in an embedded client. */
  }
  cache.set(key, state)
  return state
}

export function updateReaderState(key: string, update: (state: ReaderState) => ReaderState): void {
  cache.delete(key)
  const next = update(readReaderState(key))
  localStorage.setItem(PREFIX + key, JSON.stringify(next))
  cache.set(key, next)
  for (const listener of listeners) {
    listener()
  }
}

export function writeReaderProgress(key: string, progress: ReaderProgress): void {
  updateReaderState(key, (state) => ({ ...state, progress }))
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const storageChanged = (event: StorageEvent): void => {
    if (!event.key?.startsWith(PREFIX)) {
      return
    }
    cache.delete(event.key.slice(PREFIX.length))
    listener()
  }
  window.addEventListener('storage', storageChanged)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', storageChanged)
  }
}

export function useReaderState(key: string | null): ReaderState {
  return useSyncExternalStore(subscribe, () => readReaderState(key))
}
