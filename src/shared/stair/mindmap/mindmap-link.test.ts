import { expect, it } from 'vitest'
import { stairMindmapUrl, parseStairMindmapUrl } from './mindmap-link'

it('round trips workspace-relative mind map links and accepts notes saved by T Stair', () => {
  const link = {
    repository: 'github.com/team/books',
    projectPath: '课程',
    file: '资料/阅读 1.drawnix'
  }
  const url = stairMindmapUrl(link)!
  expect(url).toMatch(/^ostair:\/\/mindmap\?/)
  expect(parseStairMindmapUrl(url)).toEqual(link)
  expect(
    parseStairMindmapUrl(`https://app.t3.codes/stair/mindmap#${new URL(url).searchParams}`)
  ).toEqual(link)
  const invalid = new URL(url)
  invalid.searchParams.set('file', '../other.drawnix')
  expect(parseStairMindmapUrl(invalid.href)).toBeNull()
  expect(parseStairMindmapUrl(url.replace('ostair://mindmap', 'ostair://user@mindmap'))).toBeNull()
})
