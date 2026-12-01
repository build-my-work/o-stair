import { execFile } from 'node:child_process'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'

const exec = promisify(execFile)

test('register, create and read Notion projects with the agent CLI @golden', async ({
  electronApp,
  orcaPage,
  testRepoPath,
  registerPostElectronShutdownCleanup
}) => {
  await waitForSessionReady(orcaPage)
  const profile = await electronApp.evaluate(({ app }) => app.getPath('userData'))
  const parent = await mkdtemp(join(tmpdir(), 'stair-cli-notion-'))
  registerPostElectronShutdownCleanup(() => rm(parent, { recursive: true, force: true }))
  const folder = join(parent, 'Notes')
  const page = 'https://www.notion.so/Reading-123456781234123412341234567890ab'
  const other = 'https://www.notion.so/Project-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  const cli = async (...args: string[]) => {
    const { stdout } = await exec(
      process.execPath,
      [resolve('out/cli/index.js'), ...args, '--environment', 'local', '--json'],
      { cwd: parent, env: { ...process.env, ORCA_USER_DATA_PATH: profile } }
    ).catch((error: Error & { stdout?: string }) => {
      throw new Error(error.stdout?.trim() || error.message)
    })
    return JSON.parse(stdout).result
  }
  await expect(
    cli(
      'repo',
      'add',
      '--path',
      folder,
      '--create-folder',
      '--notion-page',
      'https://example.com/no'
    )
  ).rejects.toThrow(/valid Notion page URL/)
  expect(await readdir(parent)).toEqual([])
  const addFolder = (url: string) =>
    cli('repo', 'add', '--path', folder, '--create-folder', '--notion-page', url)
  const created = await addFolder(`${page}/?source=copy_link#selection`)
  expect(created).toMatchObject({ repo: { kind: 'folder' }, notionPageUrl: page })
  expect(await readdir(folder)).toEqual([])
  expect((await addFolder(page)).repo.id).toBe(created.repo.id)
  await expect(addFolder(other)).rejects.toThrow(/already bound to a different Notion page/)
  expect(await cli('repo', 'show', '--repo', `id:${created.repo.id}`)).toMatchObject({
    notionPageUrl: page
  })
  const registered = await cli(
    'repo',
    'add',
    '--path',
    testRepoPath,
    '--notion-page',
    `${other}?source=copy`
  )
  expect(registered.notionPageUrl).toBe(other)
  const projects = (await cli('project', 'list')).projects
  expect(projects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: 'folder', stairNotion: { url: page } }),
      expect.objectContaining({ stairNotion: { url: other } })
    ])
  )
})
