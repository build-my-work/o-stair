import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { RuntimeClient } from '../../../src/cli/runtime/client'
import type { StairReaderState } from '../../../src/shared/stair/reader-state'
import JSZip from 'jszip'
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'
import {
  activateGoldenWorktree,
  cleanupGoldenWorktree,
  createGoldenWorktree
} from './golden-source-control'

function pdfWithText(passage: string): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [4 0 R 6 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ]
  for (const [index, label] of ['First PDF page.', passage].entries()) {
    const stream = `BT /F1 16 Tf 48 755 Td (${label}) Tj ET`
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    )
  }
  let text = '%PDF-1.4\n'
  const offsets = ['0000000000 65535 f ']
  for (const [index, object] of objects.entries()) {
    offsets.push(`${text.length.toString().padStart(10, '0')} 00000 n `)
    text += `${String(index + 1)} 0 obj\n${object}\nendobj\n`
  }
  const xref = text.length
  text += `xref\n0 ${offsets.length}\n${offsets.join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${
    xref
  }\n%%EOF`
  return Buffer.from(text, 'ascii')
}

async function epubWithText(passage: string): Promise<Buffer> {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip')
  zip.file(
    'META-INF/container.xml',
    '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
  )
  zip.file(
    'book.opf',
    '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Reading golden</dc:title><dc:identifier id="book">reader-golden</dc:identifier><dc:language>en</dc:language></metadata><manifest><item id="one" href="one.xhtml" media-type="application/xhtml+xml"/><item id="two" href="two.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>'
  )
  zip.file(
    'nav.xhtml',
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol><li><a href="one.xhtml">First chapter</a></li><li><a href="two.xhtml">Second chapter</a></li></ol></nav></body></html>'
  )
  for (const [name, body] of [
    ['one.xhtml', 'First chapter passage.'],
    ['two.xhtml', passage]
  ]) {
    zip.file(
      name,
      `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Reading golden</title></head><body><p>${
        body
      }</p></body></html>`
    )
  }
  return zip.generateAsync({ type: 'nodebuffer' })
}

test('@golden reads PDF and EPUB, restores saved passages and removes their highlights', async ({
  orcaPage,
  electronApp,
  testRepoPath,
  registerPostElectronShutdownCleanup
}) => {
  const profile = await electronApp.evaluate(({ app }) => app.getPath('userData'))
  const secondClient = new RuntimeClient(profile, 30_000, null, null)
  const fixture = createGoldenWorktree(testRepoPath, 'stair-reading')
  registerPostElectronShutdownCleanup(async () => cleanupGoldenWorktree(testRepoPath, fixture))
  const pdfText = 'Keep this passage from the PDF.'
  const epubText = 'Keep this passage from the second chapter.'
  writeFileSync(path.join(fixture.worktreePath, 'study.pdf'), pdfWithText(pdfText))
  writeFileSync(path.join(fixture.worktreePath, 'study.epub'), await epubWithText(epubText))
  await waitForSessionReady(orcaPage)
  await activateGoldenWorktree(orcaPage, testRepoPath, fixture.worktreePath)
  await orcaPage.evaluate(() => {
    const state = window.__store?.getState()
    state?.setRightSidebarTab('source-control')
    state?.setRightSidebarOpen(true)
  })
  await orcaPage.getByRole('button', { name: 'Explorer' }).click()
  const explorer = orcaPage.locator('[data-orca-explorer-shell]')
  for (const format of ['pdf', 'epub'] as const) {
    const file = `study.${format}`
    const passage = format === 'pdf' ? pdfText : epubText
    const row = explorer
      .locator('[data-file-explorer-row]')
      .filter({ has: orcaPage.getByText(file, { exact: true }) })
    await row.click()
    await (format === 'pdf'
      ? orcaPage
          .locator('.pdfViewer .page[data-page-number="2"]')
          .evaluate((node) => node.scrollIntoView({ block: 'start' }))
      : orcaPage
          .getByRole('combobox', { name: 'Contents' })
          .selectOption({ label: 'Second chapter' }))
    const passageNode =
      format === 'pdf'
        ? orcaPage.locator('.pdfViewer .textLayer span').filter({ hasText: passage }).first()
        : orcaPage
            .frameLocator('.epub-container .epub-view iframe')
            .getByText(passage, { exact: true })
    await expect(passageNode).toBeVisible({ timeout: 30_000 })
    await passageNode.evaluate((node) => {
      const doc = node.ownerDocument
      const range = doc.createRange()
      range.selectNodeContents(node)
      doc.getSelection()?.removeAllRanges()
      doc.getSelection()?.addRange(range)
    })
    await orcaPage.getByRole('button', { name: 'Highlight', exact: true }).click()
    await orcaPage.getByRole('button', { name: 'Add note', exact: true }).click()
    if (format === 'pdf') {
      await orcaPage.getByLabel('Project Markdown file').fill('stair-golden.md')
      await orcaPage.getByRole('button', { name: 'Save selection' }).click()
    }
    const targetNote = path.join(testRepoPath, 'stair-golden.md')
    await expect
      .poll(() => (existsSync(targetNote) ? readFileSync(targetNote, 'utf8') : ''))
      .toContain(passage)
    expect(existsSync(path.join(fixture.worktreePath, 'stair-golden.md'))).toBe(false)

    const marks = orcaPage.getByRole('button', { name: 'Highlights (1)' })
    await expect(marks).toBeVisible()
    const sourceId = [
      ...readFileSync(targetNote, 'utf8').matchAll(/ostair:\/\/source\/([a-f0-9-]+)/g)
    ].at(-1)?.[1]
    expect(sourceId).toBeTruthy()
    const book = await orcaPage.evaluate(
      ({ sourceId, file }) => {
        const raw = JSON.parse(localStorage.getItem(`stair.citation:${sourceId}`) ?? 'null')
        return {
          worktree: `id:${raw.worktreeId}`,
          relativePath: file,
          expectedExecutionHostId: 'local',
          revision: String(raw.source.locator.revision)
        }
      },
      { sourceId, file }
    )
    expect(book.revision).toBe(
      createHash('sha256')
        .update(readFileSync(path.join(fixture.worktreePath, file)))
        .digest('hex')
    )
    const readBook = async () =>
      (await secondClient.call<StairReaderState>('files.stairReaderRead', book)).result
    await expect
      .poll(async () => (await readBook()).progress)
      .toMatchObject(
        format === 'pdf'
          ? { kind: 'pdf', pageNumber: 2 }
          : { kind: 'epub', cfi: expect.stringContaining('/4!') }
      )
    const [saved] = (await readBook()).highlights
    expect(saved?.text).toBe(passage)
    if (!saved) {
      throw new Error('The second client could not read the highlight.')
    }
    const otherId = randomUUID()
    await secondClient.call('files.stairReaderUpdate', {
      ...book,
      change: { kind: 'highlight', highlight: { ...saved, id: otherId } }
    })
    await orcaPage.reload()
    await waitForSessionReady(orcaPage)
    await expect(orcaPage.getByRole('button', { name: 'Highlights (2)' })).toBeVisible()
    await secondClient.call('files.stairReaderUpdate', {
      ...book,
      change: { kind: 'remove', id: otherId }
    })
    await orcaPage.reload()
    await waitForSessionReady(orcaPage)
    await expect(marks).toBeVisible({ timeout: 30_000 })
    await expect(passageNode).toBeInViewport({ timeout: 20_000 })
    await (format === 'pdf'
      ? expect
          .poll(() =>
            orcaPage.evaluate(() =>
              [...CSS.highlights].some(
                ([name, highlight]) => name.startsWith('stair-pdf-') && highlight.size > 0
              )
            )
          )
          .toBe(true)
      : expect(orcaPage.locator('.epubjs-hl')).toHaveCount(1))
    await marks.click()
    await orcaPage.getByRole('button', { name: new RegExp(passage) }).click()
    await expect
      .poll(() =>
        passageNode.evaluate((node) => node.ownerDocument.getSelection()?.toString().trim())
      )
      .toBe(passage)
    await orcaPage.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(orcaPage.getByRole('button', { name: 'Highlights (0)' })).toBeVisible()
    await activateGoldenWorktree(orcaPage, testRepoPath, testRepoPath)
    await explorer
      .locator('[data-file-explorer-row]')
      .filter({ has: orcaPage.getByText('stair-golden.md', { exact: true }) })
      .click()
    const source = orcaPage.locator('a[href^="ostair://source/"]').filter({ hasText: file }).last()
    await expect(source).toBeVisible({ timeout: 20_000 })
    await source.click({ modifiers: ['ControlOrMeta'] })
    await expect
      .poll(() =>
        passageNode.evaluate((node) => node.ownerDocument.getSelection()?.toString().trim())
      )
      .toBe(passage)
  }
})
