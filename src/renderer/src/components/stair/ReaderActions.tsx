import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { StairQuoteActions } from './StairQuoteActions'
import type { useReadingHighlights } from './reading-highlights'
import type { StairReadingSelection } from './reader-location'

const compareCfi = new Intl.Collator('en', { numeric: true }).compare

function escapeMarkdown(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_[\]{}()#+.!|~-]/g, '\\$&')
}

export function ReaderActions({
  worktreeId,
  filePath,
  selection,
  marks,
  onReveal
}: {
  worktreeId: string
  filePath: string
  selection: StairReadingSelection | null
  marks: ReturnType<typeof useReadingHighlights>
  onReveal: (selection: StairReadingSelection) => void
}) {
  const t = useTranslate()
  const [expanded, setExpanded] = useState(false)
  const label = (entry: StairReadingSelection) =>
    entry.locator.kind === 'pdf'
      ? t('stair.reader.page', 'Page {{page}}', { page: entry.locator.page })
      : entry.locator.chapter
  const exportMarks = () => {
    const sections = new Map<number, { heading: string; passages: string[] }>()
    const ordered = [...marks.highlights].sort(({ locator: a }, { locator: b }) => {
      if (a.kind === 'pdf' && b.kind === 'pdf') {
        return a.page - b.page || a.start - b.start
      }
      return a.kind === 'epub' && b.kind === 'epub' ? compareCfi(a.cfi, b.cfi) : 0
    })
    for (const mark of ordered) {
      const index =
        mark.locator.kind === 'pdf'
          ? mark.locator.page
          : Number(mark.locator.cfi.split('!')[0]?.split('/').at(-1))
      const section = sections.get(index) ?? {
        heading: escapeMarkdown(label(mark).replace(/[\r\n]/g, ' ')),
        passages: []
      }
      section.passages.push(
        mark.text
          .split(/\r\n?|\n/)
          .map((line) => `> ${escapeMarkdown(line)}`)
          .join('\n')
      )
      sections.set(index, section)
    }
    const markdown = `${Array.from(sections.values(), ({ heading, passages }) => [`## ${heading}`, ...passages].join('\n\n')).join('\n\n')}\n`
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${filePath.split(/[/\\]/).pop() || 'book'}.highlights.md`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  return (
    <div className="shrink-0 border-b border-border">
      <div className="flex flex-wrap items-center gap-1 px-2 py-1">
        {selection && (
          <>
            <StairQuoteActions worktreeId={worktreeId} filePath={filePath} {...selection} />
            <Button
              size="sm"
              variant="ghost"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void marks.add(selection)}
            >
              {t('stair.reader.highlight', 'Highlight')}
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={expanded}
          onClick={() => {
            if (!expanded) {
              marks.refresh()
            }
            setExpanded(!expanded)
          }}
        >
          {t('stair.reader.highlights', 'Highlights')} ({marks.highlights.length})
        </Button>
        {marks.highlights.length > 0 && (
          <Button size="sm" variant="ghost" onClick={exportMarks}>
            {t('stair.reader.export', 'Export Markdown')}
          </Button>
        )}
      </div>
      {expanded && (
        <ul className="scrollbar-editor max-h-40 overflow-auto px-2">
          {marks.highlights.map((mark) => (
            <li key={mark.id} className="flex items-center gap-2">
              <button
                className="min-w-0 flex-1 truncate text-left text-sm hover:underline"
                type="button"
                onClick={() => onReveal(mark)}
              >
                {label(mark)} · {mark.text}
              </button>
              <Button size="sm" variant="ghost" onClick={() => void marks.remove(mark.id)}>
                {t('stair.reader.remove', 'Remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
