import type { MarkdownViewMode, OpenFile } from '@/store/slices/editor/types/open-file'
import type { PendingEditorReveal } from '@/store/slices/editor/types/pending-editor-reveal'
import type { ActivePluginCustomEditor } from '@/store/plugins/file-editors/plugin-custom-editors'
import type { GitDiffResult } from '../../../../../shared/git/diff/git-diff-compare-types'
import type { GitStatusEntry } from '../../../../../shared/git/status/git-status-types'
import type { FileContent, ReloadContentOptions } from '../loading/editor-panel-content-types'
import type { MarkdownRenderState } from '../markdown/render-mode/markdown-render-mode'

export type EditorEditFileSurfaceBaseProps = {
  activeFile: OpenFile
  viewStateScopeId: string
  editorViewStateKey: string
  diffViewStateKey: string
  pdfViewStateKey: string
  pdfPreferenceKey: string
  fileContent: FileContent | undefined
  diffContent: GitDiffResult | undefined
  editBuffer: string | undefined
  activeConflictEntry: GitStatusEntry | null
  monacoLanguage: string
  isMarkdown: boolean
  isMermaid: boolean
  isSvg?: boolean
  isCsv: boolean
  isNotebook: boolean
  customEditor?: ActivePluginCustomEditor | null
  mdViewMode: MarkdownViewMode
  inlineMarkdownRenderState: MarkdownRenderState | null
  isChangesMode: boolean
  sideBySide: boolean
  showMarkdownTableOfContents: boolean
  showMarkdownFrontmatter: boolean
  onCloseMarkdownTableOfContents: () => void
  markdownAnnotationsEnabled: boolean
  pendingEditorReveal: PendingEditorReveal | null
  getMarkdownSourceLineOffset: (frontMatterRaw: string) => number
  handleContentChange: (content: string) => void
  handleDirtyStateHint: (dirty: boolean) => void
  handleSave: (content: string) => Promise<boolean>
  reloadContent: (file: OpenFile, options?: ReloadContentOptions) => void
}
