import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SettingsGroup } from '@/components/settings/section-layout/SettingsGroup'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { getRepoMainWorktreeId } from '../../../../../shared/worktree/id'
import type { NotionNoteTarget } from '../../../../../shared/stair/notion'
import type { Project } from '../../../../../shared/project/project-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { ipcOrRuntimeTargetForHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { NotionBindingForm } from './binding-form'
import { NotionPageTree } from './page-tree'
import { NotionPageEditor } from './page-editor'
import { createChild, notionError, saveNotionBinding, setDefaultNotionNote } from './notion-client'
import { clearRememberedNoteForProject } from '../notes/targets'

export function ProjectNotionSettings({ project, repo }: { project: Project | null; repo: Repo }) {
  const t = useTranslate()
  const [selected, setSelected] = useState<NotionNoteTarget>()
  const [newTitle, setNewTitle] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const hostId = getRepoExecutionHostId(repo)
  const target = ipcOrRuntimeTargetForHostId(hostId)
  const binding = project?.config?.notion
  const worktreeId = getRepoMainWorktreeId(repo)
  const scope = { projectId: project?.id, worktreeId }
  const current =
    selected &&
    selected.rootPageId === binding?.rootPageId &&
    selected.serverId === binding.serverId
      ? selected
      : undefined

  if (!project) {
    return (
      <p className="text-sm text-muted-foreground">
        {t(
          'stair.notion.bindProjectRequired',
          'Add this folder to a project to bind a Notion page.'
        )}
      </p>
    )
  }
  if (!target) {
    return (
      <p className="text-sm text-muted-foreground">
        {t(
          'stair.notion.projectHostRequired',
          'Connect this project to its Orca host to use Notion.'
        )}
      </p>
    )
  }
  const run = (operation: () => Promise<void>) => {
    setPending(true)
    setError('')
    return Promise.resolve()
      .then(operation)
      .catch((caught) => setError(notionError(caught)))
      .finally(() => setPending(false))
  }

  return (
    <div className="space-y-7">
      <SettingsGroup title={t('stair.notion.projectPage', 'Notion project page')}>
        <div data-settings-row="" className="py-3">
          <NotionBindingForm
            key={`${project.id}:${binding?.serverId ?? ''}:${binding?.rootPageId ?? ''}`}
            project={project}
            target={target}
            scope={scope}
            hostId={hostId}
            onBound={() => {
              setSelected(undefined)
            }}
          />
          {binding ? (
            <Button
              variant="ghost"
              size="sm"
              className="mt-3"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  await saveNotionBinding(project, undefined, hostId)
                  setSelected(undefined)
                })
              }
            >
              {t('stair.notion.unbindPage', 'Unbind page')}
            </Button>
          ) : null}
        </div>
      </SettingsGroup>
      {binding ? (
        <>
          <SettingsGroup
            title={t('stair.notion.pages', 'Pages')}
            description={
              binding.defaultNote
                ? t('stair.notion.defaultNote', 'Default note: {{title}}', {
                    title: binding.defaultNote.title
                  })
                : t('stair.notion.noDefaultNote', 'No default note selected.')
            }
          >
            <div data-settings-row="" className="space-y-3 py-3">
              <NotionPageTree
                target={target}
                scope={scope}
                binding={binding}
                selected={current?.pageId}
                disabled={pending}
                revision={revision}
                onSelect={setSelected}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending || !current}
                  onClick={() =>
                    void run(async () => {
                      if (!current) {
                        return
                      }
                      await setDefaultNotionNote(worktreeId, current)
                      clearRememberedNoteForProject(project.id, hostId)
                      toast.success(t('stair.notion.defaultSaved', 'Default Notion note saved'))
                    })
                  }
                >
                  {t('stair.notion.setDefaultNote', 'Set selected page as default note')}
                </Button>
                {binding.defaultNote ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      void run(async () => {
                        await setDefaultNotionNote(worktreeId, undefined)
                      })
                    }
                  >
                    {t('stair.notion.clearDefault', 'Clear default')}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() => setRevision((value) => value + 1)}
                >
                  <RefreshCw />
                  {t('stair.notion.refreshPages', 'Refresh pages')}
                </Button>
              </div>
              <div className="space-y-2">
                <Label htmlFor={`notion-child-${project.id}`}>
                  {t('stair.notion.newChildUnder', 'New child page under {{title}}', {
                    title: current?.title ?? binding.title
                  })}
                </Label>
                <Input
                  id={`notion-child-${project.id}`}
                  value={newTitle}
                  maxLength={200}
                  disabled={pending}
                  onChange={(event) => setNewTitle(event.target.value)}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    void run(async () => {
                      if (!newTitle.trim()) {
                        throw new Error(
                          t('stair.notion.pageTitleRequired', 'Enter a title for the new page.')
                        )
                      }
                      const created = await createChild(
                        target,
                        scope,
                        current?.path ?? [],
                        newTitle.trim()
                      )
                      setSelected(created)
                      setNewTitle('')
                      setRevision((value) => value + 1)
                    })
                  }
                >
                  {t('stair.notion.createChildPage', 'Create child page')}
                </Button>
              </div>
            </div>
          </SettingsGroup>
          <NotionPageEditor
            repo={repo}
            projectId={project.id}
            current={current}
            target={target}
            pending={pending}
            revision={revision}
            run={run}
            onError={setError}
            onSaved={() => setRevision((value) => value + 1)}
          />
        </>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
