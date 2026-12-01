import { mkdtemp, writeFile, readFile, mkdir, link, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { appendWorkspaceNote } from './stair-note-append'
let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'stair-append-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

it('appends concurrent captures once each while retaining existing UTF-8 bytes and CRLF', async () => {
  const p = join(root, 'notes.md')
  await writeFile(p, '\ufeff已有笔记\r\n')
  const add = (i: number) =>
    appendWorkspaceNote(root, 'notes.md', `> 段落 ${i}\n> 第二行`, `request-${i}`, false)
  await Promise.all([add(1), add(2), add(1)])
  const saved = await readFile(p, 'utf8')
  expect(saved.startsWith('\ufeff已有笔记\r\n\r\n')).toBe(true)
  expect(saved.match(/<!-- stair-note:request-1 -->/g)).toHaveLength(1)
  expect(saved.match(/<!-- stair-note:request-2 -->/g)).toHaveLength(1)
  expect(saved).toContain('> 段落 2\r\n> 第二行')
})
it('refuses missing defaults, non-text bytes and paths that resolve outside the project', async () => {
  const dir = join(root, 'project')
  await mkdir(dir)
  const original = join(root, 'original.md')
  await writeFile(original, 'existing')
  await symlink(root, join(dir, 'up'), 'dir')
  await symlink(original, join(dir, 'leaf.md'))
  await link(original, join(dir, 'hard.md'))
  await writeFile(join(dir, 'binary.md'), Buffer.from([255, 0]))
  for (const p of [
    '../original.md',
    'up/original.md',
    'leaf.md',
    'hard.md',
    'binary.md',
    'missing.md'
  ]) {
    await expect(appendWorkspaceNote(dir, p, '> quote', 'id', false)).rejects.toThrow()
  }
  expect(await readFile(original, 'utf8')).toBe('existing')
  expect(await readFile(join(dir, 'binary.md'))).toEqual(Buffer.from([255, 0]))
  await appendWorkspaceNote(dir, 'new.md', '> quote', 'id', true)
  expect(await readFile(join(dir, 'new.md'), 'utf8')).toBe('> quote\n\n<!-- stair-note:id -->\n')
})
