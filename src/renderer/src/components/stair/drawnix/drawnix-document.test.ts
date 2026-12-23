import { createMindmapDocument, getMindmapAnkiCards } from '@ttsworld/drawnix/editor'
import { PlaitMind } from '@plait/mind'
import { expect, it } from 'vitest'
import { readDrawnixDocument, serializeDrawnixCanvas } from './drawnix-document'

it('keeps every card and inline image attached to a moved node through a native file round trip', () => {
  const document = createMindmapDocument('# Map\n## First\n### Card node\n## Second')
  const root = document.elements[0]
  if (!PlaitMind.isMind(root)) {
    throw new Error('Expected a native mind map')
  }
  const first = root.children[0]
  const moved = first.children[0]
  const second = root.children[1]
  const card = {
    id: '166f7d9a-0868-4236-b46e-98af4ff82de9',
    front: 'Question',
    back: 'Answer',
    frontImages: [
      {
        id: '58f14815-e5a9-4bb6-9f9b-633009f902b4',
        url: 'data:image/png;base64,aGVsbG8=',
        mimeType: 'image/png',
        width: 20,
        height: 10
      }
    ]
  }
  moved.note = 'Node note'
  moved.ankiCards = [
    card,
    { id: '3d336519-f096-4858-b519-989d65eca27a', front: 'More', back: 'Detail' }
  ]
  first.children = []
  second.children = [moved]
  const saved = readDrawnixDocument(
    serializeDrawnixCanvas(document, {
      elements: document.elements,
      viewport: { zoom: 1.5 }
    })
  )
  expect(saved?.viewport.zoom).toBe(1.5)
  expect(saved && getMindmapAnkiCards(saved.elements)).toEqual([
    {
      nodeId: moved.id,
      topic: 'Card node',
      cards: [card, { id: '3d336519-f096-4858-b519-989d65eca27a', front: 'More', back: 'Detail' }]
    }
  ])
  const reopenedRoot = saved?.elements[0]
  if (!PlaitMind.isMind(reopenedRoot)) {
    throw new Error('Expected the saved mind map')
  }
  expect(reopenedRoot.children[1].children[0].note).toBe('Node note')
})
