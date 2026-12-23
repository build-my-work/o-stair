import type { Project } from '../../../../../shared/project/project-types'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  parseNotionPageLink,
  type NotionConnection,
  type NotionNoteTarget,
  type NotionPageContent,
  type ProjectNotionBinding
} from '../../../../../shared/stair/notion'
import { getRepoIdFromWorktreeId } from '../../../../../shared/worktree/id'
import { parseWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { getRuntimeTargetForWorktreeOwner } from '@/lib/files/access/file-owner-runtime-target'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { translate } from '@/i18n/i18n'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'

export type NotionScope = { projectId?: string; worktreeId?: string }
export const LOCAL_NOTION_TARGET: RuntimeClientTarget = { kind: 'local' }

export function projectForNotionWorkspace(
  state: Pick<AppState, 'projects' | 'projectHostSetups' | 'folderWorkspaces'>,
  worktreeId: string
): Project | undefined {
  const folder = parseWorkspaceKey(worktreeId)
  const folderProject =
    folder?.type === 'folder'
      ? selectFolderWorkspaces(state).find((entry) => entry.id === folder.folderWorkspaceId)
          ?.projectId
      : undefined
  const repoId = getRepoIdFromWorktreeId(
    folder?.type === 'worktree' ? folder.worktreeId : worktreeId
  )
  const setup = state.projectHostSetups.find((entry) => entry.repoId === repoId)
  return state.projects.find(
    (project) =>
      project.id === (folderProject ?? setup?.projectId) || project.sourceRepoIds.includes(repoId)
  )
}

export function notionWorkspace(worktreeId: string) {
  const state = useAppStore.getState()
  const project = projectForNotionWorkspace(state, worktreeId)
  const target = getRuntimeTargetForWorktreeOwner(state, worktreeId)
  if (!target) {
    throw new Error(
      translate(
        'stair.notion.workspaceHostRequired',
        'Connect to this workspace’s Orca host to use Notion.'
      )
    )
  }
  return {
    project,
    target,
    hostId: getRuntimeTargetHostId(target),
    scope: { projectId: project?.id, worktreeId }
  }
}

export function getDefaultNotionNote(worktreeId: string): NotionNoteTarget | undefined {
  const binding = projectForNotionWorkspace(useAppStore.getState(), worktreeId)?.config?.notion
  const note = binding?.defaultNote
  return note && note.rootPageId === binding?.rootPageId && note.serverId === binding.serverId
    ? note
    : undefined
}

export async function setDefaultNotionNote(
  worktreeId: string,
  note: NotionNoteTarget | undefined
): Promise<void> {
  const { project, target, hostId, scope } = notionWorkspace(worktreeId)
  const binding = project?.config?.notion
  if (!project || !binding) {
    if (!note) {
      return
    }
    throw new Error(
      translate('stair.notion.bindingRequired', 'Bind this project to a Notion page first.')
    )
  }
  if (!note) {
    const { defaultNote: _default, ...withoutDefault } = binding
    await saveNotionBinding(project, withoutDefault, hostId)
    return
  }
  if (note.rootPageId !== binding.rootPageId || note.serverId !== binding.serverId) {
    throw new Error(
      translate(
        'stair.notion.targetChanged',
        'The project Notion target changed. Choose the page again.'
      )
    )
  }
  const page = await readPage(target, scope, note.path)
  if (page.pageId !== note.pageId) {
    throw new Error(
      translate('stair.notion.differentPage', 'Notion returned a different note page.')
    )
  }
  const latest = projectForNotionWorkspace(useAppStore.getState(), worktreeId)
  if (
    !latest?.config?.notion ||
    latest.config.notion.rootPageId !== binding.rootPageId ||
    latest.config.notion.serverId !== binding.serverId
  ) {
    throw new Error(
      translate(
        'stair.notion.connectionChanged',
        'The project Notion connection changed. Choose the page again.'
      )
    )
  }
  await saveNotionBinding(
    latest,
    { ...latest.config.notion, defaultNote: { ...note, title: page.title, url: page.url } },
    hostId
  )
}

export function notionCall<T>(
  target: RuntimeClientTarget,
  method: string,
  params: object
): Promise<T> {
  return callRuntimeRpc<T>(target, `stair.notion.${method}`, params, { timeoutMs: 95_000 })
}
export function listConnections(target: RuntimeClientTarget, scope: NotionScope) {
  return notionCall<NotionConnection[]>(target, 'connections', scope)
}
export function checkPage(
  target: RuntimeClientTarget,
  scope: NotionScope,
  serverId: string,
  url: string
) {
  return notionCall<NotionPageContent>(target, 'checkPage', { ...scope, serverId, url })
}
export function readPage(target: RuntimeClientTarget, scope: NotionScope, path: string[]) {
  return notionCall<NotionPageContent>(target, 'readPage', { ...scope, path })
}
export function createChild(
  target: RuntimeClientTarget,
  scope: NotionScope,
  path: string[],
  title: string,
  markdown = ''
) {
  return notionCall<NotionNoteTarget>(target, 'createChild', { ...scope, path, title, markdown })
}
export async function appendNotionNote(
  worktreeId: string,
  note: NotionNoteTarget,
  markdown: string
): Promise<void> {
  const { project, target, scope } = notionWorkspace(worktreeId)
  if (!project) {
    throw new Error(
      translate('stair.notion.bindingRequired', 'Bind this project to a Notion page first.')
    )
  }
  await notionCall(target, 'writePage', { ...scope, target: note, markdown, mode: 'append' })
}
export async function saveNotionBinding(
  project: Project,
  binding: ProjectNotionBinding | undefined,
  hostId: ExecutionHostId
) {
  const current =
    useAppStore.getState().projects.find((entry) => entry.id === project.id) ?? project
  const { notion: _previous, ...config } = current.config ?? {}
  const saved = await appStoreActions.updateProject(
    project.id,
    {
      config: { ...config, notion: binding ?? null }
    },
    hostId
  )
  if (!saved) {
    throw new Error(
      translate('stair.notion.settingsSaveFailed', 'Could not save this project’s Notion settings.')
    )
  }
}
export function openNotionProjectSettings(repo: Repo) {
  appStoreActions.openSettingsTarget({
    pane: 'repo',
    repoId: repo.id,
    hostId: getRepoExecutionHostId(repo),
    sectionId: 'project-notion'
  })
  appStoreActions.openSettingsPage()
}
export function notionError(error: unknown): string {
  return error instanceof Error
    ? error.message
    : translate('stair.notion.operationFailed', 'Could not complete the Notion operation.')
}
export function bindingForPage(
  serverId: string,
  serverName: string,
  page: NotionPageContent,
  previous?: ProjectNotionBinding | null
): ProjectNotionBinding {
  const link = parseNotionPageLink(page.url)
  if (!link) {
    throw new Error(
      translate('stair.notion.invalidPageLink', 'Notion returned an invalid page link.')
    )
  }
  const defaultNote =
    previous?.defaultNote &&
    previous.rootPageId === link.pageId &&
    (previous.serverId === serverId || previous.serverName === serverName)
      ? { ...previous.defaultNote, serverId }
      : undefined
  return {
    serverId,
    serverName,
    rootPageId: link.pageId,
    url: link.url,
    title: page.title,
    ...(defaultNote ? { defaultNote } : {})
  }
}
