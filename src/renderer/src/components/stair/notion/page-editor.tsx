import { useTranslate } from '@/i18n/use-translate'
import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { SettingsGroup } from '@/components/settings/section-layout/SettingsGroup'
import { getRepoMainWorktreeId } from '../../../../../shared/worktree/id'
import { buildStairFileLink } from '../../../../../shared/stair/stair-file-link'
import { relativePathInsideRoot } from '../../../../../shared/file-access/cross-platform-path'
import type { NotionNoteTarget, NotionPageContent } from '../../../../../shared/stair/notion'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import { joinPath } from '@/lib/path'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { openStairFileLink } from '../open-stair-file-link'
import { openLegacyMindmapLink } from '../drawnix/open-mindmap-link'
import { notionCall, notionError, readPage } from './notion-client'
import { refreshNotionDraft, type NotionPageDraft } from './page-draft'

type NotionPageEditorProps = {
  repo: Repo
  projectId: string
  current: NotionNoteTarget | undefined
  target: RuntimeClientTarget
  pending: boolean
  revision: number
  run: (operation: () => Promise<void>) => Promise<void>
  onError: (message: string) => void
  onSaved: () => void
}

export function NotionPageEditor({
  repo,
  projectId,
  current,
  target,
  pending,
  revision,
  run,
  onError,
  onSaved
}: NotionPageEditorProps) {
  const t = useTranslate()
  const [loadedPage, setLoaded] = useState<NotionPageContent | null>(null)
  const [drafts, setDrafts] = useState<Record<string, NotionPageDraft>>({})
  const [mindmap, setMindmap] = useState('')
  const [preview, setPreview] = useState(true)
  const worktreeId = getRepoMainWorktreeId(repo)
  const scope = { projectId, worktreeId }
  const loaded = loadedPage?.pageId === current?.pageId ? loadedPage : null
  const draft = current ? drafts[current.pageId] : undefined
  const markdown = draft?.markdown ?? loaded?.markdown ?? ''
  const addition = draft?.addition ?? ''
  const changedRemotely = Boolean(
    draft && loaded && draft.baseline !== loaded.markdown && draft.markdown !== draft.baseline
  )
  const editDraft = (patch: Partial<NotionPageDraft>) => {
    if (!current || !loaded) {
      return
    }
    setDrafts((previous) => ({
      ...previous,
      [current.pageId]: {
        ...refreshNotionDraft(previous[current.pageId], loaded.markdown),
        ...patch
      }
    }))
  }
  const path = current?.path.join('/')
  const endpoint = target.kind === 'environment' ? target.environmentId : ''
  useEffect(() => {
    if (!projectId || path === undefined) {
      setLoaded(null)
      return
    }
    let active = true
    setLoaded(null)
    onError('')
    void readPage(
      endpoint ? { kind: 'environment', environmentId: endpoint } : { kind: 'local' },
      { projectId, worktreeId },
      path ? path.split('/') : []
    )
      .then((page) => {
        if (active) {
          setLoaded(page)
          setDrafts((previous) => ({
            ...previous,
            [page.pageId]: refreshNotionDraft(previous[page.pageId], page.markdown)
          }))
        }
      })
      .catch((caught) => {
        if (active) {
          onError(notionError(caught))
        }
      })
    return () => {
      active = false
    }
  }, [
    projectId,
    current?.serverId,
    current?.rootPageId,
    path,
    endpoint,
    revision,
    worktreeId,
    onError
  ])
  const write = (mode: 'append' | 'replace') =>
    run(async () => {
      if (!current || !loaded) {
        return
      }
      await notionCall(target, 'writePage', {
        ...scope,
        target: current,
        mode,
        markdown: mode === 'append' ? addition : markdown,
        ...(mode === 'replace' ? { expectedMarkdown: draft?.baseline ?? loaded.markdown } : {})
      })
      setDrafts((previous) => {
        const saved = previous[current.pageId] ?? refreshNotionDraft(undefined, loaded.markdown)
        return {
          ...previous,
          [current.pageId]: {
            ...saved,
            ...(mode === 'replace' ? { baseline: markdown } : { addition: '' })
          }
        }
      })
      onSaved()
      toast.success(t('stair.notion.pageSaved', 'Notion page saved'))
    })
  if (!current) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('stair.notion.selectPageToEdit', 'Select a page to read or write it.')}
      </p>
    )
  }
  return (
    <SettingsGroup
      title={current.title}
      action={
        <Button
          variant="ghost"
          size="sm"
          onClick={(event) => openAppHttpLink(current.url, { worktreeId, event })}
        >
          <ExternalLink />
          {t('stair.notion.openInNotion', 'Open in Notion')}
        </Button>
      }
    >
      <div data-settings-row="" className="space-y-3 py-3">
        {!loaded ? (
          <p className="text-sm text-muted-foreground">
            {t('stair.notion.readingPage', 'Reading page…')}
          </p>
        ) : (
          <>
            {changedRemotely ? (
              <div className="space-y-2">
                <p role="status" className="text-sm text-muted-foreground">
                  {t(
                    'stair.notion.draftRetained',
                    'The saved page changed. Your draft is retained; review the saved content before replacing it.'
                  )}
                </p>
                <details>
                  <summary className="cursor-pointer text-sm">
                    {t('stair.notion.latestSavedContent', 'Latest saved content')}
                  </summary>
                  <pre className="scrollbar-sleek max-h-48 overflow-auto whitespace-pre-wrap text-xs">
                    {loaded.markdown}
                  </pre>
                </details>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => editDraft({ baseline: loaded.markdown })}
                >
                  {t('stair.notion.confirmMergedChanges', 'I have merged the saved changes')}
                </Button>
              </div>
            ) : null}
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setPreview((value) => !value)}>
                {preview
                  ? t('stair.notion.editMarkdown', 'Edit Markdown')
                  : t('stair.notion.preview', 'Preview')}
              </Button>
            </div>
            {preview ? (
              <div className="scrollbar-sleek max-h-96 overflow-y-auto rounded-md border p-3">
                <CommentMarkdown
                  content={markdown}
                  variant="document"
                  unknownHtmlAsText
                  onLinkClick={(event, href) => {
                    event.preventDefault()
                    if (!href) {
                      return
                    }
                    void (async () => {
                      if (
                        (await openStairFileLink(href)) ||
                        (await openLegacyMindmapLink(href, worktreeId))
                      ) {
                        return
                      }
                      if (/^https?:\/\//i.test(href)) {
                        openAppHttpLink(href, { worktreeId, event })
                      }
                    })().catch((caught) => onError(notionError(caught)))
                  }}
                />
              </div>
            ) : (
              <Textarea
                variant="code"
                className="min-h-64"
                aria-label={t('stair.notion.pageMarkdownLabel', 'Notion page Markdown')}
                value={markdown}
                disabled={pending}
                onChange={(event) => editDraft({ markdown: event.target.value })}
              />
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={
                pending || changedRemotely || markdown === loaded.markdown || !markdown.trim()
              }
              onClick={() => void write('replace')}
            >
              {t('stair.notion.replacePageContent', 'Replace page content')}
            </Button>
            <div className="space-y-2">
              <Label htmlFor={`notion-append-${projectId}`}>
                {t('stair.notion.appendContent', 'Append content')}
              </Label>
              <Textarea
                id={`notion-append-${projectId}`}
                value={addition}
                disabled={pending}
                onChange={(event) => editDraft({ addition: event.target.value })}
              />
              <Button
                size="sm"
                disabled={pending || !addition.trim()}
                onClick={() => void write('append')}
              >
                {pending
                  ? t('stair.notion.saving', 'Saving…')
                  : t('stair.notion.appendToPage', 'Append to page')}
              </Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`notion-mindmap-${projectId}`}>
                {t('stair.notion.mindmapPath', 'Mind map path in this project')}
              </Label>
              <Input
                id={`notion-mindmap-${projectId}`}
                value={mindmap}
                placeholder={t('stair.notion.mindmapPlaceholder', 'notes/map.drawnix')}
                disabled={pending}
                onChange={(event) => setMindmap(event.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() =>
                  void run(async () => {
                    if (!/\.drawnix$/i.test(mindmap.trim())) {
                      throw new Error(
                        t(
                          'stair.notion.mindmapPathRequired',
                          'Enter a .drawnix file path in this project.'
                        )
                      )
                    }
                    const filePath = joinPath(repo.path, mindmap.trim())
                    const relativePath = relativePathInsideRoot(repo.path, filePath)
                    if (!relativePath) {
                      throw new Error(
                        t(
                          'stair.notion.mindmapOutsideProject',
                          'Choose a mind map inside this project.'
                        )
                      )
                    }
                    const stat = await callRuntimeRpc<{ isDirectory: boolean }>(
                      target,
                      'files.stat',
                      {
                        worktree: `id:${worktreeId}`,
                        relativePath
                      }
                    )
                    if (stat.isDirectory) {
                      throw new Error(
                        t(
                          'stair.notion.mindmapFileRequired',
                          'Choose a Drawnix file, not a folder.'
                        )
                      )
                    }
                    const link = buildStairFileLink({
                      worktreeId,
                      filePath,
                      relativePath,
                      runtimeEnvironmentId: runtimeTargetEnvironmentId(target)
                    })
                    await notionCall(target, 'writePage', {
                      ...scope,
                      target: current,
                      mode: 'append',
                      markdown: `\n\n[${relativePath.replaceAll('[', '').replaceAll(']', '')}](${link})\n`
                    })
                    setMindmap('')
                    onSaved()
                    toast.success(t('stair.notion.mindmapInserted', 'Mind map link inserted'))
                  })
                }
              >
                {t('stair.notion.insertMindmapLink', 'Insert mind map link')}
              </Button>
            </div>
          </>
        )}
      </div>
    </SettingsGroup>
  )
}
