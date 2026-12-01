import type { Repo } from '../../../../../shared/repository/repo-types'
import { getProjectHostSetupForRepo } from '../../../../../shared/project/host-setup/project-host-setup-lookup'
import { notionPageLink } from '../../../../../shared/project/stair-notion'
import type { RpcContext } from '../../core'

export function repoNotionPage(
  runtime: RpcContext['runtime'],
  repo: Repo,
  requestedUrl?: string
): { notionPageUrl?: string } {
  const projects = runtime.listProjects()
  if (
    !requestedUrl &&
    !projects.some((project) => project.stairNotion && project.sourceRepoIds.includes(repo.id))
  ) {
    return {}
  }
  const setup = getProjectHostSetupForRepo(runtime.listVisibleProjectHostSetups(), repo)
  const project = projects.find((entry) => entry.id === setup.projectId)
  const current = project?.stairNotion && notionPageLink(project.stairNotion.url)
  if (!requestedUrl) {
    return current ? { notionPageUrl: current.url } : {}
  }
  const page = notionPageLink(requestedUrl)
  if (!page || !project) {
    throw new Error('Could not resolve the project or its Notion page.')
  }
  // Registration retries must preserve the saved default note and never replace another page.
  if (current) {
    if (page.id !== current.id) {
      throw new Error('This project is already bound to a different Notion page.')
    }
    return { notionPageUrl: current.url }
  }
  runtime.updateProject(project.id, { stairNotion: { url: page.url } })
  return { notionPageUrl: page.url }
}
