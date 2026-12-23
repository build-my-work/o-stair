import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { NotionNoteTargetSchema } from '../stair/notion'

const scope = () => ({
  projectId: z.string().min(1).optional(),
  worktreeId: z.string().min(1).optional()
})
export const NotionConnectionsParams = lazyZodSchema(() => z.object(scope()))
export const NotionCheckPageParams = lazyZodSchema(() =>
  z.object({
    ...scope(),
    serverId: z.string().min(1).max(64),
    url: z.string().min(1).max(2048)
  })
)
export const NotionReadPageParams = lazyZodSchema(() =>
  z.object({
    ...scope(),
    projectId: z.string().min(1),
    path: z.array(z.string().regex(/^[a-f0-9]{32}$/)).max(32)
  })
)
export const NotionWritePageParams = lazyZodSchema(() =>
  z.object({
    ...scope(),
    projectId: z.string().min(1),
    target: NotionNoteTargetSchema,
    markdown: z.string().min(1).max(1_000_000),
    expectedMarkdown: z.string().max(1_000_000).optional(),
    mode: z.enum(['append', 'replace'])
  })
)
export const NotionCreateChildParams = lazyZodSchema(() =>
  z.object({
    ...scope(),
    projectId: z.string().min(1),
    path: z.array(z.string().regex(/^[a-f0-9]{32}$/)).max(31),
    title: z.string().trim().min(1).max(200),
    markdown: z.string().max(1_000_000)
  })
)
