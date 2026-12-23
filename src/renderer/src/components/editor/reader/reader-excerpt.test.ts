import { expect, it } from 'vitest'
import { createReaderExcerpt, readerChatQuote } from './reader-excerpt'

it('keeps the complete excerpt and source when a book is outside its workspace', () => {
  const excerpt = createReaderExcerpt(
    { worktreeId: 'library', relativePath: '/outside/book.pdf', filePath: '/outside/book.pdf' },
    'A book',
    {
      kind: 'pdf',
      page: 3,
      label: 'Page 3',
      start: 0,
      end: 16,
      text: 'FirstSecond line',
      displayText: 'First\nSecond line'
    }
  )
  expect(excerpt).toEqual({
    worktreeId: 'library',
    title: 'A book',
    text: 'First\nSecond line',
    location: 'Page 3 · /outside/book.pdf'
  })
  expect(readerChatQuote(excerpt)).toBe(
    '> First\n> Second line\n\nA book · Page 3 · /outside/book.pdf\n\n'
  )
})
