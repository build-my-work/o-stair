// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { captureReadingRange, findReadingRange } from './reading-range'
import { buildStairFileLink, parseStairFileLink } from '../../../../../shared/stair/stair-file-link'

it('keeps PDF line breaks in the excerpt while locating against the unchanged DOM text', () => {
  const root = document.createElement('div')
  root.className = 'textLayer'
  root.innerHTML = '<span>First line</span><br><span>Second line</span>'
  document.body.append(root)
  const range = document.createRange()
  range.selectNodeContents(root)
  const selected = document.getSelection()
  selected?.removeAllRanges()
  selected?.addRange(range)
  const result = captureReadingRange(root)
  expect(result).toEqual({
    start: 0,
    end: 21,
    text: 'First lineSecond line',
    displayText: 'First line\nSecond line'
  })
  expect(result && findReadingRange(root, result)?.toString()).toBe('First lineSecond line')
  root.remove()
})

it('returns to a long Chinese passage through a compact link with verified text anchors', () => {
  const passage = '阅读原文需要保留准确位置。'.repeat(500)
  const root = document.createElement('div')
  root.textContent = `开头。${passage}结尾。`
  const url = buildStairFileLink(
    {
      worktreeId: 'folder:library',
      relativePath: '图书/中文.epub',
      filePath: '/books/图书/中文.epub'
    },
    {
      kind: 'epub',
      chapter: 3,
      label: '第四章',
      start: 3,
      end: 3 + passage.length,
      text: passage
    }
  )
  expect(url.length).toBeLessThan(2_000)
  const parsed = parseStairFileLink(url)
  expect(parsed?.reader && findReadingRange(root, parsed.reader)?.toString()).toBe(passage)
  root.textContent = `开头。${'改'.repeat(passage.length)}结尾。`
  expect(parsed?.reader && findReadingRange(root, parsed.reader)).toBeNull()
})
