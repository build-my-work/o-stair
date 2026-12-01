import { useSyncExternalStore } from 'react'
import type { StairReaderLocator } from '../../../../shared/stair/reader-state'
export {
  stairReaderLocatorSchema,
  type StairReaderLocator
} from '../../../../shared/stair/reader-state'

export type StairReadingSelection = { text: string; locator: StairReaderLocator }
export type StairReaderQuote = StairReadingSelection & { worktreeId: string; filePath: string }

let pending: StairReaderQuote | null = null
const listeners = new Set<() => void>()
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Queue the location before opening the editor so a newly mounted viewer can consume it.
export function revealStairReaderSelection(quote: StairReaderQuote): void {
  pending = quote
  for (const notify of listeners) {
    notify()
  }
}

export function useStairReaderReveal(
  worktreeId: string,
  filePath: string
): StairReaderQuote | null {
  return useSyncExternalStore(subscribe, () =>
    pending?.worktreeId === worktreeId && pending.filePath === filePath ? pending : null
  )
}

export function consumeStairReaderReveal(quote: StairReaderQuote): void {
  if (pending === quote) {
    pending = null
    for (const notify of listeners) {
      notify()
    }
  }
}
