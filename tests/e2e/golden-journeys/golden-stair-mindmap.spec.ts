import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'
import {
  activateGoldenWorktree,
  cleanupGoldenWorktree,
  createGoldenWorktree
} from './golden-source-control'

const execute = promisify(execFile)

test('a mind map opened from the workspace keeps an Anki image through save and re-open @golden', async ({
  electronApp,
  orcaPage,
  testRepoPath,
  registerPostElectronShutdownCleanup
}) => {
  const fixture = createGoldenWorktree(testRepoPath, 'mindmap')
  registerPostElectronShutdownCleanup(async () => cleanupGoldenWorktree(testRepoPath, fixture))
  await waitForSessionReady(orcaPage)
  await activateGoldenWorktree(orcaPage, testRepoPath, fixture.worktreePath)
  const profile = await electronApp.evaluate(({ app }) => app.getPath('userData'))
  const file = 'stair.drawnix'
  const cliAt =
    (worktreePath: string) =>
    async (action: string, ...args: string[]) => {
      const result = await execute(
        process.execPath,
        [
          path.resolve('out/cli/index.js'),
          'file',
          action,
          file,
          '--worktree',
          `path:${worktreePath}`,
          '--environment',
          'local',
          '--json',
          ...args
        ],
        { cwd: worktreePath, env: { ...process.env, ORCA_USER_DATA_PATH: profile } }
      ).catch((error: Error & { stdout?: string }) => {
        throw new Error(error.stdout?.trim() || error.message)
      })
      return JSON.parse(result.stdout).result
    }
  const cli = cliAt(fixture.worktreePath)
  const first = await cli('mindmap-create', '--markdown', '# Study\n- Chapter')
  const nodeId = first.roots[0].id
  const updated = await cli(
    'mindmap-update',
    '--revision',
    first.revision,
    '--operations',
    JSON.stringify([{ type: 'set_note', nodeId, note: 'Agent note' }])
  )
  expect(updated.revision).not.toBe(first.revision)
  const read = await cli('mindmap-read')
  expect(read.roots[0].note).toBe('Agent note')
  await expect(
    cli(
      'mindmap-update',
      '--revision',
      first.revision,
      '--operations',
      JSON.stringify([{ type: 'set_topic', nodeId, topic: 'Stale' }])
    )
  ).rejects.toThrow()

  await orcaPage.evaluate(() => {
    const state = window.__store?.getState()
    state?.setRightSidebarTab('explorer')
    state?.setRightSidebarOpen(true)
  })
  const row = orcaPage
    .locator('[data-orca-explorer-shell] [data-file-explorer-row]')
    .filter({ has: orcaPage.getByText(file, { exact: true }) })
  await row.click()
  const canvas = orcaPage.locator('.drawnix')
  const topic = canvas.getByText('Study', { exact: true }).first()
  await topic.click()
  await canvas
    .getByRole('toolbar', { name: /Study/ })
    .getByRole('button', { name: /Anki/i })
    .click()
  const cards = canvas.getByRole('complementary', { name: /Anki/i })
  await cards.getByRole('button', { name: /新增卡片|new card|add card/i }).click()
  await cards.locator('textarea').first().fill('Remember this paragraph')
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGP4kOAARwzEcQCVUhkBDk6tKAAAAABJRU5ErkJggg==',
    'base64'
  )
  await cards
    .getByTestId('drawnix-anki-image-input')
    .setInputFiles({ name: 'paragraph.png', mimeType: 'image/png', buffer: png })
  await orcaPage.keyboard.press('ControlOrMeta+S')
  const savedCards = async () =>
    JSON.parse(await readFile(path.join(fixture.worktreePath, file), 'utf8')).elements[0].ankiCards
  await expect
    .poll(async () => (await savedCards())?.[0]?.frontImages?.[0]?.url)
    .toMatch(/^data:image\/(png|jpeg|webp);base64,/)
  expect((await savedCards())[0].front).toBe('Remember this paragraph')
  const tab = orcaPage.locator('[data-tab-id]').filter({ hasText: file }).last()
  await tab.getByRole('button', { name: 'Close tab' }).click()
  await expect(canvas).toHaveCount(0)
  await row.click()
  await topic.click()
  await canvas
    .getByRole('toolbar', { name: /Study/ })
    .getByRole('button', { name: /Anki/i })
    .click()
  await expect(cards.getByRole('img').first()).toBeVisible()

  // Keep an accepted image pending while a different editor replaces this tab.
  await orcaPage.evaluate(() => {
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = async function () {
      if (this.name === 'pending.png') {
        document.body.dataset.pendingCardImage = 'true'
        await new Promise<void>((resolve) =>
          window.addEventListener('release-card-image', () => resolve(), { once: true })
        )
        File.prototype.arrayBuffer = read
      }
      return read.call(this)
    }
  })
  await cards.getByTestId('drawnix-anki-image-input').setInputFiles({
    name: 'pending.png',
    mimeType: 'image/png',
    buffer: png
  })
  await expect(orcaPage.locator('body')).toHaveAttribute('data-pending-card-image', 'true')
  const otherFile = orcaPage
    .locator('[data-file-explorer-row]')
    .filter({ has: orcaPage.getByText('README.md', { exact: true }) })
  await otherFile.click()
  await expect(canvas).toHaveCount(0)
  expect(
    await orcaPage.evaluate(
      (name) => window.__store?.getState().openFiles.some((open) => open.relativePath === name),
      file
    )
  ).toBe(true)
  await orcaPage.evaluate(() => window.dispatchEvent(new Event('release-card-image')))
  await row.click()
  await topic.click()
  await canvas
    .getByRole('toolbar', { name: /Study/ })
    .getByRole('button', { name: /Anki/i })
    .click()
  await expect(cards.locator('.drawnix-anki-image-preview img')).toHaveCount(2)
  await orcaPage.keyboard.press('ControlOrMeta+S')
  await expect.poll(async () => (await savedCards())[0].frontImages.length).toBe(2)

  await row.click({ button: 'right' })
  await orcaPage.getByRole('menuitem', { name: 'New Mind Map' }).click()
  const name = orcaPage.getByRole('textbox', { name: 'New Mind Map' })
  await name.fill('Blank')
  await name.press('Enter')
  await expect
    .poll(async () => {
      const text = await readFile(path.join(fixture.worktreePath, 'Blank.drawnix'), 'utf8').catch(
        () => 'null'
      )
      return JSON.parse(text)?.elements
    })
    .toEqual([])

  // The same portable link from a feature checkout names the primary file on that checkout's host.
  await cliAt(testRepoPath)('mindmap-create', '--markdown', '# Primary map')
  const relativeNote = 'sources.md'
  const notePath = path.join(fixture.worktreePath, relativeNote)
  const url = 'ostair://mindmap?repository=example.org%2Fstudy&project=&file=stair.drawnix'
  await writeFile(notePath, `[Open primary map](${url})`)
  await orcaPage.evaluate(
    ({ notePath, relativeNote }) => {
      const store = window.__store!
      const state = store.getState()
      const local = state.repos.find((repo) => repo.id === state.activeRepoId)!
      const gitRemoteIdentity = {
        canonicalKey: 'example.org/study',
        remoteName: 'origin',
        remoteUrl: 'https://example.org/study.git'
      }
      // This renderer catalog fixture makes a second host advertise the same repository identity.
      store.setState({
        repos: [
          {
            ...local,
            id: 'second-host',
            path: '/other-host/study',
            executionHostId: 'runtime:second-host',
            gitRemoteIdentity
          },
          ...state.repos.map((repo) => (repo === local ? { ...repo, gitRemoteIdentity } : repo))
        ]
      })
      state.openMarkdownPreview({
        filePath: notePath,
        relativePath: relativeNote,
        worktreeId: state.activeWorktreeId!,
        language: 'markdown',
        runtimeEnvironmentId: null
      })
    },
    { notePath, relativeNote }
  )
  await orcaPage.getByRole('link', { name: 'Open primary map' }).click()
  await expect(canvas.getByText('Primary map', { exact: true }).first()).toBeVisible()
  await expect(canvas.getByText('Study', { exact: true })).toHaveCount(0)
})
