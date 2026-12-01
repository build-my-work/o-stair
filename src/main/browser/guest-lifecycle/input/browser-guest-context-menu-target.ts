import type { WebContents } from 'electron'
import { withTimeout } from '../../../../shared/concurrency/promise-timeout-fallback'
import {
  readWebSelectionAnchor,
  webSelectionAnchorScript,
  type WebSelectionAnchor
} from '../../../../shared/stair/web-selection-anchor'
import {
  normalizeBrowserNavigationUrl,
  normalizeExternalBrowserUrl,
  redactKagiSessionToken
} from '../../../../shared/browser/navigation/browser-url'
import type { BrowserContextMenuTarget } from '../../../../shared/browser/guest-lifecycle/browser-guest-events'
import { readContextMenuSpelling } from '../../../window/editing/editable-context-menu'
import { readGuestNavigationState } from '../navigation/browser-guest-navigation-state'

// The menu event follows the dispatch that opened it; a menu this much later is someone else's.
const INJECTED_RIGHT_PRESS_MENU_WINDOW_MS = 1_000

const injectedRightPressAt = new WeakMap<WebContents, number>()

/** Records an agent's or a remote viewer's right press, whose menu is not this desktop's. */
export function noteInjectedRightPress(
  guest: WebContents,
  phase: 'mousePressed' | 'mouseReleased'
): void {
  // Chromium opens the page menu on the press, or on the release on Windows.
  if (phase === (process.platform === 'win32' ? 'mouseReleased' : 'mousePressed')) {
    injectedRightPressAt.set(guest, Date.now())
  }
}

export function isContextMenuFromInjectedPress(guest: WebContents): boolean {
  const at = injectedRightPressAt.get(guest)
  if (at === undefined || Date.now() - at > INJECTED_RIGHT_PRESS_MENU_WINDOW_MS) {
    return false
  }
  // One press opens one menu; every listener of this event reads it before the mark goes.
  setImmediate(() => {
    if (injectedRightPressAt.get(guest) === at) {
      injectedRightPressAt.delete(guest)
    }
  })
  return true
}

async function readGuestSelectionAnchor(
  guest: WebContents,
  params: Electron.ContextMenuParams
): Promise<WebSelectionAnchor | undefined> {
  const text = params.selectionText
  if (params.isEditable || !text?.trim() || text.length > 8000) {
    return undefined
  }
  try {
    const frame = params.frame
    const url = URL.parse(params.frameURL || params.pageURL)
    // Quoting a cross-origin frame discloses only what the user selected there.
    if (
      !frame ||
      !url ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      frame.url !== url.href ||
      frame.origin !== url.origin ||
      frame.origin !== guest.mainFrame.origin
    ) {
      return undefined
    }
    const result: unknown = await withTimeout(
      frame.executeJavaScript(`(() => {
      const selection = document.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return;
      const text = selection.toString();
      if (text.length > 8000) return;
      return { text, url: location.href, anchor: (${webSelectionAnchorScript})(selection.getRangeAt(0)) };
    })()`),
      250,
      undefined
    )
    if (
      !frame.detached &&
      frame.url === url.href &&
      typeof result === 'object' &&
      result !== null &&
      'url' in result &&
      result.url === url.href &&
      'text' in result &&
      result.text === text &&
      'anchor' in result
    ) {
      return readWebSelectionAnchor(result.anchor)
    }
  } catch {
    // Navigation and detached frames still allow the native selected text to be quoted.
  }
  return undefined
}

export async function readGuestContextMenuTarget(
  guest: WebContents,
  params: Electron.ContextMenuParams
): Promise<BrowserContextMenuTarget> {
  // Normalizing an empty link creates a truthy blank-page URL and a spurious Open Link item.
  const rawLinkUrl = params.linkURL || ''
  return {
    x: params.x,
    y: params.y,
    // The viewer may copy or open this URL externally; remove the Kagi token first.
    pageUrl: redactKagiSessionToken(guest.getURL()),
    linkUrl:
      rawLinkUrl.length > 0
        ? (normalizeExternalBrowserUrl(rawLinkUrl) ?? normalizeBrowserNavigationUrl(rawLinkUrl))
        : null,
    // Native selection lets Copy bypass page oncopy handlers.
    selectionText: params.selectionText ?? '',
    ...(params.selectionText && params.frameURL
      ? { selectionFrameUrl: redactKagiSessionToken(params.frameURL) }
      : {}),
    ...readGuestNavigationState(guest),
    editable: params.isEditable
      ? {
          canUndo: params.editFlags.canUndo,
          canRedo: params.editFlags.canRedo,
          canCut: params.editFlags.canCut,
          canCopy: params.editFlags.canCopy,
          canPaste: params.editFlags.canPaste,
          canSelectAll: params.editFlags.canSelectAll,
          spelling: readContextMenuSpelling(params)
        }
      : null,
    image:
      params.mediaType === 'image' && params.srcURL
        ? { url: params.srcURL, canCopy: params.hasImageContents }
        : null,
    selectionAnchor: await readGuestSelectionAnchor(guest, params)
  }
}

// Even escaped six-fold, a menu this size stays far under one remote message's 4 MiB cap.
const MAX_STREAMED_MENU_STRING_LENGTH = 256 * 1024

function fitsStreamedMenu(value: string | null | undefined): boolean {
  return (value?.length ?? 0) <= MAX_STREAMED_MENU_STRING_LENGTH
}

/** Drops what a remote message cannot carry; the viewer then shows the items that remain, as for a page with none. */
function boundStreamedContextMenu(menu: BrowserContextMenuTarget): BrowserContextMenuTarget {
  return {
    ...menu,
    pageUrl: fitsStreamedMenu(menu.pageUrl) ? menu.pageUrl : '',
    linkUrl: fitsStreamedMenu(menu.linkUrl) ? menu.linkUrl : null,
    selectionFrameUrl: fitsStreamedMenu(menu.selectionFrameUrl)
      ? menu.selectionFrameUrl
      : undefined,
    selectionText: fitsStreamedMenu(menu.selectionText) ? menu.selectionText : '',
    selectionAnchor:
      fitsStreamedMenu(menu.selectionText) &&
      fitsStreamedMenu(menu.selectionFrameUrl ?? menu.pageUrl)
        ? menu.selectionAnchor
        : undefined,
    image: menu.image && fitsStreamedMenu(menu.image.url) ? menu.image : null
  }
}

/** Reports menus opened by injected right presses, which a remote viewer draws. */
export function watchInjectedGuestContextMenus(
  guest: WebContents,
  onMenu: (menu: BrowserContextMenuTarget) => void
): () => void {
  let menuId = 0
  const listener = (_event: Electron.Event, params: Electron.ContextMenuParams): void => {
    if (isContextMenuFromInjectedPress(guest)) {
      const id = ++menuId
      void readGuestContextMenuTarget(guest, params).then((menu) => {
        if (menuId === id && !guest.isDestroyed()) {
          onMenu(boundStreamedContextMenu(menu))
        }
      })
    }
  }
  guest.on('context-menu', listener)
  return () => {
    menuId++
    if (!guest.isDestroyed()) {
      guest.off('context-menu', listener)
    }
  }
}
