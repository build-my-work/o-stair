import { isMindmapRelativePath } from '../../stair/mindmap/mindmap-link'
import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { WorktreeSelector } from './files-target-params'

export const MindmapRead = lazyZodSchema(() =>
  WorktreeSelector.extend({
    relativePath: z.string().refine(isMindmapRelativePath)
  })
)

const markdown = () => z.string().trim().min(1).max(100_000)
export const MindmapCreate = lazyZodSchema(() =>
  MindmapRead.extend({ markdown: markdown().optional() })
)
export const MindmapUpdate = lazyZodSchema(() => {
  const topic = z.string().trim().min(1).max(2000)
  return MindmapRead.extend({
    revision: z.string().min(1).max(128),
    operations: z
      .array(
        z.discriminatedUnion('type', [
          z.object({ type: z.literal('populate_empty'), markdown: markdown() }),
          z.object({ type: z.literal('insert_child'), parentId: topic, topic }),
          z.object({ type: z.literal('insert_sibling'), nodeId: topic, topic }),
          z.object({ type: z.literal('set_topic'), nodeId: topic, topic }),
          z.object({ type: z.literal('set_note'), nodeId: topic, note: z.string().max(8000) })
        ])
      )
      .min(1)
      .max(50)
  })
})
