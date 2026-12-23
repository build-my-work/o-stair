import type { NoteExcerpt } from '@/components/stair/notes/excerpt'
import { formatNativeChatQuote } from '../../../../../shared/native-chat/input/quotes/native-chat-quote-selection'
import {
  buildStairFileLink,
  type StairFileSource,
  type StairReaderLocator
} from '../../../../../shared/stair/stair-file-link'

export function createReaderExcerpt(
  source: StairFileSource,
  title: string,
  selection: StairReaderLocator
): NoteExcerpt {
  let url: string | undefined
  try {
    url = buildStairFileLink(source, selection)
  } catch {
    url = undefined
  }
  return {
    worktreeId: source.worktreeId,
    title,
    text: selection.displayText ?? selection.text,
    location: url
      ? selection.label
      : `${selection.label} · ${source.filePath ?? source.relativePath}`,
    ...(url ? { url } : {})
  }
}

export function readerChatQuote(excerpt: NoteExcerpt): string {
  const label = [excerpt.title, excerpt.location]
    .filter(Boolean)
    .join(' · ')
    .replace(/\s+/g, ' ')
    .replaceAll('\\', '\\\\')
    .replaceAll('[', '\\[')
    .replaceAll(']', '\\]')
  const attribution = excerpt.url ? `[${label}](${excerpt.url})` : label
  return `${formatNativeChatQuote(excerpt.text)}${attribution}\n\n`
}
