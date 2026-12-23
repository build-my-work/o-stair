import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useFileOwnerRuntimeTarget } from '@/runtime/rpc/targets/use-worktree-runtime-target'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import type { NotionNoteTarget } from '../../../../../shared/stair/notion'
import {
  createChild,
  getDefaultNotionNote,
  notionError,
  projectForNotionWorkspace
} from './notion-client'
import { NotionBindingForm } from './binding-form'
import { NotionPageTree } from './page-tree'

export type { NotionNoteTarget } from '../../../../../shared/stair/notion'
export { appendNotionNote, getDefaultNotionNote, setDefaultNotionNote } from './notion-client'

export function NotionNotePicker({
  worktreeId,
  bindingUrl,
  onSelect
}: {
  worktreeId: string
  bindingUrl: [string, (url: string) => void]
  onSelect: (target: NotionNoteTarget) => void
}) {
  const t = useTranslate()
  const project = useAppStoreFields(
    ['projects', 'projectHostSetups', 'folderWorkspaces'],
    (state) => projectForNotionWorkspace(state, worktreeId)
  )
  const target = useFileOwnerRuntimeTarget(worktreeId, undefined)
  const [selected, setSelected] = useState<NotionNoteTarget | undefined>(() =>
    getDefaultNotionNote(worktreeId)
  )
  const [title, setTitle] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  if (!project) {
    return (
      <p className="text-sm text-muted-foreground">
        {t(
          'stair.notion.noteProjectRequired',
          'Add this folder to a project, then bind a Notion project page in Project settings → Notion.'
        )}
      </p>
    )
  }
  if (!target) {
    return (
      <p className="text-sm text-muted-foreground">
        {t(
          'stair.notion.noteHostRequired',
          'Connect to this workspace’s Orca host to choose a Notion page.'
        )}
      </p>
    )
  }
  const scope = { projectId: project.id, worktreeId }
  const binding = project.config?.notion
  if (!binding) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {t(
            'stair.notion.bindToChooseNote',
            'Bind a Notion page to this project to browse and choose a note destination.'
          )}
        </p>
        <NotionBindingForm
          key={project.id}
          bindingUrl={bindingUrl}
          project={project}
          target={target}
          scope={scope}
          hostId={getRuntimeTargetHostId(target)}
        />
      </div>
    )
  }
  const current =
    selected?.rootPageId === binding.rootPageId && selected.serverId === binding.serverId
      ? selected
      : undefined
  const create = () => {
    setError('')
    if (!title.trim()) {
      setError(t('stair.notion.pageTitleRequired', 'Enter a title for the new page.'))
      return
    }
    setPending(true)
    return createChild(target, scope, current?.path ?? [], title.trim())
      .then(onSelect)
      .catch((caught) => setError(notionError(caught)))
      .finally(() => setPending(false))
  }

  return (
    <div className="space-y-3">
      <NotionPageTree
        target={target}
        scope={scope}
        binding={binding}
        selected={current?.pageId}
        disabled={pending}
        onSelect={setSelected}
      />
      <Button
        type="button"
        size="sm"
        disabled={!current || pending}
        onClick={() => {
          if (current) {
            onSelect(current)
          }
        }}
      >
        {t('stair.notion.useSelectedPage', 'Use selected page')}
      </Button>
      <div className="space-y-2">
        <Label htmlFor="new-notion-note-title">
          {t('stair.notion.newChildUnder', 'New child page under {{title}}', {
            title: current?.title ?? binding.title
          })}
        </Label>
        <Input
          id="new-notion-note-title"
          value={title}
          maxLength={200}
          disabled={pending}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => void create()}
        >
          {pending
            ? t('stair.notion.creating', 'Creating…')
            : t('stair.notion.createAndUse', 'Create and use page')}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
