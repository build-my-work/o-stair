import { describe, expect, it } from 'vitest'
import { buildStairFileLink, parseStairFileLink } from './stair-file-link'
import { unified } from 'unified'
import remarkParse from 'remark-parse'

describe('Stair source links', () => {
  it('keeps one-sided English and Chinese parentheses plus CFI intact inside Markdown links', () => {
    for (const text of [
      '(English 中文末尾',
      '中文开头 English)',
      '(中文开头 English',
      'English 中文末尾)'
    ]) {
      const cfi = 'epubcfi(/6/8!/4/2,/1:0,/1:9)'
      const url = buildStairFileLink(
        { worktreeId: 'library', relativePath: 'books/中文(English).epub' },
        {
          kind: 'epub',
          chapter: 3,
          label: '第四章',
          start: 0,
          end: text.length,
          text,
          cfi
        }
      )
      expect(url).not.toMatch(/[()]/)
      const tree = unified().use(remarkParse).parse(`[source](${url})`)
      const paragraph = tree.children[0]
      expect(paragraph.type).toBe('paragraph')
      if (paragraph.type === 'paragraph') {
        const link = paragraph.children[0]
        expect(link.type).toBe('link')
        if (link.type === 'link') {
          expect(link.url).toBe(url)
          expect(parseStairFileLink(link.url)?.reader).toMatchObject({ text, cfi })
        }
      }
    }
  })
  it('round trips the source host and exact passage without interpreting filename URL syntax', () => {
    const source = {
      worktreeId: 'folder:remote',
      filePath: '/remote/books/一本 #1?.epub',
      relativePath: 'books/一本 #1?.epub',
      runtimeEnvironmentId: 'ssh-library'
    }
    const reader = {
      kind: 'epub' as const,
      chapter: 3,
      label: 'Chapter four',
      start: 10,
      end: 20,
      text: 'A passage.',
      cfi: 'epubcfi(/6/8!/4/2:10,/1:0,/1:10)'
    }
    const { filePath: _filePath, ...identity } = source
    expect(parseStairFileLink(buildStairFileLink(source, reader))).toEqual({
      ...identity,
      reader: { ...reader, compact: true, tail: 'A passage.' }
    })
    expect(parseStairFileLink(buildStairFileLink({ ...source, line: 42, column: 3 }))).toEqual({
      ...identity,
      line: 42,
      column: 3
    })
  })

  it('rejects paths escaping a workspace and unsupported locator syntax', () => {
    const encode = (payload: unknown) =>
      `orca://stair/open?payload=${encodeURIComponent(JSON.stringify(payload))}`
    const source = { worktreeId: 'library', filePath: '/repo/book.pdf', relativePath: 'book.pdf' }
    for (const relativePath of [
      '../book.pdf',
      'books/../../book.pdf',
      '/book.pdf',
      'C:\\book.pdf',
      'books\\..\\book.pdf'
    ]) {
      expect(parseStairFileLink(encode({ ...source, relativePath }))).toBeNull()
    }
    expect(
      parseStairFileLink(
        encode({
          ...source,
          reader: { kind: 'pdf', page: -1, label: 'Page 1', start: 0, end: 4, text: 'text' }
        })
      )
    ).toBeNull()
    expect(parseStairFileLink(encode({ ...source, line: 0 }))).toBeNull()
    expect(parseStairFileLink('orca://stair/open?payload=%ZZ')).toBeNull()
    expect(parseStairFileLink('https://stair/open?payload=%7B%7D')).toBeNull()
  })
})
