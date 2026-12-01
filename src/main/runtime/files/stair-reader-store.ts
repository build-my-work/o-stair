import { createHash } from 'node:crypto'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { isConfirmedFileNotFoundError } from '../../../shared/file-write/file-write-disk-precondition'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import {
  STAIR_HIGHLIGHT_LIMIT,
  stairReaderChangeSchema,
  stairReaderProgressSchema,
  stairReaderStateSchema,
  type StairReaderChange,
  type StairReaderState
} from '../../../shared/stair/reader-state'
import { withFileTransactionLock } from '../../filesystem/file-transaction-lock'
import { durableWriteTempPath, writeFileDurable } from '../../filesystem/durable-file-write'

const RESUME_LIMIT = 512
const resumeCacheSchema = lazyZodSchema(() =>
  z.array(z.tuple([z.string().length(64), stairReaderProgressSchema])).max(RESUME_LIMIT)
)

function bookPaths(profileDirectory: string, bookKey: string) {
  const directory = join(profileDirectory, 'stair-reader')
  const id = createHash('sha256').update(bookKey).digest('hex')
  return { id, highlighted: join(directory, `${id}.json`), cache: join(directory, 'resume.json') }
}

async function readJson(filePath: string): Promise<unknown> {
  try {
    const parsed: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    return parsed
  } catch (error) {
    if (isConfirmedFileNotFoundError(error)) {
      return undefined
    }
    throw error
  }
}

async function saveJson(filePath: string, value: unknown): Promise<void> {
  await writeFileDurable(durableWriteTempPath(filePath), filePath, JSON.stringify(value), 0o600)
}

async function readResumeCache(path: string) {
  const raw = await readJson(path)
  return raw === undefined ? [] : resumeCacheSchema.parse(raw)
}

async function loadBook(paths: ReturnType<typeof bookPaths>) {
  const pinned = await readJson(paths.highlighted)
  if (pinned !== undefined) {
    return { state: stairReaderStateSchema.parse(pinned), cache: null }
  }
  const cache = await readResumeCache(paths.cache)
  const progress = cache.find(([key]) => key === paths.id)?.[1] ?? null
  return { state: { progress, highlights: [] } satisfies StairReaderState, cache }
}

export async function readStairReaderState(
  profileDirectory: string,
  bookKey: string
): Promise<StairReaderState> {
  const paths = bookPaths(profileDirectory, bookKey)
  return withFileTransactionLock(paths.cache, async () => (await loadBook(paths)).state)
}

export async function updateStairReaderState(
  profileDirectory: string,
  bookKey: string,
  change: StairReaderChange
): Promise<StairReaderState> {
  stairReaderChangeSchema.parse(change)
  const paths = bookPaths(profileDirectory, bookKey)
  return withFileTransactionLock(paths.cache, async () => {
    const { state, cache } = await loadBook(paths)
    let next: StairReaderState
    switch (change.kind) {
      case 'progress':
        next = { ...state, progress: change.progress }
        break
      case 'highlight':
        if (state.highlights.some(({ id }) => id === change.highlight.id)) {
          return state
        }
        if (state.highlights.length >= STAIR_HIGHLIGHT_LIMIT) {
          throw new Error('This book has reached its highlight limit.')
        }
        next = { ...state, highlights: [...state.highlights, change.highlight] }
        break
      case 'remove':
        if (!state.highlights.some(({ id }) => id === change.id)) {
          return state
        }
        next = { ...state, highlights: state.highlights.filter(({ id }) => id !== change.id) }
        break
    }

    // Annotated books are unlimited and individually durable. Publish to the new location
    // before removing the old copy so an interrupted promotion/demotion cannot erase progress.
    if (next.highlights.length) {
      await saveJson(paths.highlighted, next)
      if (cache?.some(([key]) => key === paths.id)) {
        await saveJson(
          paths.cache,
          cache.filter(([key]) => key !== paths.id)
        )
      }
    } else {
      const recent = cache ?? (await readResumeCache(paths.cache))
      const remaining = recent.filter(([key]) => key !== paths.id)
      if (next.progress) {
        remaining.unshift([paths.id, next.progress])
      }
      await saveJson(paths.cache, remaining.slice(0, RESUME_LIMIT))
      if (state.highlights.length) {
        await rm(paths.highlighted)
      }
    }
    return next
  })
}
