import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NotionConnectionPicker } from './connection-picker'
import {
  bindingForPage,
  checkPage,
  notionError,
  saveNotionBinding,
  type NotionScope
} from './notion-client'
import type { Project } from '../../../../../shared/project/project-types'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { NotionPageContent, ProjectNotionBinding } from '../../../../../shared/stair/notion'

export function NotionBindingForm({
  project,
  target,
  scope,
  hostId,
  bindingUrl,
  onBound
}: {
  project: Project
  target: RuntimeClientTarget
  scope: NotionScope
  hostId: ExecutionHostId
  bindingUrl?: [string, (url: string) => void]
  onBound?: (binding: ProjectNotionBinding) => void
}) {
  const t = useTranslate()
  const [serverId, setServerId] = useState(project.config?.notion?.serverId ?? '')
  const [serverName, setServerName] = useState(project.config?.notion?.serverName ?? '')
  const localUrl = useState(project.config?.notion?.url ?? '')
  const [url, setUrl] = bindingUrl ?? localUrl
  const [checked, setChecked] = useState<NotionPageContent | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [bound, setBound] = useState(false)
  const check = (bind: boolean) => {
    setError('')
    setBound(false)
    if (!serverId) {
      setError(t('stair.notion.chooseConnection', 'Choose a Notion connection.'))
      return
    }
    setPending(true)
    return checkPage(target, scope, serverId, url)
      .then(async (page) => {
        setChecked(page)
        if (bind) {
          const next = bindingForPage(serverId, serverName, page, project.config?.notion)
          await saveNotionBinding(project, next, hostId)
          setBound(true)
          onBound?.(next)
        }
      })
      .catch((caught) => setError(notionError(caught)))
      .finally(() => setPending(false))
  }

  return (
    <div className="space-y-3">
      <NotionConnectionPicker
        target={target}
        scope={scope}
        value={serverId}
        expectedName={serverName}
        disabled={pending}
        onChange={(value, name) => {
          setServerId(value)
          setServerName(name)
          setChecked(null)
          setBound(false)
        }}
      />
      <div className="space-y-2">
        <Label htmlFor={`notion-page-${project.id}`}>
          {t('stair.notion.projectPageLink', 'Project page link')}
        </Label>
        <Input
          id={`notion-page-${project.id}`}
          value={url}
          placeholder={t('stair.notion.pageLinkPlaceholder', 'https://www.notion.so/…')}
          disabled={pending}
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            setUrl(event.target.value)
            setChecked(null)
            setBound(false)
          }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          'stair.notion.rootDescription',
          'The project page is the browsing root. Choose a note page separately before adding notes.'
        )}
      </p>
      {checked ? (
        <p role="status" className="text-sm">
          {t('stair.notion.pageAccessible', 'Accessible: {{title}}', { title: checked.title })}
          {bound ? t('stair.notion.boundSuffix', ' · Bound to project') : ''}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={pending} onClick={() => void check(false)}>
          {t('stair.notion.checkAccess', 'Check access')}
        </Button>
        <Button size="sm" disabled={pending} onClick={() => void check(true)}>
          {pending
            ? t('stair.notion.connecting', 'Connecting…')
            : t('stair.notion.bindToProject', 'Bind page to project')}
        </Button>
      </div>
    </div>
  )
}
