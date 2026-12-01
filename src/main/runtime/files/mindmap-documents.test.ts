import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { readLocalFileRange } from '../../filesystem/local-file-io/local-file-range-read'
import { writeLocalTextFileWithDiskPrecondition } from '../../filesystem/local-file-io/local-disk-write-precondition'
import { createMindmap, readMindmap, updateMindmap } from './mindmap-documents'
import { mergeDrawnix } from '../../../shared/stair/mindmap/merge-drawnix'

let folder: string
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'orca-drawnix-'))
})
afterEach(async () => {
  await rm(folder, { recursive: true, force: true })
})

const host: Parameters<typeof readMindmap>[0] = {
  resolveRuntimeFileTarget: async () => ({ executionHostId: 'local' }),
  readFileExplorerChunk: (_, path, offset, length) =>
    readLocalFileRange(join(folder, path), offset, length),
  writeFileExplorerFile: (_, path, content, _gen, _ssh, owner, precondition) => {
    expect(owner).toBe('local')
    return writeLocalTextFileWithDiskPrecondition(join(folder, path), content, precondition)
  }
}
const target = { worktree: 'fixture', relativePath: 'book.drawnix' }

it('creates once and commits just one concurrent writer from a shared revision', async () => {
  const first = await createMindmap(host, { ...target, markdown: '# Book\n- Chapter' })
  await expect(createMindmap(host, { ...target, markdown: '# Other' })).rejects.toThrow(
    'already exists'
  )
  const { id } = first.roots[0]!.children[0]!
  const edit = (note: string) =>
    updateMindmap(host, {
      ...target,
      revision: first.revision,
      operations: [{ type: 'set_note', nodeId: id, note }]
    })
  const results = await Promise.allSettled([edit('A'), edit('B')])
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  const saved = await readMindmap(host, target)
  expect(['A', 'B']).toContain(saved.roots[0]!.children[0]!.note)
  await expect(edit('stale')).rejects.toThrow('changed on disk')
  expect((await readMindmap(host, target)).revision).toBe(saved.revision)
})

it('merges a card image with an independent agent edit while rejecting competing card edits', async () => {
  const first = await createMindmap(host, { ...target, markdown: '# Book\n- Chapter' })
  const path = join(folder, target.relativePath)
  const base = await readFile(path, 'utf8')
  const card = {
    id: 'e4b8d7c6-b4de-4ccf-b3ba-f14f14e914b7',
    front: 'Front',
    back: 'Back',
    frontImages: [
      {
        id: 'a6fbd46d-bdbf-48b4-9767-07549aba632f',
        url: 'data:image/png;base64,AA==',
        mimeType: 'image/png'
      }
    ]
  }
  const local = JSON.parse(base)
  local.elements[0].ankiCards = [card]
  await updateMindmap(host, {
    ...target,
    revision: first.revision,
    operations: [{ type: 'set_note', nodeId: first.roots[0]!.children[0]!.id, note: 'From agent' }]
  })
  const merged = mergeDrawnix(base, JSON.stringify(local), await readFile(path, 'utf8'))
  expect(merged).not.toBeNull()
  await writeFile(path, merged!)
  expect((await readMindmap(host, target)).roots[0]!.children[0]!.note).toBe('From agent')
  expect(JSON.parse(merged!).elements[0].ankiCards).toEqual([card])
  local.elements[0].ankiCards[0].front = 'Another front'
  expect(mergeDrawnix(base, JSON.stringify(local), merged!)).toBeNull()
})
