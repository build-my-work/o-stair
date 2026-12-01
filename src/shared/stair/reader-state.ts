import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const STAIR_HIGHLIGHT_LIMIT = 150
export const STAIR_HIGHLIGHT_TEXT_LIMIT = 2000
export const stairReaderRevision = lazyZodSchema(() => z.string().min(1).max(160))
const cfi = lazyZodSchema(() =>
  z
    .string()
    .max(2048)
    .regex(/^epubcfi\(\/\d+\/\d+![\d/,.:]+\)$/)
)

export const stairReaderLocatorSchema = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('pdf'),
      page: z.number().int().positive(),
      start: z.number().int().nonnegative(),
      end: z.number().int().positive(),
      fingerprint: z.string().regex(/^[0-9a-f]{8}$/),
      revision: stairReaderRevision
    }),
    z.object({
      kind: z.literal('epub'),
      cfi,
      chapter: z.string().max(240),
      revision: stairReaderRevision
    })
  ])
)
export const stairReaderProgressSchema = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('pdf'),
      pageNumber: z.number().int().positive(),
      top: z.number(),
      left: z.number()
    }),
    z.object({ kind: z.literal('epub'), cfi })
  ])
)
export const stairReadingHighlightSchema = lazyZodSchema(() =>
  z.object({
    id: z.uuid(),
    text: z.string().min(1).max(STAIR_HIGHLIGHT_TEXT_LIMIT),
    locator: stairReaderLocatorSchema
  })
)
export const stairReaderChangeSchema = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('progress'), progress: stairReaderProgressSchema }),
    z.object({ kind: z.literal('highlight'), highlight: stairReadingHighlightSchema }),
    z.object({ kind: z.literal('remove'), id: z.uuid() })
  ])
)
export const stairReaderStateSchema = lazyZodSchema(() =>
  z.object({
    progress: stairReaderProgressSchema.nullable(),
    highlights: z.array(stairReadingHighlightSchema).max(STAIR_HIGHLIGHT_LIMIT)
  })
)
export type StairReaderLocator = z.infer<typeof stairReaderLocatorSchema>
export type StairReaderProgress = z.infer<typeof stairReaderProgressSchema>
export type StairReaderChange = z.infer<typeof stairReaderChangeSchema>
export type StairReadingHighlight = z.infer<typeof stairReadingHighlightSchema>
export type StairReaderState = z.infer<typeof stairReaderStateSchema>
