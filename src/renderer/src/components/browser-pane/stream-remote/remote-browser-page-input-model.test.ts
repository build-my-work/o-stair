import { describe, expect, it } from 'vitest'
import { readRemoteContextMenuResult } from './remote-browser-page-input-model'

const anchor = { prefix: 'Second preface', suffix: 'second ending.' }
const selection = {
  selectionText: 'The passage',
  pageUrl: 'https://book.test/',
  selectionAnchor: anchor
}

describe('remote browser quotation context', () => {
  it('preserves the two short context terms returned by the page', () => {
    expect(readRemoteContextMenuResult({ result: JSON.stringify(selection) })).toMatchObject(
      selection
    )
  })

  it.each([
    { ...selection, selectionAnchor: { prefix: 'x'.repeat(73), suffix: '' } },
    { ...selection, selectionAnchor: { ...anchor, extra: 'unrelated page contents' } },
    { ...selection, selectionText: '' },
    {
      ...selection,
      editable: {
        canCopy: true,
        canUndo: true,
        canRedo: true,
        canCut: true,
        canPaste: true,
        canSelectAll: true
      }
    }
  ])('omits unusable context while preserving the original selection', (data) => {
    const menu = readRemoteContextMenuResult({ result: JSON.stringify(data) })
    expect(menu?.selectionText).toBe(data.selectionText)
    expect(menu?.selectionAnchor).toBeUndefined()
  })

  it('drops oversized selections together with their context', () => {
    const data = { ...selection, selectionText: 'x'.repeat(256 * 1024 + 1) }
    const menu = readRemoteContextMenuResult({ result: JSON.stringify(data) })
    expect(menu?.selectionText).toBe('')
    expect(menu?.selectionAnchor).toBeUndefined()
  })
})
