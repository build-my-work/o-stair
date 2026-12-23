import { useSyncExternalStore } from 'react'
import type {
  StairFileSource,
  StairReaderLocator
} from '../../../../../shared/stair/stair-file-link'

type Reveal = { id: number; locator: StairReaderLocator }
const pending = new Map<string, Reveal>()
const listeners = new Set<() => void>()
let nextId = 0

export function readerSourceKey(source: StairFileSource): string {
  return JSON.stringify([
    source.worktreeId,
    source.runtimeEnvironmentId ?? 'local',
    source.relativePath
  ])
}

export function requestReaderReveal(source: StairFileSource, locator: StairReaderLocator): void {
  pending.set(readerSourceKey(source), { id: ++nextId, locator })
  for (const listener of listeners) {
    listener()
  }
}

export function useReaderReveal(source: StairFileSource | null): Reveal | null {
  const key = source ? readerSourceKey(source) : null
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => (key ? (pending.get(key) ?? null) : null)
  )
}

export function clearReaderReveal(source: StairFileSource, id: number): void {
  const key = readerSourceKey(source)
  if (pending.get(key)?.id !== id) {
    return
  }
  pending.delete(key)
  for (const listener of listeners) {
    listener()
  }
}
