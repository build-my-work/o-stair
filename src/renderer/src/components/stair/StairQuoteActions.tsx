import { useEffect, useId, useState } from 'react'
import { create } from 'zustand'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { openAddToChatMenuAt } from '@/components/native-chat/selection-quotes/add-to-chat-point-menu'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { selectNoteBinding, openStairNotionNote, useStairNotionBinding } from './StairNotionNotes'
import { findProjectNotes, saveStairNote, stairNoteProject } from './stair-note-file'
import { stairQuoteMarkdown, type StairExcerpt } from './stair-citation'
import type { StairReaderQuote } from './reader-location'

type NoteRequest = {
  id: string
  markdown: string
  project: ReturnType<typeof stairNoteProject>
  initialPath: string
  threadPreference?: string
}
const useNoteRequest = create<{ request: NoteRequest | null }>(() => ({ request: null }))

export function openStairNote(
  excerpt: StairExcerpt,
  mode: 'default' | 'choose' | 'new' = 'default'
): void {
  try {
    const markdown = stairQuoteMarkdown(excerpt)
    if (selectNoteBinding(useAppStore.getState(), excerpt.worktreeId)) {
      openStairNotionNote(excerpt.worktreeId, markdown, mode)
      return
    }
    const project = stairNoteProject(excerpt.worktreeId)
    const threadPreference =
      excerpt.source.kind === 'chat'
        ? `${project.preference}:${excerpt.source.sessionId}`
        : undefined
    const previous =
      (threadPreference ? localStorage.getItem(threadPreference) : null) ??
      localStorage.getItem(project.preference) ??
      ''
    const request = {
      id: createNonSecureContextUuid(),
      project,
      markdown,
      initialPath: previous,
      threadPreference
    }
    if (previous && mode === 'default') {
      void saveStairNote(project, previous, markdown, request.id, false)
        .then(() => toast.success(previous))
        .catch((error: unknown) => {
          toast.error(
            error instanceof Error
              ? error.message
              : translate('stair.note.failed', 'Could not save the selection.')
          )
          useNoteRequest.setState({ request })
        })
    } else {
      useNoteRequest.setState({ request })
    }
  } catch (error) {
    toast.error(
      error instanceof Error
        ? error.message
        : translate('stair.note.failed', 'Could not save the selection.')
    )
  }
}

export function chooseStairChat(excerpt: StairExcerpt, point: { x: number; y: number }): void {
  try {
    openAddToChatMenuAt({
      worktreeId: excerpt.worktreeId,
      quote: stairQuoteMarkdown(excerpt),
      launchSource: 'native_chat',
      projectChats: true,
      ...point
    })
  } catch (error) {
    toast.error(
      error instanceof Error
        ? error.message
        : translate('stair.note.failed', 'Could not save the selection.')
    )
  }
}

export function StairNoteActions({
  excerpt,
  dismiss,
  size = 'xs'
}: {
  excerpt: StairExcerpt
  dismiss?: () => void
  size?: 'xs' | 'sm'
}) {
  const t = useTranslate()
  const binding = useStairNotionBinding(excerpt.worktreeId)
  function open(mode: 'default' | 'choose' | 'new') {
    dismiss?.()
    openStairNote(excerpt, mode)
  }
  return (
    <>
      <Button
        size={size}
        variant="ghost"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => open('default')}
      >
        {binding?.defaultNote?.title ?? t('stair.note.add', 'Add note')}
      </Button>
      <Button
        size={size}
        variant="ghost"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => open('choose')}
      >
        {binding ? t('stair.notion.choose', 'Choose page') : t('stair.note.choose', 'Choose note…')}
      </Button>
      {binding && (
        <Button
          size={size}
          variant="ghost"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => open('new')}
        >
          {t('stair.notion.create', 'Create a child page')}
        </Button>
      )}
    </>
  )
}

export function StairQuoteActions({ worktreeId, filePath, text, locator }: StairReaderQuote) {
  const t = useTranslate()
  const quote: StairExcerpt = { worktreeId, text, source: { kind: 'book', filePath, locator } }
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          chooseStairChat(quote, { x: rect.left, y: rect.bottom })
        }}
      >
        {t('components.native-chat.addSelectionToChat', 'Add to chat')}
      </Button>
      <StairNoteActions excerpt={quote} size="sm" />
    </>
  )
}

function NoteForm({ request }: { request: NoteRequest }) {
  const t = useTranslate()
  const [path, setPath] = useState(request.initialPath || 'notes.md')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const suggestionsId = useId()
  const [suggestions, setSuggestions] = useState<string[]>([])
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void findProjectNotes(request.project, path, controller.signal)
        .then((matches) => {
          if (!controller.signal.aborted) {
            setSuggestions(matches)
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSuggestions([])
          }
        })
    }, 150)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [request.project, path])
  const close = () => useNoteRequest.setState({ request: null })
  const submit = async () => {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      await saveStairNote(request.project, path.trim(), request.markdown, request.id, true)
      localStorage.setItem(request.project.preference, path.trim())
      if (request.threadPreference) {
        localStorage.setItem(request.threadPreference, path.trim())
      }
      toast.success(t('stair.note.saved', 'Selection saved to note'), { description: path.trim() })
      close()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t('stair.note.failed', 'Could not save the selection.')
      )
    }
    setBusy(false)
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('stair.note.choose', 'Choose note…')}</DialogTitle>
          </DialogHeader>
          <label className="my-3 block">
            {t('stair.note.path', 'Project Markdown file')}
            <Input
              list={suggestionsId}
              value={path}
              onChange={(e) => setPath(e.currentTarget.value)}
              autoFocus
              disabled={busy}
            />
          </label>
          <datalist id={suggestionsId}>
            {suggestions.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={busy || !path.trim()}>
              {t('stair.note.save', 'Save selection')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function StairLocalNoteDialog() {
  const request = useNoteRequest((s) => s.request)
  return request ? <NoteForm key={request.id} request={request} /> : null
}
