export type NotionPageDraft = { markdown: string; baseline: string; addition: string }

export function refreshNotionDraft(
  previous: NotionPageDraft | undefined,
  savedMarkdown: string
): NotionPageDraft {
  return previous && previous.markdown !== previous.baseline
    ? previous
    : { markdown: savedMarkdown, baseline: savedMarkdown, addition: previous?.addition ?? '' }
}
