// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest'

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

it('retains the final PDF page offset and highlights after the reader module restarts', async () => {
  const first = await import('./reader-state')
  first.updateReaderState('host:book', () => ({
    progress: null,
    highlights: [
      {
        id: 'first',
        locator: {
          kind: 'pdf',
          page: 7,
          label: 'Page vii',
          start: 15,
          end: 22,
          text: 'passage'
        }
      }
    ]
  }))
  first.writeReaderProgress('host:book', { kind: 'pdf', pageNumber: 7, left: 31, top: 125 })
  vi.resetModules()
  const reopened = await import('./reader-state')
  expect(reopened.readReaderState('host:book')).toEqual({
    progress: { kind: 'pdf', pageNumber: 7, left: 31, top: 125 },
    highlights: [
      {
        id: 'first',
        locator: { kind: 'pdf', page: 7, label: 'Page vii', start: 15, end: 22, text: 'passage' }
      }
    ]
  })
  expect(reopened.readReaderState('another-host:book')).toEqual({ progress: null, highlights: [] })
})

it('keeps the previous durable reading state if storage refuses a highlight write', async () => {
  const state = await import('./reader-state')
  state.writeReaderProgress('book', {
    kind: 'epub',
    chapter: 2,
    offset: 60,
    fontSize: 120,
    zoom: 1.2
  })
  const storage = localStorage
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.getItem(key),
    setItem: () => {
      throw new Error('quota')
    }
  })
  expect(() => state.updateReaderState('book', () => ({ progress: null, highlights: [] }))).toThrow(
    'quota'
  )
  expect(state.readReaderState('book').progress).toEqual({
    kind: 'epub',
    chapter: 2,
    offset: 60,
    fontSize: 120,
    zoom: 1.2
  })
  vi.unstubAllGlobals()
})

it('reopens every saved highlight without silently dropping entries after 150', async () => {
  const state = await import('./reader-state')
  const highlights = Array.from({ length: 180 }, (_, index) => ({
    id: String(index),
    locator: {
      kind: 'pdf' as const,
      page: 1,
      label: 'Page 1',
      start: index,
      end: index + 1,
      text: 'a'
    }
  }))
  state.updateReaderState('many', () => ({ progress: null, highlights }))
  vi.resetModules()
  const restarted = await import('./reader-state')
  expect(restarted.readReaderState('many').highlights).toEqual(highlights)
})
