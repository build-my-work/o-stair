import { resolve } from 'node:path'
import { writeFile, readFile, mkdir } from 'node:fs/promises'
import { expect, type Locator } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { getBrowserTabs, waitForSessionReady } from '../desktop/renderer-probes/store'

test.use({ orcaAppExtraArgs: ['--host-resolver-rules=MAP o-stair-fixture.notion.site 127.0.0.1'] })

async function selectPassage(paragraph: Locator) {
  await paragraph.evaluate((node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }))
  })
}

test('@golden saves a selection to a Notion child page and retains the default after reload', async ({
  orcaPage
}, testInfo) => {
  const link = 'https://o-stair-fixture.notion.site/Reading-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  await waitForSessionReady(orcaPage)
  await orcaPage.evaluate(() => {
    window.__store?.getState().openModal('add-repo', {
      entryRequest: { kind: 'create', id: 1, hostId: 'local' }
    })
  })
  const dialog = orcaPage.getByRole('dialog', { name: 'Create a new project' })
  await dialog.getByLabel('Name', { exact: true }).fill(link)
  await expect(dialog.getByText(/Notion project folder in/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click()
  await expect(dialog).toBeHidden()
  const readProject = () =>
    orcaPage.evaluate(async (url) => {
      const project = (await window.api.projects.list()).find(
        (entry) => entry.stairNotion?.url === url
      )
      return project && { name: project.displayName, kind: project.kind }
    }, link)
  await expect.poll(readProject).toEqual({ name: 'Reading-aaaaaaaa', kind: 'folder' })
  const active = await orcaPage.evaluate(() => window.__store?.getState().activeWorktreeId)
  expect(active).toBeTruthy()
  await expect
    .poll(async () => (await getBrowserTabs(orcaPage, active!)).map((tab) => tab.url))
    .toContain(link)
  const trace = testInfo.outputPath('notion-writes.jsonl')
  const cli = [
    process.execPath,
    resolve('tests/e2e/fixtures/stair-notion-app-server.cjs'),
    `--trace-writes=${trace}`
  ]
    .map((value) => JSON.stringify(value))
    .join(' ')
  const saved = await orcaPage.evaluate(
    async ({ url, command }) => {
      await window.__store!.getState().updateSettings({ agentCmdOverrides: { codex: command } })
      const project = (await window.api.projects.list()).find(
        (entry) => entry.stairNotion?.url === url
      )
      if (!project) {
        throw new Error('Missing bound fixture project')
      }
      const params = { projectId: project.id, rootId: 'a'.repeat(32) }
      const login = await window.api.runtime.call({ method: 'project.notionSignIn', params })
      const repo = window
        .__store!.getState()
        .repos.find((item) => item.displayName === project.displayName)
      if (!repo) {
        throw new Error('Missing folder fixture')
      }
      return { login, folder: repo.path }
    },
    { url: link, command: cli }
  )
  expect(saved.login).toMatchObject({
    ok: true,
    result: { url: 'https://example.invalid/notion-sign-in' }
  })
  const passage = 'Keep this passage in my Notion chapter.'
  await mkdir(resolve(saved.folder, 'chapters'))
  const file = resolve(saved.folder, 'chapters/reading.md')
  await writeFile(file, `# Reading\n\n${passage}\n`)
  await orcaPage.evaluate(
    ({ filePath, worktreeId }) => {
      window.__store!.getState().openFile({
        filePath,
        worktreeId,
        relativePath: 'chapters/reading.md',
        language: 'markdown',
        mode: 'edit'
      })
    },
    { filePath: file, worktreeId: active! }
  )
  const paragraph = orcaPage.locator('.rich-markdown-editor').getByText(passage, { exact: true })
  await selectPassage(paragraph)
  await orcaPage.getByRole('button', { name: 'Choose page', exact: true }).click()
  const picker = orcaPage.getByRole('dialog', { name: 'Notion note' })
  await picker.getByRole('button', { name: 'Chapter notes' }).click()
  await picker.getByRole('checkbox', { name: 'Use as the project’s default note' }).check()
  await picker.getByRole('button', { name: 'Save excerpt' }).click()
  await expect(picker.getByRole('status')).toContainText('Saved to Book notes')
  const writes = (await readFile(trace, 'utf8')).trim().split('\n')
  expect(writes).toHaveLength(1)
  expect(writes[0]).toContain(passage)
  expect(writes[0]).toContain('b'.repeat(32))
  expect(writes[0]).toContain('chapters/reading.md')
  expect(writes[0]).toContain('ostair://source/')
  await orcaPage.reload()
  await waitForSessionReady(orcaPage)
  await expect.poll(readProject).toEqual({ name: 'Reading-aaaaaaaa', kind: 'folder' })
  await expect
    .poll(() =>
      orcaPage.evaluate(
        async (url) =>
          (await window.api.projects.list()).find((project) => project.stairNotion?.url === url)
            ?.stairNotion?.defaultNote?.path,
        link
      )
    )
    .toEqual(['b'.repeat(32)])
})
