import { useTranslate } from '@/i18n/use-translate'
import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  NotionNoteTarget,
  NotionPage,
  NotionPageContent,
  ProjectNotionBinding
} from '../../../../../shared/stair/notion'
import { notionError, readPage, type NotionScope } from './notion-client'

type TreeProps = {
  target: RuntimeClientTarget
  scope: NotionScope
  binding: ProjectNotionBinding
  selected?: string
  disabled?: boolean
  onSelect: (target: NotionNoteTarget) => void
}
function NotionBranch(props: TreeProps & { page: NotionPage; path: string[]; root?: boolean }) {
  const t = useTranslate()
  const [open, setOpen] = useState(props.root ?? false)
  const [loaded, setLoaded] = useState<NotionPageContent | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const pathKey = props.path.join('/')
  const { projectId, worktreeId } = props.scope
  const endpoint = props.target.kind === 'environment' ? props.target.environmentId : ''
  useEffect(() => {
    if (!open) {
      return
    }
    let active = true
    setLoaded(null)
    void readPage(
      endpoint ? { kind: 'environment', environmentId: endpoint } : { kind: 'local' },
      { projectId, worktreeId },
      pathKey ? pathKey.split('/') : []
    )
      .then((page) => {
        if (active) {
          setLoaded(page)
          setError('')
        }
      })
      .catch((caught) => {
        if (active) {
          setError(notionError(caught))
        }
      })
    return () => {
      active = false
    }
  }, [
    open,
    pathKey,
    projectId,
    worktreeId,
    endpoint,
    props.binding.serverId,
    props.binding.rootPageId,
    revision
  ])
  return (
    <li>
      <div
        className={cn(
          'flex items-center rounded-md',
          props.selected === props.page.pageId && 'bg-accent'
        )}
        data-current={props.selected === props.page.pageId || undefined}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-expanded={open}
          aria-label={
            open
              ? t('stair.notion.collapsePage', 'Collapse {{title}}', { title: props.page.title })
              : t('stair.notion.expandPage', 'Expand {{title}}', { title: props.page.title })
          }
          disabled={props.disabled}
          onClick={() => setOpen((current) => !current)}
        >
          {open ? <ChevronDown /> : <ChevronRight />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-w-0 flex-1 justify-start"
          aria-pressed={props.selected === props.page.pageId}
          disabled={props.disabled}
          onClick={() =>
            props.onSelect({
              ...props.page,
              rootPageId: props.binding.rootPageId,
              serverId: props.binding.serverId,
              path: props.path
            })
          }
        >
          <span className="truncate">{props.page.title}</span>
        </Button>
      </div>
      {open ? (
        <div className="ml-4 border-l pl-2">
          {error ? (
            <div className="space-y-1">
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
              <Button
                size="xs"
                variant="outline"
                onClick={() => setRevision((current) => current + 1)}
              >
                {t('stair.notion.retry', 'Retry')}
              </Button>
            </div>
          ) : !loaded ? (
            <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              {t('stair.notion.readingPages', 'Reading pages…')}
            </p>
          ) : loaded.children.length ? (
            <ul>
              {loaded.children.map((child) => (
                <NotionBranch
                  key={child.pageId}
                  {...props}
                  page={child}
                  path={[...props.path, child.pageId]}
                  root={false}
                />
              ))}
            </ul>
          ) : (
            <p className="py-1 text-xs text-muted-foreground">
              {t('stair.notion.noChildPages', 'No child pages')}
            </p>
          )}
        </div>
      ) : null}
    </li>
  )
}
export function NotionPageTree(props: TreeProps & { revision?: number }) {
  const t = useTranslate()
  return (
    <ul
      className="scrollbar-sleek max-h-72 overflow-y-auto rounded-md border p-2"
      aria-label={t('stair.notion.pagesLabel', 'Notion pages')}
    >
      <NotionBranch
        key={`${props.binding.serverId}:${props.binding.rootPageId}:${props.revision ?? 0}`}
        {...props}
        root
        path={[]}
        page={{
          pageId: props.binding.rootPageId,
          title: props.binding.title,
          url: props.binding.url
        }}
      />
    </ul>
  )
}
