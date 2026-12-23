import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { isRecord } from '../../shared/agent-status/child-work/agent-status-child-work-value-guards'
import { notionToolData, readNotionPage, readNotionPath, type NotionToolCall } from './notion-page'
import type { Project } from '../../shared/project/project-types'
import {
  isMcpServerOnInWorkspace,
  mcpServerWorkspaceKeyOf
} from '../../shared/mcp-servers/mcp-servers'
import {
  parseNotionPageLink,
  resolveNotionConnectionId,
  type NotionConnection,
  type NotionNoteTarget,
  type NotionPageContent
} from '../../shared/stair/notion'
import { entryById, readHostEntries, readMcpHostList } from '../mcp-servers/mcp-host-list'
import { mcpServerSettingsOf } from '../mcp-servers/mcp-host-list-launch'
import { mcpHostListFolder } from '../mcp-servers/mcp-host-list-folder'
import {
  botToolRelay,
  MCP_HOST_LIST_RELAY_OWNER,
  relayToolUrl
} from '../bots/tool-relay/bot-tool-relay'
import { httpSkillsConnection } from '../mcp-skills/mcp-skills-client'

type NotionRuntime = { listProjects: () => Project[] }
export type NotionScope = { projectId?: string; worktreeId?: string }

function isNotionServer(url: string): boolean {
  try {
    const address = new URL(url)
    return address.origin === 'https://mcp.notion.com' && address.pathname === '/mcp'
  } catch {
    return false
  }
}

function projectFor(runtime: NotionRuntime, scope: NotionScope): Project | undefined {
  if (!scope.projectId) {
    return undefined
  }
  const project = runtime.listProjects().find((entry) => entry.id === scope.projectId)
  if (!project) {
    throw new Error('This project is no longer available.')
  }
  return project
}

function scopeKey(project: Project | undefined, scope: NotionScope): string | null {
  return scope.worktreeId
    ? mcpServerWorkspaceKeyOf(scope.worktreeId)
    : (project?.sourceRepoIds[0] ?? null)
}

export async function listNotionConnections(
  runtime: NotionRuntime,
  scope: NotionScope
): Promise<NotionConnection[]> {
  const project = projectFor(runtime, scope)
  const { servers } = await readMcpHostList()
  return servers
    .filter((server) => server.transport === 'http' && isNotionServer(server.detail))
    .map((server) => {
      const on = isMcpServerOnInWorkspace(server.workspaces, scopeKey(project, scope))
      const connected =
        !server.keyMissing &&
        (server.signIn?.state === 'signed-in' || (!server.signIn && !server.remote))
      return {
        id: server.id,
        name: server.name,
        available: on && connected,
        status: !on ? 'outside-workspace' : connected ? 'connected' : 'sign-in-required'
      }
    })
}

async function withConnection<T>(
  runtime: NotionRuntime,
  scope: NotionScope,
  serverId: string,
  run: (call: NotionToolCall) => Promise<T>
): Promise<T> {
  const project = projectFor(runtime, scope)
  const folder = mcpHostListFolder()
  const entry = await entryById(folder, serverId)
  const { server } = entry
  if (!('url' in server) || !isNotionServer(server.url) || !server.credential) {
    throw new Error('Choose a Notion connection signed in through Orca.')
  }
  if (
    !isMcpServerOnInWorkspace(
      mcpServerSettingsOf(entry.extras).workspaces,
      scopeKey(project, scope)
    )
  ) {
    throw new Error('This Notion connection is not enabled in this workspace.')
  }
  const { origin, token } = await botToolRelay.grant(MCP_HOST_LIST_RELAY_OWNER, { host: folder })
  const connection = httpSkillsConnection({
    name: server.name,
    transport: 'http',
    url: relayToolUrl(origin, 'host', server.credential),
    headers: { authorization: `Bearer ${token}` }
  })
  const signal = AbortSignal.timeout(90_000)
  try {
    const call: NotionToolCall = async (name, args) =>
      notionToolData(await connection.request('tools/call', { name, arguments: args }, signal))
    return await run(call)
  } finally {
    connection.close()
  }
}

export function checkNotionPage(
  runtime: NotionRuntime,
  scope: NotionScope,
  serverId: string,
  url: string
): Promise<NotionPageContent> {
  const link = parseNotionPageLink(url)
  if (!link) {
    throw new Error('Enter a Notion page link.')
  }
  return withConnection(runtime, scope, serverId, async (call) => {
    const page = await readNotionPage(call, link.url)
    if (page.pageId !== link.pageId) {
      throw new Error('Notion returned a different page.')
    }
    return page
  })
}

function boundProject(runtime: NotionRuntime, scope: NotionScope) {
  const project = projectFor(runtime, scope)
  if (!project?.config?.notion) {
    throw new Error('Connect a Notion project page first.')
  }
  return { project, binding: project.config.notion }
}

async function withBoundConnection<T>(
  runtime: NotionRuntime,
  scope: NotionScope,
  run: (call: NotionToolCall) => Promise<T>
): Promise<T> {
  const { binding } = boundProject(runtime, scope)
  const { entries } = await readHostEntries(mcpHostListFolder())
  const connections = entries
    .filter(({ server }) => 'url' in server && isNotionServer(server.url))
    .map(({ id, server }) => ({ id, name: server.name }))
  const serverId = resolveNotionConnectionId(binding, connections)
  if (!serverId) {
    throw new Error('Choose a Notion connection for this project on this host.')
  }
  return withConnection(runtime, scope, serverId, run)
}

export function readProjectNotionPage(
  runtime: NotionRuntime,
  scope: NotionScope,
  path: string[]
): Promise<NotionPageContent> {
  const { binding } = boundProject(runtime, scope)
  return withBoundConnection(runtime, scope, (call) =>
    readNotionPath(call, binding.rootPageId, path)
  )
}

async function confirmedWrite(call: NotionToolCall, name: string, args: Record<string, unknown>) {
  let data: unknown
  try {
    data = await call(name, { ...args, allow_async: false })
    const deadline = Date.now() + 60_000
    while (isRecord(data) && data.object === 'async_task') {
      const task = data
      if (task.status === 'succeeded') {
        data = task.result
        break
      }
      if (task.status === 'failed') {
        throw new Error('Notion could not finish the write.')
      }
      if (Date.now() >= deadline || typeof task.id !== 'string') {
        throw new Error('Notion is still processing this write.')
      }
      const seconds = typeof task.poll_after_seconds === 'number' ? task.poll_after_seconds : 2
      await delay(Math.max(1, Math.min(seconds, 10)) * 1000)
      data = await call('notion-get-async-task', { task_id: task.id })
    }
    const warnings = isRecord(data) ? data.warnings : undefined
    if (Array.isArray(warnings) && warnings.length > 0) {
      throw new Error(
        'Notion reported changes to the submitted content. Check the page before retrying.'
      )
    }
    return data
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : 'The response was interrupted.'
    throw new Error(
      `${detail} The write may already have been applied; check Notion before retrying.`
    )
  }
}

export function writeProjectNotionPage(
  runtime: NotionRuntime,
  scope: NotionScope,
  target: NotionNoteTarget,
  markdown: string,
  mode: 'append' | 'replace',
  expectedMarkdown?: string
): Promise<void> {
  const { binding } = boundProject(runtime, scope)
  if (
    binding.serverId !== target.serverId ||
    binding.rootPageId !== target.rootPageId ||
    (target.path.at(-1) ?? target.rootPageId) !== target.pageId
  ) {
    throw new Error('The project Notion target changed. Choose the page again.')
  }
  return withBoundConnection(runtime, scope, async (call) => {
    const current = await readNotionPath(call, binding.rootPageId, target.path)
    if (
      mode === 'replace' &&
      (expectedMarkdown === undefined || current.markdown !== expectedMarkdown)
    ) {
      throw new Error('This page changed since it was read. Reload it before replacing content.')
    }
    const latest = boundProject(runtime, scope).binding
    if (latest.rootPageId !== binding.rootPageId || latest.serverId !== binding.serverId) {
      throw new Error('The project Notion connection changed. Choose the page again.')
    }
    await confirmedWrite(
      call,
      'notion-update-page',
      mode === 'append'
        ? {
            page_id: target.pageId,
            command: 'insert_content',
            position: { type: 'end' },
            content: markdown
          }
        : { page_id: target.pageId, command: 'replace_content', new_str: markdown }
    )
  })
}

export function createProjectNotionChild(
  runtime: NotionRuntime,
  scope: NotionScope,
  path: string[],
  title: string,
  markdown: string
): Promise<NotionNoteTarget> {
  const { binding } = boundProject(runtime, scope)
  return withBoundConnection(runtime, scope, async (call) => {
    const parent = await readNotionPath(call, binding.rootPageId, path)
    const latest = boundProject(runtime, scope).binding
    if (latest.rootPageId !== binding.rootPageId || latest.serverId !== binding.serverId) {
      throw new Error('The project Notion connection changed. Choose the page again.')
    }
    const data = await confirmedWrite(call, 'notion-create-pages', {
      parent: { page_id: parent.pageId },
      pages: [{ properties: { title }, content: markdown }]
    })
    const created = z.object({ pages: z.array(z.object({ url: z.string() })).min(1) }).parse(data)
    const link = parseNotionPageLink(created.pages[0]!.url)
    if (!link) {
      throw new Error(
        'Notion created the page but did not return its link. Reload before retrying.'
      )
    }
    return {
      ...link,
      title,
      serverId: binding.serverId,
      rootPageId: binding.rootPageId,
      path: [...path, link.pageId]
    }
  })
}
