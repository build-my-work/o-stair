import { describe, expect, it } from 'vitest'
import { parseStairMindmapLink, resolveLegacyMindmapFile } from './stair-mindmap-link'

describe('T Stair mind map links', () => {
  it('opens a repository-relative file only in an unambiguous matching workspace', () => {
    const value =
      'https://app.t3.codes/stair/mindmap#repository=github.com%2Freader%2Fnotes&project=books&file=maps%2Fchapter.drawnix'
    const link = parseStairMindmapLink(value)
    expect(link).toEqual({
      repository: 'github.com/reader/notes',
      projectPath: 'books',
      file: 'maps/chapter.drawnix'
    })
    if (!link) {
      throw new Error('Expected a valid native link')
    }
    const workspaces = [
      {
        worktreeId: 'notes',
        rootPath: 'C:\\notes',
        repository: 'github.com/reader/notes',
        runtimeEnvironmentId: 'remote-reader'
      }
    ]
    expect(resolveLegacyMindmapFile(link, workspaces)).toEqual({
      worktreeId: 'notes',
      filePath: 'C:/notes/books/maps/chapter.drawnix',
      relativePath: 'books/maps/chapter.drawnix',
      runtimeEnvironmentId: 'remote-reader'
    })
    expect(
      resolveLegacyMindmapFile(link, [{ ...workspaces[0], repository: 'github.com/other/notes' }])
    ).toBeNull()
    expect(
      resolveLegacyMindmapFile(link, [...workspaces, { ...workspaces[0], worktreeId: 'copy' }])
    ).toBeNull()
    expect(
      parseStairMindmapLink(value.replace('maps%2Fchapter.drawnix', '..%2Foutside.drawnix'))
    ).toBeNull()
    expect(
      parseStairMindmapLink(value.replace('app.t3.codes', 'app.t3.codes.example.com'))
    ).toBeNull()
  })
})
