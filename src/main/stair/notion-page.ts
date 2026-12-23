import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import {
  notionChildPages,
  notionContent,
  notionPageTitle,
  parseNotionPageLink,
  type NotionPageContent
} from '../../shared/stair/notion'

export type NotionToolCall = (name: string, args: Record<string, unknown>) => Promise<unknown>

const fetchedPage = lazyZodSchema(() =>
  z.object({
    metadata: z.object({ type: z.literal('page') }),
    url: z.string(),
    title: z.string(),
    text: z.string()
  })
)
const toolResponse = lazyZodSchema(() =>
  z.object({
    isError: z.boolean().optional(),
    structuredContent: z.unknown().optional(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() }).passthrough())
  })
)
export function notionToolData(result: unknown): unknown {
  const parsed = toolResponse.parse(result)
  if (parsed.isError) {
    const message = parsed.content.find((block) => block.type === 'text')?.text
    throw new Error(message?.slice(0, 500) || 'Notion could not complete this operation.')
  }
  if (parsed.structuredContent != null) {
    return parsed.structuredContent
  }
  for (const block of parsed.content) {
    if (block.type !== 'text' || !block.text) {
      continue
    }
    try {
      const data: unknown = JSON.parse(block.text)
      return data
    } catch {
      continue
    }
  }
  throw new Error('Notion returned an unreadable response.')
}

export async function readNotionPage(
  call: NotionToolCall,
  idOrUrl: string
): Promise<NotionPageContent> {
  const data = fetchedPage.parse(await call('notion-fetch', { id: idOrUrl }))
  const link = parseNotionPageLink(data.url)
  if (!link) {
    throw new Error('Notion did not return a page link.')
  }
  return {
    ...link,
    title: notionPageTitle(data.title),
    markdown: notionContent(data.text),
    children: notionChildPages(data.text)
  }
}

export async function readNotionPath(
  call: NotionToolCall,
  rootPageId: string,
  path: readonly string[]
): Promise<NotionPageContent> {
  let current = await readNotionPage(call, `https://www.notion.so/${rootPageId}`)
  if (current.pageId !== rootPageId) {
    throw new Error('Notion returned a different project page.')
  }
  for (const id of path) {
    const child = current.children.find((entry) => entry.pageId === id)
    if (!child || id === rootPageId) {
      throw new Error('This page is no longer inside the project page.')
    }
    current = await readNotionPage(call, child.url)
    if (current.pageId !== id) {
      throw new Error('Notion returned a different child page.')
    }
  }
  return current
}
