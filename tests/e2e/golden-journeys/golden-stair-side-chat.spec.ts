import { expect, type Locator } from '@stablyai/playwright-test'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady, waitForActiveWorktree } from '../desktop/renderer-probes/store'

async function selectWords(row: Locator, words: string) {
  await row.evaluate((element, selected) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let text = walker.nextNode()
    while (text && !text.textContent?.includes(selected)) {
      text = walker.nextNode()
    }
    if (!text) {
      throw new Error('Fixture excerpt missing from reply')
    }
    const range = document.createRange()
    const offset = text.textContent!.indexOf(selected)
    range.setStart(text, offset)
    range.setEnd(text, offset + selected.length)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    document.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'ArrowRight', shiftKey: true, bubbles: true })
    )
  }, words)
}

test('@golden selected excerpts reuse one unsent side-chat draft and preserve the original draft', async ({
  orcaPage,
  electronApp
}, testInfo) => {
  const log = testInfo.outputPath('launches.jsonl')
  const stub = path.join(process.cwd(), 'tests', 'e2e', 'fixtures', 'structured-claude-stub.cjs')
  const command = [process.execPath, stub, log].map((value) => JSON.stringify(value)).join(' ')
  await waitForSessionReady(orcaPage)
  const worktree = await waitForActiveWorktree(orcaPage)
  await orcaPage.evaluate(async (cli) => {
    await window.__store!.getState().updateSettings({
      nativeChatProviders: { claude: true },
      defaultTuiAgent: 'claude',
      agentCmdOverrides: { claude: cli }
    })
  }, command)
  await orcaPage.getByRole('button', { name: 'New tab', exact: true }).click({ force: true })
  await orcaPage
    .getByRole('menuitem', { name: /^Claude/i })
    .first()
    .click({ force: true })
  const panes = orcaPage.locator('[data-structured-agent-session-overlay-tab-id]')
  const source = panes.first()
  const sourceComposer = source.locator('[contenteditable="true"]').first()
  await expect(sourceComposer).toBeVisible({ timeout: 30_000 })
  await sourceComposer.fill('fork-fixture')
  await sourceComposer.press('Enter')
  const reply = source.getByText('First excerpt. Second excerpt.', { exact: true }).first()
  await expect(reply).toBeVisible({ timeout: 30_000 })
  await sourceComposer.fill('Keep my original draft')
  const scope = await source.getAttribute('data-structured-agent-session-overlay-tab-id')
  const sourcePane = orcaPage.locator(`[data-structured-agent-session-overlay-tab-id="${scope}"]`)
  const replyText = sourcePane.getByText('First excerpt. Second excerpt.', { exact: true }).first()
  const forkOffer = orcaPage.getByRole('button', { name: 'Ask in side chat', exact: true })
  // Gate only the fork envelope in this isolated Electron main process. All other calls and
  // the released fork run through the app's real dispatcher and provider.
  await electronApp.evaluate(({ ipcMain }) => {
    if (!('_invokeHandlers' in ipcMain) || !(ipcMain._invokeHandlers instanceof Map)) {
      throw new Error('Electron IPC handler registry unavailable')
    }
    const handlers = ipcMain._invokeHandlers
    const handle = handlers.get('runtime:call')
    if (typeof handle !== 'function') {
      throw new Error('Runtime dispatcher unavailable')
    }
    handlers.set(
      'runtime:call',
      async (event: unknown, request: { method: string; params?: { forkFrom?: unknown } }) => {
        if (request.method === 'agentSession.create' && request.params?.forkFrom) {
          handlers.set('runtime:call', handle)
          await new Promise<void>((resolve) =>
            ipcMain.once('stair-test:release-fork', () => resolve())
          )
        }
        return handle(event, request)
      }
    )
  })
  await selectWords(replyText, 'First excerpt.')
  await expect(forkOffer).toBeEnabled({ timeout: 20_000 })
  await forkOffer.click()
  await expect
    .poll(() =>
      electronApp.evaluate(({ ipcMain }) => ipcMain.listenerCount('stair-test:release-fork'))
    )
    .toBe(1)
  await selectWords(replyText, 'Second excerpt.')
  await expect
    .poll(() => orcaPage.evaluate(() => window.getSelection()?.toString()))
    .toBe('Second excerpt.')
  await electronApp.evaluate(({ ipcMain }) => {
    ipcMain.emit('stair-test:release-fork')
  })
  const side = orcaPage.locator(
    `[data-structured-agent-session-overlay-tab-id]:not([data-structured-agent-session-overlay-tab-id="${scope}"])`
  )
  await expect(side).toHaveCount(1, { timeout: 30_000 })
  const sideComposer = side.locator('[contenteditable="true"]').first()
  await expect(sideComposer).toContainText('First excerpt.')
  await expect(sourcePane.locator('[contenteditable=true]').first()).toHaveText(
    'Keep my original draft'
  )
  const sideId = await side.getAttribute('data-structured-agent-session-overlay-tab-id')
  expect(await orcaPage.evaluate(() => window.getSelection()?.toString())).toBe('Second excerpt.')
  await expect(forkOffer).toBeEnabled()
  await forkOffer.click()
  await expect(sideComposer).toContainText('Second excerpt.')
  await expect(sideComposer).toContainText('First excerpt.')
  await expect(side).toHaveCount(1)
  expect(await side.getAttribute('data-structured-agent-session-overlay-tab-id')).toBe(sideId)
  const tabs = await orcaPage.evaluate(
    (id) =>
      window.__store
        ?.getState()
        .unifiedTabsByWorktree[id]?.filter((tab) => tab.contentType === 'agent-session').length,
    worktree
  )
  expect(tabs).toBe(2)
  await expect(sourcePane.locator('[contenteditable=true]').first()).toHaveText(
    'Keep my original draft'
  )
  const received = readFileSync(log.replace(/\.jsonl$/, '-inputs.jsonl'), 'utf8')
    .trim()
    .split('\n')
  expect(received).toHaveLength(1)
  expect(received[0]).toContain('fork-fixture')
  await expect(sideComposer).toBeFocused()
  const question = 'Can you explain these excerpts?'
  await sideComposer.press('End')
  await orcaPage.keyboard.type(question)
  await sideComposer.press('Enter')
  await expect
    .poll(() => {
      const inputs = readFileSync(log.replace(/\.jsonl$/, '-inputs.jsonl'), 'utf8')
        .trim()
        .split('\n')
      return inputs.filter(
        (line) =>
          line.includes(question) &&
          line.includes('First excerpt.') &&
          line.includes('Second excerpt.')
      ).length
    })
    .toBe(1)
  await expect(sourcePane.locator('[contenteditable=true]').first()).toHaveText(
    'Keep my original draft'
  )
  const sourceLink = side.locator('a[href^="ostair://source/"]').first()
  await expect(sourceLink).toBeVisible()
  await sourceLink.click()
  await expect
    .poll(() =>
      sourcePane.evaluate((element) => {
        const selection = element.ownerDocument.getSelection()
        return selection && element.contains(selection.anchorNode) ? selection.toString() : ''
      })
    )
    .toBe('First excerpt.')
})
