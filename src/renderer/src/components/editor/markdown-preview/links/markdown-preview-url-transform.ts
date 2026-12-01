import { stairDocumentLinkKind } from '../../../../../../shared/stair/stair-document-link'
import { defaultUrlTransform } from 'react-markdown'

export function markdownPreviewUrlTransform(value: string, key: string): string {
  if (key === 'href' && stairDocumentLinkKind(value)) {
    return value
  }
  if ((key === 'href' || key === 'src') && value.toLowerCase().startsWith('file:')) {
    return value
  }

  return defaultUrlTransform(value)
}
