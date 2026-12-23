import { relativePathInsideRoot, resolveRuntimePath } from '../file-access/cross-platform-path'
import type { StairFileSource } from './stair-file-link'

export type StairMindmapLink = {
  repository: string
  projectPath: string
  file: string
}

function relativePath(value: string): boolean {
  return (
    value.length <= 1_024 &&
    !/[\\:]/u.test(value) &&
    !Array.from(value).some((character) => character.charCodeAt(0) < 32) &&
    value.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  )
}

export function isStairMindmapLink(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      url.origin === 'https://app.t3.codes' &&
      url.pathname === '/stair/mindmap' &&
      !url.username &&
      !url.password
    )
  } catch {
    return false
  }
}

export function parseStairMindmapLink(value: string): StairMindmapLink | null {
  if (value.length > 2_048 || !isStairMindmapLink(value)) {
    return null
  }
  const url = new URL(value)
  if (url.search) {
    return null
  }
  const params = new URLSearchParams(url.hash.slice(1))
  const repository = params.get('repository')
  const projectPath = params.get('project')
  const file = params.get('file')
  if (
    params.size !== 3 ||
    repository === null ||
    projectPath === null ||
    file === null ||
    !relativePath(repository) ||
    !repository.includes('/') ||
    (projectPath !== '' && !relativePath(projectPath)) ||
    !relativePath(file) ||
    !/\.drawnix$/i.test(file)
  ) {
    return null
  }
  return { repository, projectPath, file }
}

export type LegacyMindmapWorkspace = {
  worktreeId: string
  rootPath: string
  repository: string
  runtimeEnvironmentId?: string | null
}

export function resolveLegacyMindmapFile(
  link: StairMindmapLink,
  workspaces: readonly LegacyMindmapWorkspace[],
  sourceWorktreeId?: string | null
): StairFileSource | null {
  const matches = workspaces.filter((workspace) => workspace.repository === link.repository)
  const current = matches.filter((workspace) => workspace.worktreeId === sourceWorktreeId)
  const candidates = current.length ? current : matches
  if (candidates.length !== 1) {
    return null
  }
  const workspace = candidates[0]
  const path = link.projectPath ? `${link.projectPath}/${link.file}` : link.file
  if (!relativePath(path)) {
    return null
  }
  const filePath = resolveRuntimePath(workspace.rootPath, path)
  const contained = relativePathInsideRoot(workspace.rootPath, filePath)
  if (contained === null) {
    return null
  }
  return {
    worktreeId: workspace.worktreeId,
    filePath,
    relativePath: contained,
    runtimeEnvironmentId: workspace.runtimeEnvironmentId
  }
}
