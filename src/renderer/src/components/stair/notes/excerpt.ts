export type NoteExcerpt = {
  worktreeId: string
  text: string
  title: string
  url?: string
  location?: string
}

function plainText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replace(/([\\<>[\]\x60*_!|~])/g, '\\$1')
    .replace(/^(\s*(?:\d+)?)([#=+.)-])(?=\s|$)/, '$1\\$2')
}

export function formatExcerpt(source: NoteExcerpt): string {
  const text = source.text.replace(/\r\n?/g, '\n').trim()
  if (!text) {
    throw new Error('Select text to add to the note.')
  }
  const quote = text
    .split('\n')
    .map((line) => (line ? `> ${plainText(line)}` : '>'))
    .join('\n')
  const title = plainText(
    [source.title, source.location].filter(Boolean).join(' · ').replace(/\s+/g, ' ')
  )
  const url = source.url?.replace(/[\s<>()\\]/g, encodeLinkChar)
  const from =
    url && /^(?:https?:\/\/|orca:\/\/stair\/open\?)/i.test(url) ? `[${title}](${url})` : title
  return `${quote}\n\n— ${from}\n`
}

function encodeLinkChar(ch: string): string {
  return ch === '(' ? '%28' : ch === ')' ? '%29' : encodeURIComponent(ch)
}

export function notePath(input: string, create: boolean): string {
  const path = input.trim().replaceAll('\\', '/')
  if (
    !path ||
    path.includes(':') ||
    Array.from(path).some((ch) => ch.charCodeAt(0) < 32) ||
    path.split('/').some((part) => !part || part === '..' || part === '.')
  ) {
    throw new Error('Choose a Markdown file inside this workspace.')
  }
  if (/\.(md|mdx|markdown)$/i.test(path)) {
    return path
  }
  if (create) {
    return `${path}.md`
  }
  throw new Error('Choose a Markdown file.')
}
