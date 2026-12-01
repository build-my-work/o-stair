import { stairDocumentLinkKind } from '../../../../shared/stair/stair-document-link'

export function routeStairDocumentLink(
  url: string,
  worktreeId?: string | null
): 'stair-document' | 'none' | null {
  const stairLink = stairDocumentLinkKind(url)
  if (stairLink === 'mindmap') {
    void import('@/components/editor/drawnix/mindmap-link').then(({ openStairMindmapLink }) =>
      openStairMindmapLink(url, worktreeId)
    )
    return 'stair-document'
  }
  if (stairLink === 'source') {
    void import('@/components/stair/stair-citation').then(({ tryOpenStairCitation }) =>
      tryOpenStairCitation(url, worktreeId)
    )
    return 'stair-document'
  }
  if (/^ostair:/i.test(url.trim())) {
    return 'none'
  }
  return null
}
