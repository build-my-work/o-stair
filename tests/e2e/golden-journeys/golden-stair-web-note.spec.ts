import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import path from 'node:path'
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'
import { activateGoldenWorktree } from './golden-source-control'

async function startSite(server: Server): Promise<string> {
  await new Promise<void>((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve)
  )
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Missing fixture port')
  }
  return `http://127.0.0.1:${address.port}`
}

for (const crossOrigin of [false, true]) {
  const title = crossOrigin
    ? 'quotes only selected text from a cross-origin iframe'
    : 'quotes the second matching passage from a browser iframe into a note'
  test(`@golden ${title}`, async ({ orcaPage, electronApp, testRepoPath }) => {
    const passage = 'A second chapter inside a frame.'
    const chapter = `<p>First preface <em>${passage}</em> first ending.</p>
      <p>Second preface <em>${passage}</em> second ending.</p>`
    const child = createServer((_req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(chapter)
    })
    const childOrigin = await startSite(child)
    const site = createServer((req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(
        req.url?.startsWith('/chapter')
          ? chapter
          : `<iframe src="${crossOrigin ? childOrigin : ''}/chapter#original" style="width:700px;height:240px"></iframe>`
      )
    })
    try {
      const origin = await startSite(site)
      await waitForSessionReady(orcaPage)
      await activateGoldenWorktree(orcaPage, testRepoPath, testRepoPath)
      await orcaPage.evaluate((url) => {
        const state = window.__store!.getState()
        state.createBrowserTab(state.activeWorktreeId!, url, { activate: true })
      }, `${origin}/book`)
      await expect
        .poll(
          () =>
            electronApp.evaluate(
              ({ webContents }, url) =>
                webContents
                  .getAllWebContents()
                  .find((w) => w.getURL() === url)
                  ?.mainFrame.frames.filter((frame) => frame.url.endsWith('/chapter#original'))
                  .length ?? 0,
              `${origin}/book`
            ),
          { timeout: 25_000 }
        )
        .toBeGreaterThan(0)
      await electronApp.evaluate(async ({ webContents }, url) => {
        const guest = webContents.getAllWebContents().find((w) => w.getURL() === url)!
        const child = guest.mainFrame.frames.find((frame) =>
          frame.url.endsWith('/chapter#original')
        )!
        const point = await child.executeJavaScript(`(() => {
        window.focus()
        const text = document.querySelectorAll('em')[1].firstChild
        const range = document.createRange()
        range.setStart(text, 0)
        range.setEnd(text, text.length)
        document.getSelection().removeAllRanges()
        document.getSelection().addRange(range)
        const rect = range.getBoundingClientRect()
        return { x: rect.left + 4, y: rect.top + rect.height / 2 }
      })()`)
        const offset = await guest.executeJavaScript(`(() => {
        const frame = document.querySelector('iframe')
        const rect = frame.getBoundingClientRect()
        return { x: rect.left + frame.clientLeft, y: rect.top + frame.clientTop }
      })()`)
        if (
          !point ||
          typeof point !== 'object' ||
          !('x' in point) ||
          !('y' in point) ||
          typeof point.x !== 'number' ||
          typeof point.y !== 'number'
        ) {
          throw new Error('The selected passage has no frame coordinates')
        }
        const target = { x: Math.round(point.x + offset.x), y: Math.round(point.y + offset.y) }
        guest.sendInputEvent({ type: 'mouseDown', button: 'right', clickCount: 1, ...target })
        guest.sendInputEvent({ type: 'mouseUp', button: 'right', clickCount: 1, ...target })
      }, `${origin}/book`)
      await orcaPage.getByRole('menuitem', { name: 'Add note', exact: true }).click()
      const dialog = orcaPage.getByRole('dialog', { name: 'Choose note…' })
      await dialog.getByLabel('Project Markdown file').fill('web-reading.md')
      await dialog.getByRole('button', { name: 'Save selection' }).click()
      const note = path.join(testRepoPath, 'web-reading.md')
      const term = encodeURIComponent(passage)
      const fragment = crossOrigin ? term : `Second%20preface-,${term},-second%20ending.`
      await expect
        .poll(() => readFile(note, 'utf8').catch(() => ''), { timeout: 15_000 })
        .toContain(`${crossOrigin ? childOrigin : origin}/chapter#original:~:text=${fragment}>`)
      expect(await readFile(note, 'utf8')).toContain(`> ${passage}`)
    } finally {
      await Promise.all(
        [child, site].map((server) => {
          server.closeAllConnections()
          return new Promise<void>((resolve) => server.close(() => resolve()))
        })
      )
    }
  })
}
