import { create } from 'zustand'

type ChatQuotation = { text: string; tabId: string }
export type BotLinkItemTarget = { sessionId: string; itemId: string }
/** Without an item: the chat's newest output. */
export type BotLinkTarget = { sessionId: string; itemId?: string; quotation?: ChatQuotation }

export function botLinkTargetsPane(
  target: BotLinkTarget,
  sessionId: string | null | undefined,
  pane: HTMLElement | null
): boolean {
  if (target.sessionId !== sessionId) {
    return false
  }
  const tab = target.quotation?.tabId
  return (
    !tab ||
    pane?.closest<HTMLElement>('[data-structured-agent-session-overlay-tab-id]')?.dataset
      .structuredAgentSessionOverlayTabId === tab
  )
}

/** Scroll once; the selected pending prompt stays selected until it resolves. */
export const useBotLinkItemTarget = create<{
  target: BotLinkTarget | null
  prompt: BotLinkItemTarget | null
}>()(() => ({ target: null, prompt: null }))

export function targetBotLinkItem(
  sessionId: string,
  itemId?: string,
  quotation?: ChatQuotation
): void {
  const target = itemId ? { sessionId, itemId } : null
  useBotLinkItemTarget.setState({
    target: quotation && target ? { ...target, quotation } : target,
    prompt: target
  })
}

/** Back to the chat's newest output, keeping any selected prompt. */
export function targetBotChatLatest(sessionId: string): void {
  useBotLinkItemTarget.setState({ target: { sessionId } })
}

export function consumeBotLinkItem(target: BotLinkTarget): void {
  if (useBotLinkItemTarget.getState().target === target) {
    useBotLinkItemTarget.setState({ target: null })
  }
}

export function useBotLinkPrompt<T extends { itemId: string }>(
  sessionId: string,
  prompts: readonly T[]
): T | null {
  const target = useBotLinkItemTarget((state) => state.prompt)
  return (
    (target?.sessionId === sessionId
      ? prompts.find((item) => item.itemId === target.itemId)
      : null) ??
    prompts[0] ??
    null
  )
}
