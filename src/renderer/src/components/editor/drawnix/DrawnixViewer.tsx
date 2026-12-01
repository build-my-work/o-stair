import { use, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Drawnix } from '@ttsworld/drawnix'
import {
  parseDrawnixDocument,
  type DrawnixDocument,
  type DrawnixEditor
} from '@ttsworld/drawnix/editor'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../ui/button'
import { editorShortcutMatches } from '../commands/editor-shortcuts'
import { registerEditorFrameFlush } from '../save/flush/editor-pending-flush'
import {
  countCustomEditorMergingView,
  useCustomEditorOutsideMerge
} from '../plugin-editors/use-custom-editor-outside-merge'
import { mergeDrawnix } from '../../../../../shared/stair/mindmap/merge-drawnix'
import {
  DRAWNIX_MAX_BYTES,
  EMPTY_DRAWNIX
} from '../../../../../shared/stair/mindmap/drawnix-format'
import { copyMindmapLink } from './mindmap-link'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import '@ttsworld/drawnix/index.css'

type Props = {
  file: OpenFile
  content: string
  onChange: (content: string) => void
  onDirty: (dirty: boolean) => void
  onSave: (content: string) => Promise<boolean>
}

function loadDocument(text: string): DrawnixDocument | null {
  try {
    return parseDrawnixDocument(text)
  } catch {
    return null
  }
}

// Image decoding can outlive a canvas when switching tabs. Wait before opening a new canvas for its draft.
const releasingViews = new Map<string, Promise<boolean>>()

export default function DrawnixViewer(props: Props): React.JSX.Element {
  const [releasing] = useState(() => releasingViews.get(props.file.id))
  if (releasing) {
    use(releasing)
  }
  return <DrawnixCanvas {...props} />
}

function DrawnixCanvas(props: Props): React.JSX.Element {
  const { file, content } = props
  const t = useTranslate()
  const [board, setBoard] = useState(() => loadDocument(content))
  const [generation, setGeneration] = useState(0)
  const editor = useRef<DrawnixEditor | null>(null)
  const buffer = useRef(content)
  const lastCanvas = useRef('')
  const mounted = useRef(true)
  const latest = useRef({ ...props, board, t })
  useLayoutEffect(() => {
    latest.current = { ...props, board, t }
  })
  const session = useMemo(() => {
    const replace = (text: string): void => {
      buffer.current = text
      editor.current = null
      setBoard(loadDocument(text))
      setGeneration((value) => value + 1)
    }
    const stage = (
      canvas: Pick<DrawnixDocument, 'elements' | 'viewport' | 'theme'>,
      releasing = false
    ): boolean => {
      const { board: document, onChange, onDirty, file: current, t: translate } = latest.current
      if (!document || current.readOnly || (!mounted.current && !releasing)) {
        return false
      }
      let text = JSON.stringify({ ...document, ...canvas })
      if (text === lastCanvas.current) {
        return true
      }
      if (releasing) {
        const newer = useAppStore.getState().editorDrafts[current.id]
        if (newer !== undefined && newer !== buffer.current) {
          const merged = mergeDrawnix(buffer.current, text, newer)
          if (merged === null) {
            toast.error(
              translate(
                'stair.mindmap.conflict',
                'The mind map changed on disk. Your edits are still open.'
              )
            )
            return false
          }
          text = merged
        }
      }
      if (new TextEncoder().encode(text).length > DRAWNIX_MAX_BYTES) {
        onDirty(true)
        toast.error(translate('stair.mindmap.tooLarge', 'The mind map exceeds the 8 MiB limit.'), {
          id: current.id
        })
        return false
      }
      lastCanvas.current = text
      buffer.current = text
      onChange(text)
      return true
    }
    const flush = async (releasing = false): Promise<boolean> => {
      const instance = editor.current
      if (!instance || latest.current.file.readOnly) {
        return true
      }
      const status = await instance.waitForPendingCardImages()
      if (editor.current !== instance || (!mounted.current && !releasing)) {
        return false
      }
      if (status !== 'idle') {
        toast.warning(
          latest.current.t('stair.mindmap.processing', 'Card images are still processing.')
        )
        latest.current.onDirty(true)
        return false
      }
      const { elements, viewport, theme } = parseDrawnixDocument(instance.serialize())
      return stage({ elements, viewport, theme }, releasing)
    }
    return {
      replace,
      stage,
      flush,
      async mergeOutsideChange(disk: string, ancestor: string): Promise<string | null> {
        if (!(await flush())) {
          return null
        }
        const merged = mergeDrawnix(ancestor, buffer.current, disk)
        if (merged !== null) {
          replace(merged)
          latest.current.onChange(merged)
        }
        return merged
      }
    }
  }, [])
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (content === buffer.current) {
      return
    }
    let cancelled = false
    const previous = buffer.current
    void session.flush().then((ready) => {
      if (cancelled || !ready) {
        return
      }
      const merged =
        buffer.current === previous ? content : mergeDrawnix(previous, buffer.current, content)
      if (merged === null) {
        toast.error(
          t('stair.mindmap.conflict', 'The mind map changed on disk. Your edits are still open.')
        )
        return
      }
      session.replace(merged)
      if (merged !== content) {
        latest.current.onChange(merged)
      }
    })
    return () => {
      cancelled = true
    }
  }, [content, session, t])
  useLayoutEffect(() => {
    if (file.readOnly) {
      return
    }
    const release = registerEditorFrameFlush(file.id, session.flush)
    countCustomEditorMergingView(file.id, 1)
    return () => {
      release()
      countCustomEditorMergingView(file.id, -1)
      if (!editor.current) {
        return
      }
      const pending = session.flush(true).catch(() => false)
      releasingViews.set(file.id, pending)
      const unregister = registerEditorFrameFlush(file.id, () => pending)
      void pending.finally(() => {
        unregister()
        if (releasingViews.get(file.id) === pending) {
          releasingViews.delete(file.id)
        }
      })
    }
  }, [file.id, file.readOnly, session])
  useCustomEditorOutsideMerge(file.readOnly ? undefined : file.id, session, content)
  if (!board) {
    return (
      <div role="alert" className="m-auto p-4 text-sm text-muted-foreground">
        {!content && !file.readOnly ? (
          <Button
            onClick={() => {
              session.replace(EMPTY_DRAWNIX)
              props.onChange(EMPTY_DRAWNIX)
              void props.onSave(EMPTY_DRAWNIX)
            }}
          >
            {t('stair.mindmap.create', 'Create mind map')}
          </Button>
        ) : (
          t('stair.mindmap.invalid', 'This file is not a valid Drawnix board.')
        )}
      </div>
    )
  }
  // Explorer previews can be replaced before decoding raises the first document change.
  const keepImageDestination = (files: FileList | null): void => {
    if (
      file.isPreview &&
      !file.readOnly &&
      files &&
      Array.from(files).some((item) => item.type.startsWith('image/'))
    ) {
      useAppStore.getState().makePreviewFilePermanent(file.id)
    }
  }
  return (
    <div
      onPasteCapture={(event) => keepImageDestination(event.clipboardData.files)}
      onDropCapture={(event) => keepImageDestination(event.dataTransfer.files)}
      onChangeCapture={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.type === 'file') {
          keepImageDestination(event.target.files)
        }
      }}
      className="relative flex h-full min-h-0 flex-col overflow-hidden"
      onKeyDownCapture={(event) => {
        if (file.readOnly || !editorShortcutMatches('editor.save', event.nativeEvent)) {
          return
        }
        event.preventDefault()
        event.stopPropagation()
        void props.onSave(buffer.current)
      }}
    >
      <div className="flex justify-end border-b px-2 py-1">
        <Button size="sm" variant="ghost" onClick={() => void copyMindmapLink(file)}>
          {t('stair.mindmap.copyLink', 'Copy mind map link')}
        </Button>
      </div>
      <div className="relative min-h-0 flex-1">
        <Drawnix
          key={generation}
          value={board.elements}
          viewport={board.viewport}
          theme={board.theme}
          afterInit={(instance) => {
            instance.options.readonly = file.readOnly === true
          }}
          onEditorReady={(instance) => {
            editor.current = instance
            const { elements, viewport, theme } = parseDrawnixDocument(instance.serialize())
            lastCanvas.current = JSON.stringify({ ...board, elements, viewport, theme })
          }}
          onChange={(change) => {
            if (editor.current && 'operations' in change && !file.readOnly) {
              session.stage({
                elements: change.children,
                viewport: change.viewport,
                theme: change.theme
              })
            }
          }}
        />
      </div>
    </div>
  )
}
