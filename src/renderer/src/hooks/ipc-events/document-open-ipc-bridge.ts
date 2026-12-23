import { registerOsMarkdownFileOpenBridge } from './native-app/os-markdown-file-open-bridge'
import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { parseStairFileLink } from '../../../../shared/stair/stair-file-link'
import { isStairMindmapLink } from '../../../../shared/stair/stair-mindmap-link'

export function registerDocumentOpenIpcBridge(unsubs: (() => void)[]): void {
  registerOsMarkdownFileOpenBridge(unsubs)
  registerStairFileLinkIpcBridge(unsubs)
}

function registerStairFileLinkIpcBridge(unsubs: (() => void)[]): void {
  if (!useAppStore.getState().workspaceSessionReady) {
    const unsubscribe = subscribeAppStoreKeys(['workspaceSessionReady'], () => {
      if (useAppStore.getState().workspaceSessionReady) {
        unsubscribe()
        registerStairFileLinkIpcBridge(unsubs)
      }
    })
    unsubs.push(unsubscribe)
    return
  }
  const pull = async (): Promise<void> => {
    const link = await window.api.ui.consumePendingStairFileLink?.()
    if (link) {
      const { openStairFileSource } = await import('@/components/stair/open-stair-file-link')
      await openStairFileSource(link)
    }
  }
  if (window.api.ui.onStairFileLinkPending) {
    unsubs.push(
      window.api.ui.onStairFileLinkPending(() => {
        void pull()
      })
    )
  }
  void pull()
  const click = (event: MouseEvent): void => {
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
    const href = anchor?.getAttribute('href')
    if (!href || (!parseStairFileLink(href) && !isStairMindmapLink(href))) {
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
    if (isStairMindmapLink(href)) {
      void import('@/components/stair/drawnix/open-mindmap-link').then(
        ({ openLegacyMindmapLink }) => openLegacyMindmapLink(href)
      )
    } else {
      void import('@/components/stair/open-stair-file-link').then(({ openStairFileLink }) =>
        openStairFileLink(href)
      )
    }
  }
  document.addEventListener('click', click, true)
  unsubs.push(() => document.removeEventListener('click', click, true))
}
