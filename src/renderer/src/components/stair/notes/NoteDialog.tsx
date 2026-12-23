import { useEffect, useState } from 'react'
import { FileText, Check, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { appendNotionNote, NotionNotePicker } from '../notion/note-target'
import { showStairDialog, type NoteRequest } from './actions'
import { formatExcerpt, notePath } from './excerpt'
import { listMarkdownNotes, writeMarkdownNote } from './markdown-note'
import { rememberNote, targetLabel, useNoteTarget, type NoteTarget } from './targets'

function MarkdownTargets({
  value,
  onSelect,
  worktreeId
}: {
  value: string
  onSelect: (path: string) => void
  worktreeId: string
}): React.JSX.Element {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const [paths, setPaths] = useState<string[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    listMarkdownNotes(worktreeId).then(
      (files) => {
        if (current) {
          setPaths(files)
        }
      },
      (reason) => {
        if (current) {
          setError(String(reason))
        }
      }
    )
    return () => {
      current = false
    }
  }, [worktreeId])
  const filtered = paths?.filter((p) => p.toLowerCase().includes(query.toLowerCase()))
  return (
    <div className="space-y-2">
      <Input
        placeholder={t('stair.notes.findMarkdown', 'Find a Markdown file')}
        aria-label={t('stair.notes.findMarkdown', 'Find a Markdown file')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="max-h-44 overflow-y-auto scrollbar-sleek rounded-md border p-1">
        {filtered?.slice(0, 100).map((path) => (
          <Button
            key={path}
            variant="ghost"
            size="sm"
            className="w-full justify-start"
            onClick={() => onSelect(path)}
          >
            <FileText />
            <span className="truncate">{path}</span>
            {value === path && <Check className="ml-auto" />}
          </Button>
        ))}
        {(!filtered?.length || error) && (
          <p className="p-2 text-xs text-muted-foreground">
            {error ||
              (paths
                ? t('stair.notes.noMatches', 'No matching notes')
                : t('stair.notes.loading', 'Loading notes…'))}
          </p>
        )}
      </div>
    </div>
  )
}

export default function NoteDialog({
  request,
  open
}: {
  request: NoteRequest
  open: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { worktreeId, excerpt } = request
  const saved = useNoteTarget(worktreeId)
  const [initial] = useState(saved)
  const [mode, setMode] = useState<'markdown' | 'new' | 'notion'>(initial?.kind ?? 'markdown')
  const [target, setTarget] = useState<NoteTarget | null>(initial)
  const [remember, setRemember] = useState(!initial || !excerpt)
  const [name, setName] = useState('')
  const bindingUrl = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [choosing, setChoosing] = useState(!initial || !excerpt)

  const submit = async (): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    setError('')
    try {
      const selected: NoteTarget | null =
        mode === 'new' ? { kind: 'markdown', path: notePath(name, true) } : target
      if (!selected) {
        setError(t('stair.notes.chooseNote', 'Choose a note.'))
        setBusy(false)
        return
      }
      const markdown = excerpt ? formatExcerpt(excerpt) : ''
      if (selected.kind === 'markdown') {
        if (markdown || mode === 'new') {
          await writeMarkdownNote(worktreeId, selected.path, mode === 'new', markdown)
        }
      } else if (markdown) {
        await appendNotionNote(worktreeId, selected.page, markdown)
      }
      if (remember && !excerpt) {
        await rememberNote(worktreeId, selected)
      } else if (remember) {
        try {
          await rememberNote(worktreeId, selected)
        } catch {
          toast.warning(
            t(
              'stair.notes.targetNotSaved',
              'The note was saved but the target could not be remembered.'
            )
          )
        }
      }
      toast.success(
        excerpt
          ? t('stair.notes.added', 'Added to note')
          : t('stair.notes.targetSaved', 'Note target saved'),
        {
          description: targetLabel(selected)
        }
      )
      showStairDialog(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (!open && !busy) {
          showStairDialog(null)
        }
      }}
    >
      <DialogContent scrollable className="max-h-[85vh] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {excerpt ? t('stair.addNote', 'Add Note') : t('stair.notes.target', 'Note target')}
          </DialogTitle>
          <DialogDescription>
            {excerpt
              ? [excerpt.title, excerpt.location].filter(Boolean).join(' · ')
              : t(
                  'stair.notes.chooseDestination',
                  'Choose where to save excerpts from this project.'
                )}
          </DialogDescription>
        </DialogHeader>
        {excerpt && (
          <blockquote className="line-clamp-4 border-l-2 pl-3 text-sm text-muted-foreground whitespace-pre-wrap wrap-anywhere">
            {excerpt.text}
          </blockquote>
        )}
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          {target && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">
                {target.kind === 'markdown'
                  ? t('stair.notes.markdown', 'Markdown')
                  : t('stair.notion.name', 'Notion')}
              </span>
              <span className="min-w-0 flex-1 truncate" title={targetLabel(target)}>
                {targetLabel(target)}
              </span>
              {!choosing && (
                <Button size="xs" variant="outline" onClick={() => setChoosing(true)}>
                  {t('stair.notes.change', 'Change')}
                </Button>
              )}
            </div>
          )}
          {choosing && (
            <>
              <div className="flex gap-1">
                {(['markdown', 'new', 'notion'] as const).map((item) => (
                  <Button
                    size="sm"
                    variant={mode === item ? 'secondary' : 'ghost'}
                    key={item}
                    aria-pressed={mode === item}
                    onClick={() => {
                      if (item !== mode) {
                        setMode(item)
                        setTarget(null)
                        setError('')
                      }
                    }}
                  >
                    {item === 'new' ? (
                      <>
                        <Plus />
                        {t('stair.notes.newFile', 'New file')}
                      </>
                    ) : item === 'markdown' ? (
                      t('stair.notes.markdown', 'Markdown')
                    ) : (
                      t('stair.notion.name', 'Notion')
                    )}
                  </Button>
                ))}
              </div>
              {mode === 'markdown' ? (
                <MarkdownTargets
                  worktreeId={worktreeId}
                  value={target?.kind === 'markdown' ? target.path : ''}
                  onSelect={(path) => setTarget({ kind: 'markdown', path })}
                />
              ) : mode === 'new' ? (
                <Input
                  placeholder={t('stair.notes.fileName', 'Notes.md')}
                  aria-label={t('stair.notes.newPath', 'New Markdown path')}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              ) : (
                <NotionNotePicker
                  bindingUrl={bindingUrl}
                  worktreeId={worktreeId}
                  onSelect={(page) => setTarget({ kind: 'notion', page })}
                />
              )}
              {excerpt && (
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
                  {t('stair.notes.projectDefault', 'Use as project default')}
                </label>
              )}
            </>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => showStairDialog(null)}>
            {t('stair.notes.cancel', 'Cancel')}
          </Button>
          <Button
            disabled={busy || (mode === 'new' ? !name.trim() : !target)}
            onClick={() => void submit()}
          >
            {busy
              ? t('stair.notes.saving', 'Saving…')
              : excerpt
                ? t('stair.addNote', 'Add Note')
                : t('stair.notes.saveTarget', 'Save target')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
