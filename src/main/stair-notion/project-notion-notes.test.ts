import { carryProjectStateThroughIdentityChange } from '../../shared/project/catalog/project-identity-succession'
import { describe, expect, it } from 'vitest'
import {
  notionPageLink,
  notionProjectFolderName,
  type StairNotionBinding
} from '../../shared/project/stair-notion'
import {
  browseNotion,
  notionChildren,
  saveNotion,
  type NotionConnection
} from './project-notion-notes'

const root = 'a'.repeat(32)
const child = 'b'.repeat(32)
const outside = 'c'.repeat(32)
const link = (id: string) => `https://www.notion.so/${id}`
const page = (id: string) => `<page url="${link(id)}">Notes</page>`
const body = (...lines: string[]) =>
  ['<page>', '<content>', ...lines, '</content>', '</page>'].join('\n')

function fixture(appendResponse: () => unknown = () => ({ content: [] })) {
  const writes: string[] = []
  const reads: string[] = []
  let content = body(page(child))
  let binding: StairNotionBinding = { url: link(root) }
  const connection: NotionConnection = {
    id: 'first',
    async call(tool, args) {
      if (tool === 'notion-fetch') {
        const address = String(args.id)
        const id = notionPageLink(address)?.id
        reads.push(address)
        return {
          structuredContent: {
            metadata: { type: 'page' },
            url: address,
            title: 'Notes',
            text: id === root ? content : body()
          }
        }
      }
      writes.push(tool)
      return tool === 'notion-update-page' ? appendResponse() : { isError: true }
    }
  }
  return {
    connection,
    reads,
    writes,
    getBinding: () => binding,
    saveDefault: (value: StairNotionBinding) => {
      binding = value
      return true
    },
    moveChild: () => {
      content = body(page(outside))
    }
  }
}
describe('Notion page membership and note writes', () => {
  it('limits pages to real Notion child nodes in the content, excluding mentions and code blocks', () => {
    expect(
      notionChildren(
        body(
          `<mention-page url="${link(outside)}">mentioned</mention-page>`,
          '```xml',
          page(outside),
          '```',
          page(child)
        )
      ).map((p) => p.id)
    ).toEqual([child])
    expect(notionPageLink(`https://notion.so.invalid/${root}`)).toBeNull()
    expect(notionPageLink(`${link(root)}?p=${outside}`)).toBeNull()
  })
  it('limits fast subtree reads to the granted page, connection and caller', async () => {
    const f = fixture()
    const target = { projectId: 'p', rootId: root, path: [] }
    const branch = await browseNotion(f.connection, f.getBinding(), 'one', target)
    const path = { ...target, path: [child], proof: branch.children[0].proof }
    await browseNotion(f.connection, f.getBinding(), 'one', path)
    await expect(browseNotion(f.connection, f.getBinding(), 'two', path)).rejects.toThrow('Reload')
    await expect(
      browseNotion({ ...f.connection, id: 'rotated' }, f.getBinding(), 'one', path)
    ).rejects.toThrow('Reload')
    await expect(
      browseNotion(f.connection, f.getBinding(), 'one', { ...path, path: [outside] })
    ).rejects.toThrow('Reload')
    expect(f.reads).toEqual([link(root), link(child)])
  })
  it('rechecks membership before every write and only sets the default after a confirmed write', async () => {
    const f = fixture()
    const target = {
      projectId: 'p',
      rootId: root,
      path: [child],
      markdown: '> selection',
      makeDefault: true
    }
    await expect(
      saveNotion(f.connection, f.getBinding, f.saveDefault, target)
    ).resolves.toMatchObject({ defaultSaved: true })
    expect(f.getBinding().defaultNote?.path).toEqual([child])
    f.moveChild()
    await expect(saveNotion(f.connection, f.getBinding, f.saveDefault, target)).rejects.toThrow(
      'outside'
    )
    expect(f.writes).toEqual(['notion-update-page'])
  })
  it('preserves the default and never replays a create with an uncertain result', async () => {
    const f = fixture()
    await expect(
      saveNotion(f.connection, f.getBinding, f.saveDefault, {
        projectId: 'p',
        rootId: root,
        path: [],
        newTitle: 'New',
        markdown: '> excerpt',
        makeDefault: true
      })
    ).rejects.toThrow('may have saved')
    expect(f.writes).toEqual(['notion-create-pages'])
    expect(f.getBinding().defaultNote).toBeUndefined()
  })
  it.each([
    () => ({}),
    () => {
      throw new Error('connection closed')
    }
  ])('retains an uncertain append without replaying it or changing the default', async (reply) => {
    const f = fixture(reply)
    await expect(
      saveNotion(f.connection, f.getBinding, f.saveDefault, {
        projectId: 'p',
        rootId: root,
        path: [child],
        markdown: 'A selection',
        makeDefault: true
      })
    ).rejects.toThrow('may have saved')
    expect(f.writes).toEqual(['notion-update-page'])
    expect(f.getBinding().defaultNote).toBeUndefined()
  })
  it('preserves the root and default across refreshed and promoted project identities', () => {
    const row = {
      id: 'p',
      displayName: 'Notes',
      badgeColor: '',
      sourceRepoIds: ['r'],
      createdAt: 0,
      updatedAt: 1
    }
    const stairNotion = { url: link(root), defaultNote: { path: [child], title: 'Chapter' } }
    for (const id of ['p', 'promoted']) {
      const { projects } = carryProjectStateThroughIdentityChange(
        [{ ...row, id }],
        [{ ...row, stairNotion }]
      )
      expect(projects[0].stairNotion).toEqual(stairNotion)
    }
  })
  it('derives portable project folder names from real Notion page addresses', () => {
    expect(notionProjectFolderName(`https://book.notion.site/%E8%AF%BE%E7%A8%8B-${root}`)).toBe(
      '课程-aaaaaaaa'
    )
    expect(notionProjectFolderName(link(root))).toBe('Notion-aaaaaaaa')
    expect(notionProjectFolderName('plain/project')).toBeNull()
  })
})
