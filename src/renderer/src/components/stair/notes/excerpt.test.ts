import { describe, expect, it } from 'vitest'
import { formatExcerpt, notePath } from './excerpt'

describe('Add Note', () => {
  it('keeps untrusted text inside one quotation with a single source link', () => {
    expect(
      formatExcerpt({
        worktreeId: 'source',
        title: 'A ](https://other) title',
        text: '- first\r\n\r\n<img src=x> & [link](file:///a)\r\n1. last',
        url: 'https://example.org/book_(one)?q=two words'
      })
    ).toBe(
      '> \\- first\n>\n> \\<img src=x\\> &amp; \\[link\\](file:///a)\n> 1\\. last\n\n— [A \\](https://other) title](https://example.org/book_%28one%29?q=two%20words)\n'
    )
    expect(
      formatExcerpt({
        worktreeId: 'source',
        title: 'Book',
        text: 'line',
        url: 'javascript:alert(0)'
      })
    ).toBe('> line\n\n— Book\n')
  })
  it('prevents a saved target or new file from escaping the workspace', () => {
    for (const path of [
      '../notes.md',
      'a\\..\\b.md',
      '/tmp/b.md',
      'C:\\Notes\\a.md',
      '\\\\host\\notes.md',
      'folder/a.md:secret'
    ]) {
      expect(() => notePath(path, true)).toThrow()
    }
    expect(notePath('学习\\摘录', true)).toBe('学习/摘录.md')
    expect(() => notePath('a.ts', false)).toThrow()
  })
})
