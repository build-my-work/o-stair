import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { stairReaderRevision, stairReaderChangeSchema } from '../../stair/reader-state'
import { FileMutationOpen } from './files-mutation-params'

export const StairReaderRead = lazyZodSchema(() =>
  FileMutationOpen.extend({
    relativePath: z
      .string()
      .min(1)
      .max(4096)
      .regex(/\.(pdf|epub)$/i),
    revision: stairReaderRevision
  })
)
export const StairReaderUpdate = lazyZodSchema(() =>
  StairReaderRead.extend({ change: stairReaderChangeSchema })
)
