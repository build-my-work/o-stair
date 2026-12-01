import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

const hosts = new Set([
  'www.notion.so',
  'notion.so',
  'app.notion.com',
  'www.notion.com',
  'notion.com'
])
const pageSuffix = /(?:^|-)([a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i

export function notionPageLink(value: string): { id: string; url: string } | null {
  if (value.length > 2048) {
    return null
  }
  const url = URL.parse(value.trim())
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    (!hosts.has(url.hostname) && !url.hostname.endsWith('.notion.site')) ||
    url.searchParams.has('p')
  ) {
    return null
  }
  const path = url.pathname.replace(/\/$/, '')
  const id = pageSuffix.exec(path.slice(path.lastIndexOf('/') + 1))?.[1]
  return id ? { id: id.replaceAll('-', '').toLowerCase(), url: url.origin + path } : null
}

/** Use a bounded portable directory name even when the page title contains reserved characters. */
export function notionProjectFolderName(url: string): string | null {
  const link = notionPageLink(url)
  if (!link) {
    return null
  }
  const segment = new URL(link.url).pathname.split('/').at(-1) ?? ''
  let slug = ''
  try {
    slug = decodeURIComponent(segment.replace(pageSuffix, ''))
  } catch {
    /* Fall back to the page id. */
  }
  slug = slug
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 60)
  return `${slug || 'Notion'}-${link.id.slice(0, 8)}`
}

export const notionPath = lazyZodSchema(() =>
  z
    .array(z.string().regex(/^[a-f0-9]{32}$/))
    .max(32)
    .refine((ids) => new Set(ids).size === ids.length)
)
export const notionProjectBinding = lazyZodSchema(() =>
  z.object({
    url: z.string().refine((url) => notionPageLink(url) !== null),
    defaultNote: z
      .object({
        path: notionPath.refine((ids) => ids.length > 0),
        title: z.string().trim().min(1).max(200)
      })
      .optional()
  })
)
export type StairNotionBinding = z.infer<typeof notionProjectBinding>
export type StairNotionPage = { id: string; title: string; url: string }
export type StairNotionBranch = {
  page: StairNotionPage
  children: (StairNotionPage & { proof: string })[]
}
export type StairNotionSave = { page: StairNotionPage; defaultSaved: boolean }
