import { expect, it } from 'vitest'
import {
  captureFileQuoteLocation,
  markdownQuoteStart,
  resolveFileQuoteLocation
} from './file-quotation'

it('keeps the selected occurrence with an unchanged revision and a verified offset', () => {
  const content = 'Hello\r\n😀 twice\r\ntwice'
  const saved = captureFileQuoteLocation(content, 'twice', content.lastIndexOf('twice'))
  expect(resolveFileQuoteLocation(content, 'twice', saved)).toEqual({
    start: 17,
    line: 3,
    column: 1
  })
  expect(resolveFileQuoteLocation(content, 'twice', { ...saved, start: 2 })).toBeNull()
})

it('only relocates a unique exact selection after edits, including older citations', () => {
  const saved = captureFileQuoteLocation('one two', 'two', 4)
  expect(resolveFileQuoteLocation('moved\nfirst two', 'two', saved)).toEqual({
    start: 12,
    line: 2,
    column: 7
  })
  expect(resolveFileQuoteLocation('one two and two', 'two', saved)).toBeNull()
  expect(resolveFileQuoteLocation('removed', 'two', saved)).toBeNull()
  expect(resolveFileQuoteLocation('z\rnew two', 'two', {})).toEqual({
    start: 6,
    line: 2,
    column: 5
  })
})

it('uses Markdown block lines for duplicates and preserves uncertainty within the block', () => {
  const content = 'same\r\n# heading\r\n**same**\r\nsame same'
  expect(markdownQuoteStart(content, 'same', 3, 3)).toBe(content.indexOf('**') + 2)
  expect(markdownQuoteStart(content, 'same', 4, 4)).toBeUndefined()
  expect(markdownQuoteStart(content, 'same', 4, 4, { blockText: 'same same', offset: 5 })).toBe(
    content.lastIndexOf('same')
  )
  expect(captureFileQuoteLocation(content, 'same').start).toBeUndefined()
})
