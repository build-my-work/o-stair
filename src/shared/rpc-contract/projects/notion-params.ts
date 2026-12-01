import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { notionPath } from '../../project/stair-notion'

const target = () => ({ projectId: z.string().min(1), rootId: z.string().regex(/^[a-f0-9]{32}$/) })
export const NotionChildren = lazyZodSchema(() =>
  z.object({ ...target(), path: notionPath, proof: z.string().max(100).optional() })
)
export const NotionSave = lazyZodSchema(() =>
  z.object({
    ...target(),
    path: notionPath,
    newTitle: z.string().trim().min(1).max(200).optional(),
    markdown: z.string().min(1).max(64000),
    makeDefault: z.boolean()
  })
)

export const NotionSignIn = lazyZodSchema(() => z.object(target()))
