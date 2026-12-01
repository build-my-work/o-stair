const DEFAULT_HOSTED_APP_URL = 'https://app.t3.codes'

const path = '/stair/mindmap'
const maxLinkLength = 2_048

export type StairMindmapLink = {
  readonly repository: string
  readonly projectPath: string
  readonly file: string
}

function portableRelativePath(value: string): boolean {
  return (
    value.length <= 1_024 &&
    !/[\\:\p{Cc}]/u.test(value) &&
    value.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
  )
}

export function isMindmapRelativePath(value: string): boolean {
  return portableRelativePath(value) && /\.drawnix$/iu.test(value)
}

function validLink(link: StairMindmapLink): boolean {
  return (
    portableRelativePath(link.repository) &&
    link.repository.includes('/') &&
    (link.projectPath === '' || portableRelativePath(link.projectPath)) &&
    isMindmapRelativePath(link.file)
  )
}

export function stairMindmapUrl(link: StairMindmapLink): string | null {
  if (!validLink(link)) {
    return null
  }
  const url = new URL('ostair://mindmap')
  url.search = new URLSearchParams({
    repository: link.repository,
    project: link.projectPath,
    file: link.file
  }).toString()
  return url.href.length <= maxLinkLength ? url.href : null
}

export function parseStairMindmapUrl(value: string): StairMindmapLink | null {
  if (value.length > maxLinkLength) {
    return null
  }
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.username || url.password) {
    return null
  }
  const native = url.protocol === 'ostair:' && url.host === 'mindmap' && !url.pathname && !url.hash
  const hosted = url.origin === DEFAULT_HOSTED_APP_URL && url.pathname === path && !url.search
  if (!native && !hosted) {
    return null
  }
  const params = native ? url.searchParams : new URLSearchParams(url.hash.slice(1))
  const repository = params.get('repository')
  const projectPath = params.get('project')
  const file = params.get('file')
  if (params.size !== 3 || repository === null || projectPath === null || file === null) {
    return null
  }
  const link = { repository, projectPath, file }
  return validLink(link) ? link : null
}
