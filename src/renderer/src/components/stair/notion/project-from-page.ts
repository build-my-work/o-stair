import type { Project } from '../../../../../shared/project/project-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { RepoCreateFailure } from '../../../../../shared/repository/creation/repo-create-failure-copy'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import {
  getRuntimeTargetHostId,
  runtimeTargetEnvironmentId
} from '@/runtime/rpc/targets/runtime-client-target'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { bindingForPage, checkPage, saveNotionBinding } from './notion-client'

export async function createOrBindNotionProject({
  target,
  projectId,
  serverId,
  serverName,
  url,
  name,
  parent,
  availableProjects
}: {
  target: RuntimeClientTarget
  projectId: string
  serverId: string
  serverName: string
  url: string
  name: string
  parent: string
  availableProjects: readonly Project[]
}): Promise<Repo | undefined> {
  if (!serverId) {
    throw new Error(translate('stair.notion.chooseConnection', 'Choose a Notion connection.'))
  }
  const page = await checkPage(target, projectId === 'new' ? {} : { projectId }, serverId, url)
  let project: Project | undefined
  let repo: Repo | undefined
  if (projectId === 'new') {
    if (!name.trim() || !parent.trim()) {
      throw new Error(
        translate('stair.notion.projectLocationRequired', 'Enter a project name and parent folder.')
      )
    }
    const created = await callRuntimeRpc<{ repo: Repo } | RepoCreateFailure>(
      target,
      'repo.create',
      {
        parentPath: parent.trim(),
        name: name.trim(),
        kind: 'folder'
      },
      { timeoutMs: 60_000, wake: true }
    )
    if ('error' in created) {
      throw new Error(created.error)
    }
    repo = created.repo
    await appStoreActions.fetchRepos({ runtimeEnvironmentId: runtimeTargetEnvironmentId(target) })
    const listed = await callRuntimeRpc<{ projects: Project[] }>(target, 'project.list', {})
    project = listed.projects.find((entry) => entry.sourceRepoIds.includes(created.repo.id))
  } else {
    project = availableProjects.find((entry) => entry.id === projectId)
  }
  if (!project) {
    throw new Error(
      translate(
        'stair.notion.projectUnavailable',
        'The project is unavailable. Refresh Projects, then bind the page again.'
      )
    )
  }
  const hostId = getRuntimeTargetHostId(target)
  await saveNotionBinding(
    project,
    bindingForPage(serverId, serverName, page, project.config?.notion),
    hostId
  )
  const sourceRepoIds = project.sourceRepoIds
  return useAppStore
    .getState()
    .repos.find(
      (entry) =>
        (repo ? entry.id === repo.id : sourceRepoIds.includes(entry.id)) &&
        getRepoExecutionHostId(entry) === hostId
    )
}
