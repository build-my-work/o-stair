import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import {
  getRuntimeTargetHostId,
  runtimeTargetEnvironmentId
} from '@/runtime/rpc/targets/runtime-client-target'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { NotionConnectionPicker } from './connection-picker'
import { createOrBindNotionProject } from './project-from-page'
import { useTranslate } from '@/i18n/use-translate'
import { LOCAL_NOTION_TARGET, notionError, openNotionProjectSettings } from './notion-client'

export function NotionProjectDialog({
  open,
  onOpenChange,
  target = LOCAL_NOTION_TARGET
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  target?: RuntimeClientTarget
}) {
  const t = useTranslate()
  const projects = useAppStoreKey('projects')
  const setups = useAppStoreKey('projectHostSetups')
  const hostId = getRuntimeTargetHostId(target)
  const availableProjects = projects.filter((project) =>
    setups.some(
      (setup) =>
        setup.projectId === project.id &&
        (setup.runtimeOwnerEnvironmentId
          ? target.kind === 'environment' &&
            setup.runtimeOwnerEnvironmentId === target.environmentId
          : setup.hostId === hostId)
    )
  )
  const [projectId, setProjectId] = useState('new')
  const [serverId, setServerId] = useState('')
  const [serverName, setServerName] = useState('')
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [parent, setParent] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const endpoint = runtimeTargetEnvironmentId(target)
  useEffect(() => {
    if (!open) {
      return
    }
    let active = true
    void callRuntimeRpc<{ parentPath: string }>(
      endpoint ? { kind: 'environment', environmentId: endpoint } : { kind: 'local' },
      'repo.defaultCreateParent'
    )
      .then((result) => {
        if (active) {
          setParent((current) => current || result.parentPath)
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
  }, [open, endpoint])
  const save = () => {
    setPending(true)
    setError('')
    return createOrBindNotionProject({
      target,
      projectId,
      serverId,
      serverName,
      url,
      name,
      parent,
      availableProjects
    })
      .then((visibleRepo) => {
        onOpenChange(false)
        toast.success(
          projectId === 'new'
            ? t('stair.notion.projectCreated', 'Project created from Notion page')
            : t('stair.notion.projectBound', 'Notion page bound to project')
        )
        if (visibleRepo) {
          openNotionProjectSettings(visibleRepo)
        }
      })
      .catch((caught) => setError(notionError(caught)))
      .finally(() => setPending(false))
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) {
          onOpenChange(next)
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('stair.notion.projectFromNotion', 'Project from Notion')}</DialogTitle>
          <DialogDescription>
            {t(
              'stair.notion.projectFromNotionDescription',
              'Use a Notion page as a project’s browsing root.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>{t('stair.notion.project', 'Project')}</Label>
            <Select value={projectId} onValueChange={setProjectId} disabled={pending}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">
                  {t('stair.notion.newProject', 'Create a new project')}
                </SelectItem>
                {availableProjects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <NotionConnectionPicker
            target={target}
            scope={projectId === 'new' ? {} : { projectId }}
            value={serverId}
            onChange={(id, name) => {
              setServerId(id)
              setServerName(name)
            }}
            disabled={pending}
          />
          <div className="space-y-2">
            <Label htmlFor="notion-project-link">
              {t('stair.notion.pageLink', 'Notion page link')}
            </Label>
            <Input
              id="notion-project-link"
              value={url}
              disabled={pending}
              placeholder={t('stair.notion.pageLinkPlaceholder', 'https://www.notion.so/…')}
              aria-invalid={Boolean(error)}
              onChange={(event) => setUrl(event.target.value)}
            />
          </div>
          {projectId === 'new' ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="notion-project-name">
                  {t('stair.notion.projectName', 'Project name')}
                </Label>
                <Input
                  id="notion-project-name"
                  value={name}
                  disabled={pending}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="notion-project-parent">
                  {t('stair.notion.parentFolder', 'Parent folder')}
                </Label>
                <Input
                  id="notion-project-parent"
                  value={parent}
                  disabled={pending}
                  onChange={(event) => setParent(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {t(
                    'stair.notion.folderProjectDescription',
                    'Creates a folder project at this location.'
                  )}
                </p>
              </div>
            </>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
              {t('stair.notion.cancel', 'Cancel')}
            </Button>
            <Button onClick={() => void save()} disabled={pending}>
              {pending
                ? t('stair.notion.connecting', 'Connecting…')
                : projectId === 'new'
                  ? t('stair.notion.createProject', 'Create project')
                  : t('stair.notion.bindPage', 'Bind page')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
