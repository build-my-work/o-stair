import { useTranslate } from '@/i18n/use-translate'
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { openMcpServersSettings } from '@/components/settings/navigation/open-mcp-servers-settings'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { NotionConnection } from '../../../../../shared/stair/notion'
import { listConnections, notionError, type NotionScope } from './notion-client'

export function NotionConnectionPicker({
  target,
  scope,
  value,
  expectedName,
  onChange,
  disabled = false
}: {
  target: RuntimeClientTarget
  scope: NotionScope
  value: string
  onChange: (value: string, name: string) => void
  expectedName?: string
  disabled?: boolean
}) {
  const t = useTranslate()
  const [connections, setConnections] = useState<NotionConnection[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const key = target.kind === 'environment' ? target.environmentId : ''
  const { projectId, worktreeId } = scope
  useEffect(() => {
    if (connections.some((connection) => connection.id === value)) {
      return
    }
    const named = connections.filter((connection) => connection.name === expectedName)
    if (named.length === 1) {
      onChange(named[0]!.id, named[0]!.name)
    }
  }, [connections, value, expectedName, onChange])
  useEffect(() => {
    let active = true
    setLoading(true)
    void listConnections(key ? { kind: 'environment', environmentId: key } : { kind: 'local' }, {
      projectId,
      worktreeId
    })
      .then((result) => {
        if (active) {
          setConnections(result)
          setError('')
        }
      })
      .catch((caught) => {
        if (active) {
          setError(notionError(caught))
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false)
        }
      })
    return () => {
      active = false
    }
  }, [key, projectId, worktreeId, revision])
  return (
    <div className="space-y-2">
      <Label>{t('stair.notion.connection', 'Notion connection')}</Label>
      <div className="flex items-center gap-2">
        <Select
          value={value || undefined}
          onValueChange={(id) =>
            onChange(id, connections.find((connection) => connection.id === id)?.name ?? '')
          }
          disabled={disabled || loading}
        >
          <SelectTrigger className="min-w-0 flex-1">
            <SelectValue
              placeholder={
                loading
                  ? t('stair.notion.readingConnections', 'Reading connections…')
                  : t('stair.notion.chooseConnectionPlaceholder', 'Choose a connection')
              }
            />
          </SelectTrigger>
          <SelectContent>
            {connections.map((connection) => (
              <SelectItem
                key={connection.id}
                value={connection.id}
                disabled={!connection.available}
              >
                {connection.name}
                {connection.status === 'sign-in-required'
                  ? t('stair.notion.signInRequiredSuffix', ' · Sign in required')
                  : connection.status === 'outside-workspace'
                    ? t('stair.notion.outsideWorkspaceSuffix', ' · Disabled in this workspace')
                    : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('stair.notion.refreshConnections', 'Refresh Notion connections')}
          disabled={disabled || loading}
          onClick={() => setRevision((current) => current + 1)}
        >
          <RefreshCw className="size-4" />
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {!loading && !connections.some((entry) => entry.available) ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'stair.notion.connectionSetupHint',
            'Add or sign in to Notion in MCP servers, then refresh.'
          )}
        </p>
      ) : null}
      <Button
        type="button"
        variant="link"
        size="sm"
        onClick={() => openMcpServersSettings(target, value || undefined)}
      >
        {t('stair.notion.manageConnections', 'Manage connections')}
      </Button>
    </div>
  )
}
