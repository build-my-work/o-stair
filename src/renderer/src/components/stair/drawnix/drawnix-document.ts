import { parseDrawnixDocument, type DrawnixDocument } from '@ttsworld/drawnix/editor'

export function readDrawnixDocument(content: string): DrawnixDocument | null {
  try {
    return parseDrawnixDocument(content)
  } catch {
    return null
  }
}

export function serializeDrawnixCanvas(
  document: DrawnixDocument,
  canvas: Pick<DrawnixDocument, 'elements' | 'viewport' | 'theme'>
): string {
  return JSON.stringify({
    ...document,
    elements: canvas.elements,
    viewport: canvas.viewport,
    ...(canvas.theme === undefined ? {} : { theme: canvas.theme })
  })
}
