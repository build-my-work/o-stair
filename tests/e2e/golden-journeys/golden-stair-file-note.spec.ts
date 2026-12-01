import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'
import {
  activateGoldenWorktree,
  createGoldenWorktree,
  cleanupGoldenWorktree
} from './golden-source-control'

test('@golden relocates a saved Markdown selection after the source file changes', async ({
  orcaPage,
  testRepoPath
}) => {
  const text = 'Read this exact passage twice.'
  await writeFile(
    path.join(testRepoPath, 'passage.md'),
    ['# Reading', '', 'First paragraph.', '', text, ''].join('\n')
  )
  await waitForSessionReady(orcaPage)
  await activateGoldenWorktree(orcaPage, testRepoPath, testRepoPath)
  await orcaPage.evaluate(() => {
    const s = window.__store!.getState()
    s.setRightSidebarTab('source-control')
    s.setRightSidebarOpen(true)
  })
  await orcaPage.getByRole('button', { name: 'Explorer' }).click()
  const explorer = orcaPage.locator('[data-orca-explorer-shell]')
  const row = (file: string) =>
    explorer
      .locator('[data-file-explorer-row]')
      .filter({ has: orcaPage.getByText(file, { exact: true }) })
  await row('passage.md').click()
  const paragraph = orcaPage.locator('.rich-markdown-editor').getByText(text, { exact: true })
  await expect(paragraph).toBeVisible()
  await paragraph.evaluate((node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }))
  })
  await orcaPage.getByRole('button', { name: 'Add note', exact: true }).click()
  await orcaPage.getByLabel('Project Markdown file').fill('excerpt.md')
  await orcaPage.getByRole('button', { name: 'Save selection' }).click()
  await expect
    .poll(() => readFile(path.join(testRepoPath, 'excerpt.md'), 'utf8').catch(() => ''))
    .toContain(`> ${text}`)
  await row('excerpt.md').click()
  await orcaPage.evaluate(() => {
    const state = window.__store!.getState()
    const source = state.openFiles.find((file) => file.relativePath === 'passage.md')
    if (source) {
      state.closeFile(source.id)
    }
  })
  await writeFile(
    path.join(testRepoPath, 'passage.md'),
    [
      '# Updated reading',
      '',
      'Added material.',
      '',
      'Another section.',
      '',
      'The selection moved.',
      '',
      text,
      ''
    ].join('\n')
  )
  await orcaPage
    .locator('a[href^="ostair://source/"]')
    .filter({ hasText: 'passage.md:5' })
    .click({ modifiers: ['ControlOrMeta'] })
  await expect
    .poll(() =>
      orcaPage.evaluate(() => window.__monacoEditorE2E?.snapshot().selection?.positionLineNumber)
    )
    .toBe(9)
})

test('@golden preserves the exact Monaco selection when two lines contain the same code', async ({
  orcaPage,
  testRepoPath
}) => {
  const filename = 'twice.ts'
  const notePath = path.join(testRepoPath, 'code-quote.md')
  await writeFile(
    path.join(testRepoPath, filename),
    '// first\nsharedToken\n// second\nsharedToken\n'
  )
  await waitForSessionReady(orcaPage)
  await activateGoldenWorktree(orcaPage, testRepoPath, testRepoPath)
  await orcaPage.evaluate(() => {
    const state = window.__store!.getState()
    state.setRightSidebarTab('source-control')
    state.setRightSidebarOpen(true)
  })
  await orcaPage.getByRole('button', { name: 'Explorer' }).click()
  const row = (name: string) =>
    orcaPage
      .locator('[data-file-explorer-row]')
      .filter({ has: orcaPage.getByText(name, { exact: true }) })
  await row(filename).click()
  const token = orcaPage
    .locator('.monaco-editor .view-lines')
    .getByText('sharedToken', { exact: true })
    .last()
  await token.dblclick()
  await expect
    .poll(() =>
      orcaPage.evaluate(
        () => window.__monacoEditorE2E?.snapshot().selection?.selectionStartLineNumber
      )
    )
    .toBe(4)
  await token.click({ button: 'right' })
  const command = orcaPage.getByRole('menuitem', { name: 'Choose note…', exact: true })
  const dialog = orcaPage.getByRole('dialog', { name: 'Choose note…' })
  // Monaco briefly ignores mouse-up after opening its menu to prevent the opening press taking an action.
  await expect(async () => {
    if (await command.isVisible()) {
      await command.click()
    }
    await expect(dialog).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 10_000 })
  await dialog.getByLabel('Project Markdown file').fill('code-quote.md')
  await dialog.getByRole('button', { name: 'Save selection' }).click()
  await expect.poll(() => readFile(notePath, 'utf8').catch(() => '')).toContain('> sharedToken')
  await row('code-quote.md').click()
  await orcaPage.evaluate(() => {
    const state = window.__store!.getState()
    const source = state.openFiles.find((file) => file.relativePath === 'twice.ts')
    if (source) {
      state.closeFile(source.id)
    }
  })
  const citation = orcaPage.locator('a[href^="ostair://source/"]').filter({ hasText: 'twice.ts:4' })
  await citation.click({ modifiers: ['ControlOrMeta'] })
  const cursorLine = () =>
    orcaPage.evaluate(() => window.__monacoEditorE2E?.snapshot().selection?.positionLineNumber)
  await expect.poll(cursorLine).toBe(4)

  // Changing the first line leaves both matches. Revisiting the quote must leave the user's caret there.
  await orcaPage
    .locator('.monaco-editor .view-lines')
    .getByText('// first', { exact: true })
    .click()
  await orcaPage.keyboard.insertText('edit')
  await expect.poll(cursorLine).toBe(1)
  await row('code-quote.md').click()
  const settled = orcaPage.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const unsubscribe = window.__store!.subscribe((next, previous) => {
          if (
            previous.pendingEditorReveal?.filePath.endsWith('/twice.ts') &&
            !next.pendingEditorReveal
          ) {
            unsubscribe()
            resolve()
          }
        })
      })
  )
  await citation.click({ modifiers: ['ControlOrMeta'] })
  await settled
  expect(await cursorLine()).toBe(1)
})

test('@golden adds a file excerpt to an unsent chat draft in another checkout of the project', async ({
  orcaPage,
  testRepoPath,
  registerPostElectronShutdownCleanup
}, testInfo) => {
  const fixture = createGoldenWorktree(testRepoPath, 'stair-quote')
  registerPostElectronShutdownCleanup(async () => cleanupGoldenWorktree(testRepoPath, fixture))
  const text = 'An excerpt from a sibling checkout'
  await writeFile(path.join(fixture.worktreePath, 'sibling.md'), text)
  await waitForSessionReady(orcaPage)
  await activateGoldenWorktree(orcaPage, testRepoPath, testRepoPath)
  const stub = path.join(process.cwd(), 'tests/e2e/fixtures/structured-claude-stub.cjs')
  const command = [process.execPath, stub, testInfo.outputPath('launches.jsonl')]
    .map((v) => JSON.stringify(v))
    .join(' ')
  await orcaPage.evaluate(
    async (cli) =>
      window.__store!.getState().updateSettings({
        nativeChatProviders: { claude: true },
        defaultTuiAgent: 'claude',
        agentCmdOverrides: { claude: cli }
      }),
    command
  )
  await orcaPage.getByRole('button', { name: 'New tab', exact: true }).click({ force: true })
  await orcaPage
    .getByRole('menuitem', { name: /^Claude/i })
    .first()
    .click({ force: true })
  const composer = orcaPage
    .locator('[data-structured-agent-session-overlay-tab-id] [contenteditable="true"]')
    .first()
  await composer.fill('Already in this draft')
  await activateGoldenWorktree(orcaPage, testRepoPath, fixture.worktreePath)
  await orcaPage.evaluate(() => {
    const state = window.__store!.getState()
    state.setRightSidebarTab('source-control')
    state.setRightSidebarOpen(true)
  })
  await orcaPage.getByRole('button', { name: 'Explorer' }).click()
  await orcaPage
    .locator('[data-file-explorer-row]')
    .filter({ has: orcaPage.getByText('sibling.md', { exact: true }) })
    .click()
  await orcaPage
    .locator('.rich-markdown-editor')
    .getByText(text, { exact: true })
    .evaluate((node) => {
      const range = document.createRange()
      range.selectNodeContents(node)
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }))
    })
  await orcaPage.getByRole('button', { name: 'Add to chat', exact: true }).click()
  const submenu = orcaPage.locator('[role="menuitem"][aria-haspopup="menu"]').last()
  await submenu.hover()
  await submenu.press('ArrowRight')
  await orcaPage
    .locator('[role="menu"][data-state="open"]')
    .last()
    .getByRole('menuitem')
    .first()
    .click()
  await expect(composer).toContainText(text)
  await expect(composer).toContainText('Already in this draft')
})
