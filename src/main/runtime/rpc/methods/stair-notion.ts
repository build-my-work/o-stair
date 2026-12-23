import { defineMethod, notShared } from '../core'
import { ownerOnly } from './bots-caller-gates'
import {
  NotionCheckPageParams,
  NotionConnectionsParams,
  NotionCreateChildParams,
  NotionReadPageParams,
  NotionWritePageParams
} from '../../../../shared/rpc-contract/stair-notion-params'
import {
  checkNotionPage,
  createProjectNotionChild,
  listNotionConnections,
  readProjectNotionPage,
  writeProjectNotionPage
} from '../../../stair/notion'

export const STAIR_NOTION_METHODS = [
  defineMethod({
    name: 'stair.notion.connections',
    ...notShared('workspace'),
    params: NotionConnectionsParams,
    handler: (params, context) => {
      ownerOnly(context, 'Notion page controls are available to the host owner.')
      return listNotionConnections(context.runtime, params)
    }
  }),
  defineMethod({
    name: 'stair.notion.checkPage',
    ...notShared('workspace'),
    params: NotionCheckPageParams,
    handler: (params, context) => {
      ownerOnly(context, 'Notion page controls are available to the host owner.')
      return checkNotionPage(context.runtime, params, params.serverId, params.url)
    }
  }),
  defineMethod({
    name: 'stair.notion.readPage',
    ...notShared('workspace'),
    params: NotionReadPageParams,
    handler: (params, context) => {
      ownerOnly(context, 'Notion page controls are available to the host owner.')
      return readProjectNotionPage(context.runtime, params, params.path)
    }
  }),
  defineMethod({
    name: 'stair.notion.writePage',
    ...notShared('workspace'),
    params: NotionWritePageParams,
    handler: (params, context) => {
      ownerOnly(context, 'Notion page controls are available to the host owner.')
      return writeProjectNotionPage(
        context.runtime,
        params,
        params.target,
        params.markdown,
        params.mode,
        params.expectedMarkdown
      )
    }
  }),
  defineMethod({
    name: 'stair.notion.createChild',
    ...notShared('workspace'),
    params: NotionCreateChildParams,
    handler: (params, context) => {
      ownerOnly(context, 'Notion page controls are available to the host owner.')
      return createProjectNotionChild(
        context.runtime,
        params,
        params.path,
        params.title,
        params.markdown
      )
    }
  })
] as const
