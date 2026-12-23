import { describe, expect, it } from 'vitest'
import { applyPortableProjectFieldMerge } from '../../shared/project/catalog/project-portable-field-merge'
import type { Project } from '../../shared/project/project-types'
import {
  notionChildPages,
  parseNotionPageLink,
  ProjectNotionBindingSchema,
  resolveNotionConnectionId
} from '../../shared/stair/notion'
import { notionToolData, readNotionPath, type NotionToolCall } from './notion-page'

const ROOT = '11111111111111111111111111111111'
const CHILD = '22222222222222222222222222222222'
const OTHER = '33333333333333333333333333333333'
const page = (id: string, content: string) => ({
  metadata: { type: 'page' },
  title: id === ROOT ? 'Project' : 'Notes',
  url: `https://www.notion.so/${id}`,
  text: `<page>\n<content>\n${content}\n</content>\n</page>`
})

describe('Notion page target boundaries', () => {
  it('only accepts Notion page links and does not treat mentions or code samples as child pages', () => {
    expect(parseNotionPageLink(`https://www.notion.so/Project-${ROOT}?source=copy_link`)).toEqual({
      pageId: ROOT,
      url: `https://www.notion.so/${ROOT}`
    })
    expect(parseNotionPageLink(`https://evil.example/${ROOT}`)).toBeNull()
    expect(parseNotionPageLink(`https://notion.so.evil.example/${ROOT}`)).toBeNull()
    expect(parseNotionPageLink(`https://owner:secret@www.notion.so/${ROOT}`)).toBeNull()
    expect(
      notionChildPages(
        page(
          ROOT,
          [
            `<mention-page url="https://www.notion.so/${OTHER}"/>`,
            '```xml',
            `<page url="https://www.notion.so/${OTHER}">Sample</page>`,
            '```',
            `<page url="https://www.notion.so/${CHILD}">Notes</page>`,
            `<page url="https://www.notion.so/${CHILD}">Notes</page>`
          ].join('\n')
        ).text
      )
    ).toEqual([{ pageId: CHILD, title: 'Notes', url: `https://www.notion.so/${CHILD}` }])
  })

  it('revalidates the path through real child-page blocks and refuses a moved or unrelated target', async () => {
    const documents = new Map([
      [
        `https://www.notion.so/${ROOT}`,
        page(
          ROOT,
          `<page url="https://www.notion.so/${CHILD}">Notes</page>\n[Other](https://www.notion.so/${OTHER})`
        )
      ],
      [`https://www.notion.so/${CHILD}`, page(CHILD, 'Saved note')]
    ])
    const call: NotionToolCall = async (_tool, args) => documents.get(String(args.id))
    await expect(readNotionPath(call, ROOT, [CHILD])).resolves.toMatchObject({
      pageId: CHILD,
      markdown: 'Saved note'
    })
    await expect(readNotionPath(call, ROOT, [OTHER])).rejects.toThrow('no longer inside')
    documents.set(`https://www.notion.so/${ROOT}`, page(ROOT, 'The child page moved away.'))
    await expect(readNotionPath(call, ROOT, [CHILD])).rejects.toThrow('no longer inside')
  })

  it('preserves an explicit default note through config parsing and refuses tool errors as readable content', () => {
    const binding = {
      serverId: 'notion-workspace',
      serverName: 'Notion workspace',
      rootPageId: ROOT,
      title: 'Project',
      url: `https://www.notion.so/${ROOT}`,
      defaultNote: {
        serverId: 'notion-workspace',
        rootPageId: ROOT,
        pageId: CHILD,
        title: 'Notes',
        url: `https://www.notion.so/${CHILD}`,
        path: [CHILD]
      }
    }
    expect(ProjectNotionBindingSchema.parse(binding)).toEqual(binding)
    expect(
      notionToolData({
        content: [
          { type: 'text', text: 'Notion response' },
          { type: 'text', text: '{"page_id":"example"}' }
        ]
      })
    ).toEqual({ page_id: 'example' })
    expect(() =>
      notionToolData({ isError: true, content: [{ type: 'text', text: 'Permission denied' }] })
    ).toThrow('Permission denied')
  })

  it('resolves a portable connection by exact id or a unique same-name entry and preserves unlink across host merges', () => {
    const binding = {
      serverId: 'origin-server',
      serverName: 'Personal workspace',
      rootPageId: ROOT,
      title: 'Project',
      url: `https://www.notion.so/${ROOT}`
    }
    expect(
      resolveNotionConnectionId(binding, [{ id: 'remote-server', name: 'Personal workspace' }])
    ).toBe('remote-server')
    expect(
      resolveNotionConnectionId(binding, [{ id: 'origin-server', name: 'Renamed workspace' }])
    ).toBe('origin-server')
    expect(
      resolveNotionConnectionId(binding, [{ id: 'other', name: 'Other workspace' }])
    ).toBeUndefined()
    expect(
      resolveNotionConnectionId(binding, [
        { id: 'first', name: 'Personal workspace' },
        { id: 'second', name: 'Personal workspace' }
      ])
    ).toBeUndefined()
    const base: Project = {
      id: 'project',
      displayName: 'Project',
      badgeColor: '',
      sourceRepoIds: [],
      createdAt: 1,
      updatedAt: 1,
      configUpdatedAt: 1,
      config: { notion: binding }
    }
    const unbound: Project = { ...base, configUpdatedAt: 2, config: { notion: null } }
    const merged = { ...base }
    applyPortableProjectFieldMerge(merged, base, unbound)
    expect(merged.config?.notion).toBeNull()
    applyPortableProjectFieldMerge(merged, merged, base)
    expect(merged.config?.notion).toBeNull()
  })
})
