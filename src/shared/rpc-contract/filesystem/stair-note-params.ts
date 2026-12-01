import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { FileMutationOpen } from './files-mutation-params'

export const AppendStairNote = lazyZodSchema(() =>
  FileMutationOpen.extend({
    markdown: z.string().min(1).max(100_000),
    id: z.uuid(),
    create: z.boolean()
  })
)
