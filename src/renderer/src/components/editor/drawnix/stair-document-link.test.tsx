// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import CommentMarkdown from '../../comment-markdown/CommentMarkdown'
import { MarkdownPreviewBody } from '../markdown-preview/render-tree/MarkdownPreviewBody'
import { resolveMarkdownLinkTarget } from '../markdown/link-routing/markdown-internal-links'

afterEach(cleanup)

it('keeps validated Stair links through native chat and Markdown file rendering', () => {
  const source = 'ostair://source/54e13194-8165-4e85-b539-704d35a4fd1c'
  const mindmap = 'ostair://mindmap?repository=example.org%2Fbook&project=&file=one.drawnix'
  const invalid = `${source}?redirect=https://example.org`
  const content = `[Source](${source}) [Map](${mindmap}) [Invalid](${invalid})`
  const preview = render(<MarkdownPreviewBody content={content} components={{}} />)
  const chat = render(<CommentMarkdown content={content} allowFileUriLinks />)
  for (const { container } of [chat, preview]) {
    const [quote, map, bad] = container.querySelectorAll('a')
    expect(quote?.getAttribute('href')).toBe(source)
    expect(map?.getAttribute('href')).toBe(mindmap)
    expect(bad?.getAttribute('href')).toBeFalsy()
  }
  expect(resolveMarkdownLinkTarget(source, '/work/guide.md', '/work')).toEqual({
    kind: 'external',
    url: source
  })
  expect(resolveMarkdownLinkTarget(invalid, '/work/guide.md', '/work')).toBeNull()
})
