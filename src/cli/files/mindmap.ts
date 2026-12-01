import { getRequiredStringFlag } from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import type { HandlerContext } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { resolveFilePath } from './file-open-path'

export async function runMindmapCommand(
  ctx: HandlerContext,
  worktree: string,
  action: 'read' | 'create' | 'update'
): Promise<void> {
  const relativePath = await resolveFilePath(
    ctx,
    worktree,
    getRequiredStringFlag(ctx.flags, 'path')
  )
  const params = { worktree, relativePath: relativePath.replaceAll('\\', '/') }
  const result =
    action === 'read'
      ? await ctx.client.call('files.mindmapRead', params)
      : action === 'create'
        ? await ctx.client.call('files.mindmapCreate', {
            ...params,
            markdown: await readTextOrFileFlag(ctx.flags, ctx.cwd, 'markdown', false)
          })
        : await ctx.client.call('files.mindmapUpdate', {
            ...params,
            revision: getRequiredStringFlag(ctx.flags, 'revision'),
            operations: JSON.parse(
              (await readTextOrFileFlag(ctx.flags, ctx.cwd, 'operations', true))!
            )
          })
  printResult(result, ctx.json, (value) => JSON.stringify(value, null, 2))
}
