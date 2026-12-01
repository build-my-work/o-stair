import { parseStairMindmapUrl } from './mindmap/mindmap-link'
import { parseStairSourceId } from './stair-source-link'

export function stairDocumentLinkKind(url: string): 'mindmap' | 'source' | null {
  if (!url.startsWith('ostair://') && !url.startsWith('https://app.t3.codes/stair/')) {
    return null
  }
  if (parseStairSourceId(url)) {
    return 'source'
  }
  return parseStairMindmapUrl(url) ? 'mindmap' : null
}
