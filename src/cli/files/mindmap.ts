import type { RuntimeRpcSuccess } from '../../shared/remote-runtime/rpc/runtime-rpc-envelope'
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
  let result: RuntimeRpcSuccess<unknown>
  if (action === 'read') {
    result = await ctx.client.call('files.mindmapRead', params)
  } else if (action === 'create') {
    const markdown = await readTextOrFileFlag(ctx.flags, ctx.cwd, 'markdown', false)
    result = await ctx.client.call('files.mindmapCreate', { ...params, markdown })
  } else {
    const revision = getRequiredStringFlag(ctx.flags, 'revision')
    const operations = await readTextOrFileFlag(ctx.flags, ctx.cwd, 'operations', true)
    result = await ctx.client.call('files.mindmapUpdate', {
      ...params,
      revision,
      operations: JSON.parse(operations!)
    })
  }
  printResult(result, ctx.json, (value) => JSON.stringify(value, null, 2))
}
