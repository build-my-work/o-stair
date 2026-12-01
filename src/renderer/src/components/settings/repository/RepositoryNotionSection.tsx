import { useState } from 'react'
import { useAppStore } from '@/store/index'
import { getProjectHostSetupForRepo } from '../../../../../shared/project/host-setup/project-host-setup-lookup'
import type { Project, ProjectUpdateArgs } from '../../../../../shared/project/project-types'
import {
  getRepoExecutionHostId,
  parseExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { notionPageLink, type StairNotionBranch } from '../../../../../shared/project/stair-notion'
import { getProjectSetupRuntimeTarget } from '@/store/projects/project-host-routing'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getRepoMainWorktreeId } from '../../../../../shared/worktree/id'
import { openOwnedHttpLink, openSystemHttpLink } from '@/lib/browser/navigation/http-link-routing'
import { useTranslate } from '@/i18n/use-translate'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'

type Props = {
  project: Project
  repo: Repo
  update: (projectId: string, changes: ProjectUpdateArgs['updates']) => void | Promise<unknown>
  forceVisible?: boolean
}

export function RepositoryNotionSection({ repo }: { repo: Repo }) {
  const project = useAppStore((state) => {
    const setup = getProjectHostSetupForRepo(state.projectHostSetups, repo)
    return state.projects.find((candidate) => candidate.id === setup.projectId)
  })
  const update = useAppStore((state) => state.updateProject)
  return project ? (
    <NotionSettings
      key={JSON.stringify([project.id, project.stairNotion?.url])}
      project={project}
      repo={repo}
      update={(id, patch) => update(id, patch, getRepoExecutionHostId(repo))}
    />
  ) : null
}

function NotionSettings({ project, repo, update, forceVisible }: Props) {
  const t = useTranslate()
  const saved = project.stairNotion?.url ?? ''
  const [draft, setDraft] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const host = getRepoExecutionHostId(repo)
  if (parseExecutionHostId(host)?.kind === 'ssh') {
    return null
  }
  const root = notionPageLink(saved)
  const target = getProjectSetupRuntimeTarget(host)
  async function act(work: () => Promise<string>) {
    setBusy(true)
    setNotice('')
    try {
      setNotice(await work())
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
    setBusy(false)
  }
  return (
    <SearchableSetting
      title={t('stair.notion.projectPage', 'Notion project page')}
      keywords={['notion', 'notes', repo.displayName]}
      description={t(
        'stair.notion.bindHint',
        'Save workspace excerpts to pages under this Notion page using the selected Codex account.'
      )}
      forceVisible={forceVisible}
      className="space-y-2 py-3"
    >
      <label className="text-sm font-semibold" htmlFor="stair-notion-project-url">
        {t('stair.notion.projectPage', 'Notion project page')}
      </label>
      <Input
        id="stair-notion-project-url"
        value={draft}
        onChange={(e) => setDraft(e.currentTarget.value)}
        maxLength={2048}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy || draft === saved}
          onClick={() =>
            void act(async () => {
              const link = notionPageLink(draft)
              if (draft.trim() && !link) {
                throw new Error(t('stair.notion.invalid', 'Enter a full Notion page URL.'))
              }
              if (
                (await update(project.id, { stairNotion: link ? { url: link.url } : null })) ===
                false
              ) {
                throw new Error(
                  t('stair.notion.bindFailed', 'Could not save the Notion project page.')
                )
              }
              setDraft(link?.url ?? '')
              return t('stair.notion.updated', 'Project page updated.')
            })
          }
        >
          {t('stair.notion.apply', 'Save page')}
        </Button>
        {root && (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                openOwnedHttpLink(root.url, {
                  sourceOwner:
                    target.kind === 'environment'
                      ? { kind: 'runtime', runtimeEnvironmentId: target.environmentId }
                      : { kind: 'local' },
                  worktreeId: getRepoMainWorktreeId(repo),
                  forceInApp: true,
                  allowRemoteInApp: true
                })
              }
            >
              {t('stair.notion.openProject', 'Open project Notion page')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  const result = await callRuntimeRpc<StairNotionBranch>(
                    target,
                    'project.notionChildren',
                    { projectId: project.id, rootId: root.id, path: [] },
                    { timeoutMs: 60000 }
                  )
                  return `${t('stair.notion.readable', 'Page access confirmed')} · ${result.page.title}`
                })
              }
            >
              {t('stair.notion.check', 'Check access')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  const { url } = await callRuntimeRpc<{ url: string | null }>(
                    target,
                    'project.notionSignIn',
                    { projectId: project.id, rootId: root.id },
                    { timeoutMs: 60000 }
                  )
                  if (!url) {
                    return t('stair.notion.connected', 'Notion is connected.')
                  }
                  await openSystemHttpLink(url)
                  return t(
                    'stair.notion.finish',
                    'Complete sign-in in the browser, then check access.'
                  )
                })
              }
            >
              {t('stair.notion.signIn', 'Sign in')}
            </Button>
          </>
        )}
      </div>
      {notice && (
        <p role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      )}
    </SearchableSetting>
  )
}
