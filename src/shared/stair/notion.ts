import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export type NotionPage = { pageId: string; title: string; url: string }
export type NotionNoteTarget = NotionPage & {
  serverId: string
  rootPageId: string
  path: string[]
}
export type ProjectNotionBinding = {
  serverId: string
  serverName: string
  rootPageId: string
  url: string
  title: string
  defaultNote?: NotionNoteTarget
}
export type NotionConnection = {
  id: string
  name: string
  available: boolean
  status: 'connected' | 'sign-in-required' | 'outside-workspace'
}
export type NotionPageContent = NotionPage & { markdown: string; children: NotionPage[] }

const pageId = () => z.string().regex(/^[a-f0-9]{32}$/)
const page = () => ({
  pageId: pageId(),
  title: z.string().trim().min(1).max(200),
  url: z.string().max(2048)
})
export const NotionNoteTargetSchema = lazyZodSchema(() =>
  z.object({
    ...page(),
    serverId: z.string().min(1).max(64),
    rootPageId: pageId(),
    path: z
      .array(pageId())
      .max(32)
      .refine((path) => new Set(path).size === path.length, 'Page path contains a cycle')
  })
)
export const ProjectNotionBindingSchema = lazyZodSchema(() =>
  z.object({
    serverId: z.string().min(1).max(64),
    serverName: z.string().min(1).max(128),
    rootPageId: pageId(),
    url: z.string().max(2048),
    title: z.string().trim().min(1).max(200),
    defaultNote: NotionNoteTargetSchema.optional()
  })
)

export function resolveNotionConnectionId(
  binding: Pick<ProjectNotionBinding, 'serverId' | 'serverName'>,
  connections: readonly { id: string; name: string }[]
): string | undefined {
  const exact = connections.find((connection) => connection.id === binding.serverId)
  if (exact) {
    return exact.id
  }
  const named = connections.filter((connection) => connection.name === binding.serverName)
  return named.length === 1 ? named[0]!.id : undefined
}

export function parseNotionPageLink(value: string): { pageId: string; url: string } | null {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    return null
  }
  if (
    !['notion.so', 'www.notion.so', 'notion.site'].includes(url.hostname) &&
    !url.hostname.endsWith('.notion.site')
  ) {
    return null
  }
  const match = /(?:^|[-/])([a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(
    url.pathname.replace(/\/$/, '')
  )
  if (!match) {
    return null
  }
  const id = match[1]!.replace(/-/g, '').toLowerCase()
  return { pageId: id, url: `https://www.notion.so/${id}` }
}

export function notionPageTitle(value: string): string {
  return value.trim().slice(0, 200) || 'Untitled'
}

export function notionChildPages(markdown: string): NotionPage[] {
  const start = markdown.indexOf('\n<content>\n')
  const end = markdown.lastIndexOf('\n</content>')
  if (start === -1 || end <= start) {
    return []
  }
  const lines = markdown.slice(start + '\n<content>\n'.length, end).split('\n')
  const pages = new Map<string, NotionPage>()
  let fence: string | undefined
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim()
    const delimiter = /^(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (delimiter && delimiter[1]!.startsWith(fence) && !delimiter[2]) {
        fence = undefined
      }
      continue
    }
    if (delimiter) {
      fence = delimiter[1]
      continue
    }
    const child = /^<page url="([^"]+)"(?: color="[^"]*")?>(?:(.*?)<\/page>)?$/.exec(line)
    if (!child) {
      continue
    }
    const title =
      child[2] ?? (lines[index + 2]?.trim() === '</page>' ? lines[index + 1] : undefined)
    const link = parseNotionPageLink(child[1]!)
    if (link && title !== undefined) {
      pages.set(link.pageId, { ...link, title: notionPageTitle(title) })
    }
  }
  return [...pages.values()]
}

export function notionContent(markdown: string): string {
  const start = markdown.indexOf('\n<content>\n')
  const end = markdown.lastIndexOf('\n</content>')
  return start !== -1 && end > start
    ? markdown.slice(start + '\n<content>\n'.length, end)
    : markdown
}
