import { Drawnix } from '@ttsworld/drawnix'
import type { DrawnixDocument, DrawnixEditor } from '@ttsworld/drawnix/editor'
import { Copy, Loader2, Save } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { translate } from '@/i18n/i18n'
import { copyLinkText } from '@/lib/clipboard/copy-link-text'
import { editorShortcutMatches } from '@/components/editor/commands/editor-shortcuts'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { registerEditorFrameFlush } from '@/components/editor/save/flush/editor-pending-flush'
import { buildStairFileLink } from '../../../../../shared/stair/stair-file-link'
import { readDrawnixDocument, serializeDrawnixCanvas } from './drawnix-document'
import '@ttsworld/drawnix/index.css'
import './drawnix-viewer.css'

type DrawnixViewerProps = {
  file: OpenFile
  content: string
  onContentChange: (content: string) => void
  onDirtyStateHint: (dirty: boolean) => void
  onSave: (content: string) => Promise<boolean>
}

export default function DrawnixViewer({
  file,
  content,
  onContentChange,
  onDirtyStateHint,
  onSave
}: DrawnixViewerProps): React.JSX.Element {
  const t = useTranslate()
  const [shown, setShown] = useState(() => ({
    content,
    document: readDrawnixDocument(content),
    generation: 0
  }))
  const editorRef = useRef<{ editor: DrawnixEditor; snapshot: string } | null>(null)
  const latest = useRef({ file, content, shown, onContentChange, onDirtyStateHint, onSave })
  const [saving, setSaving] = useState(false)
  useLayoutEffect(() => {
    latest.current = { file, content, shown, onContentChange, onDirtyStateHint, onSave }
  })

  const stage = useCallback((canvas: Pick<DrawnixDocument, 'elements' | 'viewport' | 'theme'>) => {
    const state = latest.current
    const current = editorRef.current
    if (state.file.readOnly || !state.shown.document || !current) {
      return
    }
    const next = serializeDrawnixCanvas(state.shown.document, canvas)
    if (next === current.snapshot) {
      return
    }
    current.snapshot = next
    setShown({ ...state.shown, content: next, document: { ...state.shown.document, ...canvas } })
    state.onContentChange(next)
  }, [])

  const flush = useCallback(async (): Promise<boolean> => {
    const current = editorRef.current
    if (!current || latest.current.file.readOnly) {
      return true
    }
    const status = await current.editor.waitForPendingCardImages()
    const document = readDrawnixDocument(current.editor.serialize())
    if (!document) {
      return false
    }
    stage(document)
    if (status === 'timeout') {
      latest.current.onDirtyStateHint(true)
      toast.warning(
        translate('stair.drawnix.imagesPending', 'Some card images are still processing.')
      )
      return false
    }
    return true
  }, [stage])

  useEffect(() => registerEditorFrameFlush(file.id, flush), [file.id, flush])

  useEffect(() => {
    if (content === shown.content) {
      return
    }
    let cancelled = false
    void (async () => {
      const current = editorRef.current
      const status = await current?.editor.waitForPendingCardImages()
      if (cancelled || status === 'timeout') {
        return
      }
      editorRef.current = null
      setShown((previous) => ({
        content,
        document: readDrawnixDocument(content),
        generation: previous.generation + 1
      }))
    })()
    return () => {
      cancelled = true
    }
  }, [content, shown.content])

  const save = async (): Promise<void> => {
    if (saving || file.readOnly) {
      return
    }
    setSaving(true)
    await flush()
      .then(async (ready) => {
        if (ready) {
          await latest.current.onSave(editorRef.current?.snapshot ?? latest.current.content)
        }
      })
      .finally(() => setSaving(false))
  }

  const document = shown.document
  if (!document) {
    return (
      <div role="alert" className="p-4 text-sm text-destructive">
        {t('stair.drawnix.invalidDocument', 'This file is not a valid Drawnix board.')}
      </div>
    )
  }
  return (
    <div
      data-stair-drawnix
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
      onKeyDownCapture={(event) => {
        if (!file.readOnly && editorShortcutMatches('editor.save', event.nativeEvent)) {
          event.preventDefault()
          event.stopPropagation()
          void save()
        }
      }}
    >
      <div className="flex shrink-0 items-center justify-end gap-1 border-b border-border px-2 py-1">
        <Button
          variant="ghost"
          size="xs"
          onClick={() => {
            try {
              void copyLinkText(
                buildStairFileLink({
                  worktreeId: file.worktreeId,
                  filePath: file.filePath,
                  relativePath: file.relativePath,
                  runtimeEnvironmentId: file.runtimeEnvironmentId
                }),
                t('stair.drawnix.linkCopied', 'Mind map link copied')
              )
            } catch {
              toast.error(
                t('stair.drawnix.linkUnavailable', 'This mind map has no workspace link.')
              )
            }
          }}
        >
          <Copy />
          {t('stair.drawnix.copyLink', 'Copy mind map link')}
        </Button>
        {!file.readOnly && (
          <Button variant="ghost" size="xs" disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Save />}
            {t('stair.drawnix.save', 'Save')}
          </Button>
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        <Drawnix
          key={shown.generation}
          value={document.elements}
          viewport={document.viewport}
          {...(document.theme ? { theme: document.theme } : {})}
          afterInit={(board) => {
            board.options.readonly = file.readOnly === true
          }}
          onEditorReady={(editor) => {
            const canvas = readDrawnixDocument(editor.serialize()) ?? document
            editorRef.current = { editor, snapshot: serializeDrawnixCanvas(document, canvas) }
          }}
          onChange={(change) => {
            if (!('operations' in change)) {
              return
            }
            stage({ elements: change.children, viewport: change.viewport, theme: change.theme })
          }}
        />
      </div>
    </div>
  )
}
