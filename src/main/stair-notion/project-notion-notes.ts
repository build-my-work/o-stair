import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { createHmac, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { notionPageLink } from '../../shared/project/stair-notion'
import type {
  StairNotionBinding,
  StairNotionPage,
  StairNotionBranch,
  StairNotionSave
} from '../../shared/project/stair-notion'

export type NotionConnection = {
  id: string
  call(tool: string, args: Record<string, unknown>): Promise<unknown>
}
const mcpResult = lazyZodSchema(() =>
  z
    .object({
      isError: z.boolean().nullish(),
      structuredContent: z.unknown().optional(),
      content: z.array(z.unknown()).optional()
    })
    .refine(
      (value) =>
        value.isError === true || value.content !== undefined || value.structuredContent != null
    )
)
const fetched = lazyZodSchema(() =>
  z.object({
    metadata: z.object({ type: z.literal('page') }),
    url: z.string(),
    title: z.string(),
    text: z.string()
  })
)
const created = lazyZodSchema(() =>
  z.object({ pages: z.array(z.object({ url: z.string() })).length(1) })
)
function resultData(value: unknown): unknown {
  const result = mcpResult.parse(value)
  if (result.isError) {
    throw new Error('Notion refused the request.')
  }
  if (result.structuredContent != null) {
    return result.structuredContent
  }
  for (const block of result.content ?? []) {
    const text = z.object({ text: z.string() }).safeParse(block).data?.text
    if (text) {
      try {
        return JSON.parse(text)
      } catch {
        /* The server may include a preamble. */
      }
    }
  }
  return undefined
}

export function notionChildren(markdown: string): StairNotionPage[] {
  const start = markdown.indexOf('\n<content>\n')
  const end = markdown.lastIndexOf('\n</content>')
  if (start === -1 || end <= start) {
    return []
  }
  const children = new Map<string, StairNotionPage>()
  const lines = markdown.slice(start + 11, end).split('\n')
  let fence = ''
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim()
    const marker = /^(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (marker && marker[1].startsWith(fence) && marker[2] === '') {
        fence = ''
      }
      continue
    }
    if (marker) {
      fence = marker[1]
      continue
    }
    const match = /^<page url="([^"]+)"(?: color="[^"]*")?>(?:(.*?)<\/page>)?$/.exec(line)
    if (!match) {
      continue
    }
    const title =
      match[2] ?? (lines[index + 2]?.trim() === '</page>' ? lines[index + 1] : undefined)
    const link = notionPageLink(match[1])
    if (link && title !== undefined) {
      children.set(link.id, { ...link, title: title.trim().slice(0, 200) || 'Untitled' })
    }
  }
  return [...children.values()]
}

async function readPage(connection: NotionConnection, link: { id: string; url: string }) {
  const data = fetched.parse(resultData(await connection.call('notion-fetch', { id: link.url })))
  const result = notionPageLink(data.url)
  if (!result || result.id !== link.id) {
    throw new Error('The requested Notion page is unavailable.')
  }
  return {
    page: { ...result, title: data.title.trim().slice(0, 200) || 'Untitled' },
    children: notionChildren(data.text)
  }
}

const proofKey = randomBytes(32)
const proofLifetime = 5 * 60_000
type Target = { projectId: string; rootId: string; path: string[] }
function signature(connectionId: string, caller: string, target: Target, expiry: number): string {
  return createHmac('sha256', proofKey)
    .update(
      JSON.stringify([connectionId, caller, target.projectId, target.rootId, target.path, expiry])
    )
    .digest('base64url')
}
export async function browseNotion(
  connection: NotionConnection,
  binding: StairNotionBinding,
  caller: string,
  target: Target & { proof?: string }
): Promise<StairNotionBranch> {
  const root = notionPageLink(binding.url)
  if (root?.id !== target.rootId) {
    throw new Error('The project’s Notion binding changed.')
  }
  let expiry = Date.now() + proofLifetime
  let link = root
  const id = target.path.at(-1)
  if (id) {
    const [stamp, signed] = target.proof?.split('.') ?? []
    expiry = Number(stamp)
    if (
      !Number.isSafeInteger(expiry) ||
      expiry <= Date.now() ||
      signed !== signature(connection.id, caller, target, expiry)
    ) {
      throw new Error('Reload the Notion page list.')
    }
    link = { id, url: `https://www.notion.so/${id}` }
  }
  const result = await readPage(connection, link)
  return {
    page: result.page,
    children: result.children.map((child) => ({
      ...child,
      proof: `${String(expiry)}.${signature(
        connection.id,
        caller,
        { ...target, path: [...target.path, child.id] },
        expiry
      )}`
    }))
  }
}

export async function saveNotion(
  connection: NotionConnection,
  currentBinding: () => StairNotionBinding | null | undefined,
  saveDefault: (binding: StairNotionBinding) => boolean,
  input: Target & { markdown: string; makeDefault: boolean; newTitle?: string }
): Promise<StairNotionSave> {
  const bound = () => {
    const binding = currentBinding()
    const root = binding && notionPageLink(binding.url)
    if (!root || root.id !== input.rootId) {
      throw new Error('The project’s Notion binding changed.')
    }
    return root
  }
  const root = bound()
  if (!input.newTitle && !input.path.length) {
    throw new Error('Choose a child page for this note.')
  }
  let current = await readPage(connection, root)
  for (const id of input.path) {
    const child = current.children.find((entry) => entry.id === id)
    if (!child || id === root.id) {
      throw new Error('This page is outside the bound Notion project.')
    }
    current = await readPage(connection, child)
  }
  bound()
  let page = current.page
  try {
    if (input.newTitle) {
      const result = await connection.call('notion-create-pages', {
        parent: { page_id: page.id },
        pages: [{ properties: { title: input.newTitle }, content: input.markdown }]
      })
      const data = created.parse(resultData(result))
      const link = notionPageLink(data.pages[0].url)
      if (!link) {
        throw new Error('Missing created page.')
      }
      page = { ...link, title: input.newTitle }
    } else {
      resultData(
        await connection.call('notion-update-page', {
          page_id: page.id,
          command: 'insert_content',
          position: { type: 'end' },
          content: input.markdown
        })
      )
    }
  } catch {
    throw new Error(
      'Notion may have saved this excerpt. Check the target page before adding it again.'
    )
  }
  let defaultSaved = false
  if (input.makeDefault && notionPageLink(currentBinding()?.url ?? '')?.id === root.id) {
    try {
      defaultSaved = saveDefault({
        url: root.url,
        defaultNote: {
          path: input.newTitle ? [...input.path, page.id] : input.path,
          title: page.title
        }
      })
    } catch {
      /* The note has already been saved. */
    }
  }
  return { page, defaultSaved }
}
