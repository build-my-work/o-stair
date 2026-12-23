import { useState } from 'react'
import { Highlighter, List, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { addNote } from '@/components/stair/notes/actions'
import { openAddToChatMenuAt } from '@/components/native-chat/selection-quotes/add-to-chat-point-menu'
import type {
  StairFileSource,
  StairReaderLocator
} from '../../../../../shared/stair/stair-file-link'
import { updateReaderState, useReaderState } from './reader-state'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { createReaderExcerpt, readerChatQuote } from './reader-excerpt'

export function ReaderActions({
  source,
  stateKey,
  title,
  selection,
  onReveal
}: {
  source: StairFileSource | null
  stateKey: string | null
  title: string
  selection: StairReaderLocator | null
  onReveal: (locator: StairReaderLocator) => void
}): React.JSX.Element {
  const t = useTranslate()
  const state = useReaderState(stateKey)
  const [open, setOpen] = useState(false)
  const excerpt = selection && source ? createReaderExcerpt(source, title, selection) : null
  const saveHighlight = (): void => {
    if (!stateKey || !selection) {
      return
    }
    try {
      updateReaderState(stateKey, (current) => ({
        ...current,
        highlights: [
          ...current.highlights,
          { id: createNonSecureContextUuid(), locator: selection }
        ]
      }))
    } catch {
      toast.error(t('stair.reader.saveFailed', 'The reading state could not be saved.'))
    }
  }
  return (
    <div className="shrink-0 border-b bg-background text-foreground">
      <div className="flex flex-wrap items-center gap-1 px-2 py-1">
        {selection ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={!excerpt}
              onClick={(event) => {
                if (!excerpt) {
                  return
                }
                const rect = event.currentTarget.getBoundingClientRect()
                openAddToChatMenuAt({
                  worktreeId: excerpt.worktreeId,
                  quote: readerChatQuote(excerpt),
                  launchSource: 'native_chat',
                  x: rect.left,
                  y: rect.bottom
                })
              }}
            >
              {t('components.native-chat.addSelectionToChat', 'Add to chat')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!excerpt}
              onClick={() => {
                if (excerpt) {
                  addNote(excerpt)
                }
              }}
            >
              {t('stair.addNote', 'Add Note')}
            </Button>
            <Button size="sm" variant="ghost" disabled={!stateKey} onClick={saveHighlight}>
              <Highlighter />
              {t('stair.reader.highlight', 'Highlight')}
            </Button>
          </>
        ) : null}
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          <List />
          {t('stair.reader.highlights', 'Highlights')} {state.highlights.length || ''}
        </Button>
      </div>
      {open ? (
        <ul
          aria-label={t('stair.reader.highlights', 'Highlights')}
          className="max-h-48 overflow-y-auto scrollbar-sleek px-2 pb-2"
        >
          {state.highlights.length === 0 ? (
            <li className="px-2 py-2 text-xs text-muted-foreground">
              {t('stair.reader.noHighlights', 'No highlights yet.')}
            </li>
          ) : null}
          {state.highlights.map((entry) => (
            <li key={entry.id} className="flex items-start gap-1 rounded-md hover:bg-accent">
              <button
                className="min-w-0 flex-1 px-2 py-1 text-left text-xs"
                onClick={() => onReveal(entry.locator)}
              >
                <span className="block text-muted-foreground">{entry.locator.label}</span>
                <span className="line-clamp-2 whitespace-pre-line">
                  {entry.locator.displayText ?? entry.locator.text}
                </span>
              </button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t('stair.reader.removeHighlight', 'Remove highlight')}
                onClick={() => {
                  if (!stateKey) {
                    return
                  }
                  try {
                    updateReaderState(stateKey, (current) => ({
                      ...current,
                      highlights: current.highlights.filter((item) => item.id !== entry.id)
                    }))
                  } catch {
                    toast.error(
                      t('stair.reader.saveFailed', 'The reading state could not be saved.')
                    )
                  }
                }}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
