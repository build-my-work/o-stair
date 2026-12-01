import { notionPageLink } from '../../../../../shared/project/stair-notion'
import {
  NotionChildren,
  NotionSave,
  NotionSignIn
} from '../../../../../shared/rpc-contract/projects/notion-params'
import { defineMethod, type RpcContext } from '../../core'
import { denyRpcMethodForCaller, OWNER_RPC_CALLER_SCOPE } from '../../callers/rpc-caller-scope'

function bound({ runtime }: RpcContext, projectId: string, rootId: string) {
  const binding = runtime.listProjects().find((project) => project.id === projectId)?.stairNotion
  if (!binding || notionPageLink(binding.url)?.id !== rootId) {
    throw new Error('The project’s Notion binding changed.')
  }
  return binding
}
export const PROJECT_NOTION_METHODS = [
  defineMethod({
    name: 'project.notionSignIn',
    permission: 'accounts-admin',
    params: NotionSignIn,
    handler: async (input, context) => {
      bound(context, input.projectId, input.rootId)
      const { notionSignIn } = await import('../../../../stair-notion/codex-notion')
      return { url: await notionSignIn(context.runtime) }
    }
  }),
  defineMethod({
    name: 'project.notionChildren',
    permission: 'workspace',
    params: NotionChildren,
    handler: async (input, context) => {
      bound(context, input.projectId, input.rootId)
      const { openNotion } = await import('../../../../stair-notion/codex-notion')
      const { browseNotion } = await import('../../../../stair-notion/project-notion-notes')
      const connection = await openNotion(context.runtime)
      return browseNotion(
        connection,
        bound(context, input.projectId, input.rootId),
        context.connectionId ?? 'owner',
        input
      )
    }
  }),
  defineMethod({
    name: 'project.notionSave',
    permission: 'workspace',
    params: NotionSave,
    handler: async (input, context) => {
      if (
        input.makeDefault &&
        denyRpcMethodForCaller(
          context.callerScope ?? OWNER_RPC_CALLER_SCOPE,
          'project.notionSave',
          'settings-write'
        )
      ) {
        throw new Error('Permission to change project settings is required.')
      }
      bound(context, input.projectId, input.rootId)
      const { openNotion } = await import('../../../../stair-notion/codex-notion')
      const { saveNotion } = await import('../../../../stair-notion/project-notion-notes')
      const connection = await openNotion(context.runtime)
      const binding = () =>
        context.runtime.listProjects().find((project) => project.id === input.projectId)
          ?.stairNotion
      return saveNotion(
        connection,
        binding,
        (stairNotion) => !!context.runtime.updateProject(input.projectId, { stairNotion }),
        input
      )
    }
  })
]
