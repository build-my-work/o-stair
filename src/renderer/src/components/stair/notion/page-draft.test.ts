import { describe, expect, it } from 'vitest'
import { refreshNotionDraft } from './page-draft'

describe('Notion draft preservation', () => {
  it('keeps edited content and pending additions while refreshing the saved page', () => {
    const edited = { markdown: 'Unsaved edit', baseline: 'Saved text', addition: 'Pending quote' }
    expect(refreshNotionDraft(edited, 'Saved text\nAppended link')).toBe(edited)
    expect(
      refreshNotionDraft({ ...edited, markdown: 'Saved text' }, 'Saved text\nAppended link')
    ).toEqual({
      markdown: 'Saved text\nAppended link',
      baseline: 'Saved text\nAppended link',
      addition: 'Pending quote'
    })
    expect(refreshNotionDraft(undefined, 'Another page')).toEqual({
      markdown: 'Another page',
      baseline: 'Another page',
      addition: ''
    })
  })
})
