import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  STAIR_HIGHLIGHT_LIMIT,
  type StairReaderProgress,
  type StairReadingHighlight
} from '../../../shared/stair/reader-state'
import { readStairReaderState, updateStairReaderState } from './stair-reader-store'

let profile: string
const empty = { progress: null, highlights: [] }
const position = (pageNumber: number): StairReaderProgress => ({
  kind: 'pdf',
  pageNumber,
  top: 0,
  left: 0
})
const highlight = (): StairReadingHighlight => ({
  id: randomUUID(),
  text: '学习摘录',
  locator: { kind: 'pdf', page: 1, start: 0, end: 4, fingerprint: 'deadbeef', revision: 'r1' }
})
beforeEach(async () => {
  profile = await mkdtemp(join(tmpdir(), 'stair-reader-'))
})
afterEach(async () => {
  await rm(profile, { recursive: true, force: true })
})

it('merges concurrent client mutations, deduplicates retries and keeps revisions and profiles isolated', async () => {
  const first = highlight()
  const second = highlight()
  const book = 'book.pdf@r1'
  const add = (item: StairReadingHighlight) =>
    updateStairReaderState(profile, book, { kind: 'highlight', highlight: item })
  await Promise.all([
    updateStairReaderState(profile, book, { kind: 'progress', progress: position(2) }),
    add(first),
    add(second),
    add(first)
  ])
  const stored = await readStairReaderState(profile, book)
  expect(stored.progress).toEqual(position(2))
  expect(stored.highlights.map((item) => item.id).sort()).toEqual([first.id, second.id].sort())
  expect(await readStairReaderState(profile, 'book.pdf@r2')).toEqual(empty)
  expect(await readStairReaderState(join(profile, 'different-client-profile'), book)).toEqual(empty)
  for (const item of [first, second, first]) {
    await updateStairReaderState(profile, book, { kind: 'remove', id: item.id })
  }
  expect(await readStairReaderState(profile, book)).toEqual({
    progress: position(2),
    highlights: []
  })
})

// Each of the 513 visits fsyncs an actual cache file before the eviction assertion.
it('prunes old resume positions, retains recently revisited books and keeps annotated books indefinitely', async () => {
  const note = highlight()
  await updateStairReaderState(profile, 'pinned', { kind: 'progress', progress: position(3) })
  await updateStairReaderState(profile, 'pinned', { kind: 'highlight', highlight: note })
  const visit = (index: number) =>
    updateStairReaderState(profile, String(index), { kind: 'progress', progress: position(1) })
  for (let index = 0; index < 512; index++) {
    await visit(index)
  }
  await visit(0)
  await visit(512)
  expect(await readStairReaderState(profile, '1')).toEqual(empty)
  expect((await readStairReaderState(profile, '0')).progress).toEqual(position(1))
  expect(await readStairReaderState(profile, 'pinned')).toEqual({
    progress: position(3),
    highlights: [note]
  })
  await updateStairReaderState(profile, 'pinned', { kind: 'remove', id: note.id })
  expect(await readStairReaderState(profile, '2')).toEqual(empty)
  expect((await readStairReaderState(profile, 'pinned')).progress).toEqual(position(3))
}, 45_000)

// Each annotation is persisted through the public interface before the overflow attempt.
it('enforces the highlight and text limits and refuses to replace a damaged cache', async () => {
  const items = Array.from({ length: STAIR_HIGHLIGHT_LIMIT }, highlight)
  for (const item of items) {
    await updateStairReaderState(profile, 'limit', { kind: 'highlight', highlight: item })
  }
  await expect(
    updateStairReaderState(profile, 'limit', { kind: 'highlight', highlight: items[0]! })
  ).resolves.toMatchObject({ highlights: items })
  await expect(
    updateStairReaderState(profile, 'limit', { kind: 'highlight', highlight: highlight() })
  ).rejects.toThrow('limit')
  await expect(
    updateStairReaderState(profile, 'other', {
      kind: 'highlight',
      highlight: { ...highlight(), text: 'a'.repeat(2001) }
    })
  ).rejects.toThrow()
  await writeFile(join(profile, 'stair-reader', 'resume.json'), 'damaged')
  await expect(
    updateStairReaderState(profile, 'other', { kind: 'progress', progress: position(1) })
  ).rejects.toThrow()
  expect((await readStairReaderState(profile, 'limit')).highlights).toHaveLength(items.length)
}, 30_000)
