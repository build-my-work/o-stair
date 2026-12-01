// A macOS fork must never replace its app bundle with the upstream distribution.
export const desktopReleaseRepo =
  process.platform === 'darwin' ? 'build-my-work/o-stair' : 'stablyai/orca'
export const desktopReleasesUrl = `https://github.com/${desktopReleaseRepo}/releases`

export function desktopReleaseTag(href: string): string | null {
  const prefix = `${desktopReleasesUrl}/tag/`
  if (!href.startsWith(prefix)) {
    return null
  }
  const tag = href.slice(prefix.length)
  return tag && !/[/?#]/.test(tag) ? decodeURIComponent(tag) : null
}
