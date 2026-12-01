import { lazy, Suspense } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { ImageViewer, MediaViewer } from '../editor-lazy-views'
import type { FileContent, ReloadContentOptions } from '../loading/editor-panel-content-types'
import { ExternalFileChangeBanner } from '../external-changes/ExternalFileChangeBanner'
import { isEditorWritableView } from '../save/queue/editor-save-writer-view'
import { BinaryFileDefaultAppButton } from '../document-media/BinaryFileDefaultAppButton'
import { PluginEditorSourceFallbackNotice } from '../plugin-editors/PluginEditorNeedsDesktopNotice'
import { PluginFileTypeSuggestion } from '../plugin-editors/PluginFileTypeSuggestion'

const EpubViewer = lazy(() => import('../epub/EpubViewer'))

export function EditorBinaryFileSurface({
  activeFile,
  fileContent,
  pdfViewStateKey,
  pdfPreferenceKey,
  viewStateScopeId,
  reloadContent
}: {
  activeFile: OpenFile
  fileContent: FileContent
  pdfViewStateKey: string
  pdfPreferenceKey: string
  viewStateScopeId: string
  reloadContent: (file: OpenFile, options?: ReloadContentOptions) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (activeFile.filePath.toLowerCase().endsWith('.epub')) {
    return (
      <Suspense fallback={null}>
        <EpubViewer
          key={activeFile.id}
          fileContent={fileContent}
          relativePath={activeFile.relativePath}
          filePath={activeFile.filePath}
          worktreeId={activeFile.worktreeId}
          preferenceKey={pdfPreferenceKey}
        />
      </Suspense>
    )
  }
  if (fileContent.mediaUrl && !fileContent.isImage) {
    return (
      <MediaViewer
        key={fileContent.mediaUrl}
        src={fileContent.mediaUrl}
        mimeType={fileContent.mimeType ?? 'video/mp4'}
        filePath={activeFile.filePath}
        playbackCacheKey={pdfViewStateKey}
        source={fileContent.byteSource}
      />
    )
  }
  if (fileContent.isImage) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {activeFile.externalMutation === 'changed' ? (
          <ExternalFileChangeBanner
            file={activeFile}
            currentContent=""
            reloadContent={reloadContent}
            binary
          />
        ) : null}
        <div className="min-h-0 flex-1">
          <ImageViewer
            content={fileContent.content}
            src={fileContent.mediaUrl}
            byteSize={fileContent.size}
            filePath={activeFile.filePath}
            mimeType={fileContent.mimeType}
            preferenceKey={pdfPreferenceKey}
            scrollCacheKey={pdfViewStateKey}
            focusPane={{ file: activeFile, viewStateId: viewStateScopeId }}
            editFileId={isEditorWritableView(activeFile) ? activeFile.id : null}
          />
        </div>
      </div>
    )
  }
  return (
    <div className="flex h-full flex-col">
      <PluginEditorSourceFallbackNotice fileId={activeFile.id} filePath={activeFile.filePath} />
      <PluginFileTypeSuggestion filePath={activeFile.filePath} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        {t('auto.components.editor.EditorContent.b9de81ba52', 'Binary file — cannot display')}
        {fileContent.byteSource && (
          <BinaryFileDefaultAppButton key={activeFile.id} source={fileContent.byteSource} />
        )}
      </div>
    </div>
  )
}
