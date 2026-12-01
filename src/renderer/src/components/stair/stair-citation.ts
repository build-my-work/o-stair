import { toast } from 'sonner'
import { scheduleEditorLineReveal } from '@/store/slices/editor/focus/editor-focus-reveal'
import { parseStairSourceId, stairSourceUrl } from '../../../../shared/stair/stair-source-link'
import { readWebSelectionAnchor } from '../../../../shared/stair/web-selection-anchor'
import { resolveFileQuoteLocation } from '../../../../shared/stair/file-quotation'
import { webQuotationUrl } from '../../../../shared/stair/web-quotation-url'
import { z } from 'zod'
import { translate } from '@/i18n/i18n'
import { basename, getRelativePathInsideRoot } from '@/lib/path'
import { useAppStore } from '@/store/index'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import { targetBotLinkItem } from '@/lib/agent-session/open/bot-link-item-target'
import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  getFileExplorerOperationOwner,
  getFileExplorerOperationRoute
} from '@/components/right-sidebar/file-explorer/navigation/file-explorer-operation-owner'
import {
  consumeStairReaderReveal,
  revealStairReaderSelection,
  stairReaderLocatorSchema
} from './reader-location'

const sourceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('file'),
    filePath: z.string(),
    line: z.number().int().positive().optional(),
    column: z.number().int().positive().optional(),
    revision: z.string().optional(),
    start: z.number().int().nonnegative().optional()
  }),
  z.object({ kind: z.literal('book'), filePath: z.string(), locator: stairReaderLocatorSchema }),
  z.object({
    kind: z.literal('chat'),
    tabId: z.string(),
    sessionId: z.string(),
    itemId: z.string()
  }),
  z.object({
    kind: z.literal('web'),
    url: z.url({ protocol: /^https?$/ }),
    title: z.string(),
    anchor: z.unknown().transform(readWebSelectionAnchor).optional()
  })
])
export type StairExcerpt = {
  worktreeId: string
  text: string
  source: z.infer<typeof sourceSchema>
}
const record = z.object({
  worktreeId: z.string(),
  text: z.string().min(1).max(8000),
  owner: z.string(),
  source: sourceSchema
})

function markdownText(text: string): string {
  return text.replace(/([\\`*_[\]<>#!|~])/g, '\\$1')
}

export function stairQuoteMarkdown(quote: StairExcerpt): string {
  if (!quote.text.trim() || quote.text.length > 8000) {
    throw new Error('Select up to 8,000 characters.')
  }
  const { source } = quote
  let label: string
  let link: string
  if (source.kind === 'web') {
    const page = new URL(source.url)
    if (!['https:', 'http:'].includes(page.protocol) || page.username || page.password) {
      throw new Error('The page cannot be linked.')
    }
    link = webQuotationUrl(source, quote.text)
    label = source.title || page.hostname
  } else {
    const owner = getFileExplorerOperationOwner(quote.worktreeId)
    if (owner.kind === 'unresolved') {
      throw new Error('The source workspace is unavailable.')
    }
    if (source.kind === 'chat') {
      label = translate('stair.source.chat', 'Chat message')
    } else {
      const workspace = selectKnownWorktreeById(useAppStore.getState(), quote.worktreeId)
      const path =
        (workspace && getRelativePathInsideRoot(source.filePath, workspace.path)) ??
        basename(source.filePath)
      if (source.kind === 'file') {
        label = source.line ? `${path}:${source.line}` : path
      } else {
        const location =
          source.locator.kind === 'pdf' ? source.locator.page : source.locator.chapter
        label = `${path} · ${location}`
      }
    }
    const id = createNonSecureContextUuid()
    localStorage.setItem(
      `stair.citation:${id}`,
      JSON.stringify({ ...quote, owner: JSON.stringify(owner) })
    )
    link = stairSourceUrl(id)
  }
  return `${quote.text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => `> ${markdownText(line)}`)
    .join('\n')}\n>\n> [${markdownText(label.replace(/\s+/g, ' '))}](<${link.replace(
    /[<>]/g,
    encodeURIComponent
  )}>)`
}

export function tryOpenStairCitation(url: string, _worktreeId?: string | null): boolean {
  const id = parseStairSourceId(url)
  if (!id) {
    return false
  }
  try {
    const stored = record.parse(JSON.parse(localStorage.getItem(`stair.citation:${id}`) ?? 'null'))
    const { worktreeId, source } = stored
    const state = useAppStore.getState()
    const owner = getFileExplorerOperationOwner(worktreeId)
    const route = getFileExplorerOperationRoute(owner)
    if (!route || stored.owner !== JSON.stringify(owner)) {
      throw new Error('The source workspace is unavailable.')
    }
    const workspace = selectKnownWorktreeById(state, worktreeId)
    if (!workspace) {
      throw new Error('The source workspace is unavailable.')
    }
    if (source.kind === 'book' || source.kind === 'file') {
      const relativePath = getRelativePathInsideRoot(source.filePath, workspace.path)
      if (!relativePath) {
        throw new Error('The source file is outside the workspace.')
      }
      state.setActiveWorktree(worktreeId, workspace.hostId)
      const quote =
        source.kind === 'book'
          ? { worktreeId, filePath: source.filePath, locator: source.locator, text: stored.text }
          : null
      if (quote) {
        revealStairReaderSelection(quote)
      }
      try {
        const fileId = state.openFile(
          {
            filePath: source.filePath,
            relativePath,
            worktreeId,
            mode: 'edit',
            language: detectLanguage(source.filePath),
            runtimeEnvironmentId:
              route.target.kind === 'environment' ? route.target.environmentId : undefined
          },
          {
            focusEditor: true,
            preview: false,
            suppressActiveRuntimeFallback: route.target.kind === 'local'
          }
        )
        if (source.kind === 'file') {
          if (detectLanguage(source.filePath) === 'markdown') {
            state.setMarkdownViewMode(fileId, 'source')
          }
          scheduleEditorLineReveal(
            useAppStore.getState,
            source.filePath,
            source.line ?? 1,
            source.column,
            fileId,
            { locateInContent: (content) => resolveFileQuoteLocation(content, stored.text, source) }
          )
        }
      } catch (error) {
        if (quote) {
          consumeStairReaderReveal(quote)
        }
        throw error
      }
    } else if (source.kind === 'chat') {
      const tab = state.unifiedTabsByWorktree[worktreeId]?.find(
        (t) => t.id === source.tabId || t.entityId === source.sessionId
      )
      if (!tab) {
        void import('@/lib/agent-session/open/activate-ai-vault-structured-session')
          .then(async ({ openDesktopStructuredSession }) => {
            const result = await openDesktopStructuredSession(
              { kind: 'notification', sessionId: source.sessionId, worktreeId },
              { target: route.target }
            )
            if (result.kind === 'opened') {
              targetBotLinkItem(source.sessionId, source.itemId, {
                text: stored.text,
                tabId: result.tab.id
              })
            }
          })
          .catch(() =>
            toast.error(
              translate('stair.source.unavailable', 'Could not open the original selection.')
            )
          )
        return true
      }
      state.setActiveWorktree(worktreeId, workspace.hostId)
      state.focusGroup(worktreeId, tab.groupId)
      state.activateTab(tab.id, { worktreeId })
      targetBotLinkItem(source.sessionId, source.itemId, { text: stored.text, tabId: tab.id })
    }
  } catch (error) {
    toast.error(translate('stair.source.unavailable', 'Could not open the original selection.'), {
      description:
        error instanceof Error && !(error instanceof z.ZodError) ? error.message : undefined
    })
  }
  return true
}
