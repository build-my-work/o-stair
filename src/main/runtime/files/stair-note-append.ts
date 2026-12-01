import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { runSerializedLocalFileWrite } from '../../filesystem/local-file-io/local-disk-write-precondition'
import { isConfirmedFileNotFoundError } from '../../../shared/file-write/file-write-disk-precondition'

const limit = 1024 * 1024
const refusal = 'Choose a Markdown file inside the project.'
const changed = 'The note changed on disk. Try saving the selection again.'

export async function appendWorkspaceNote(
  root: string,
  relativePath: string,
  markdown: string,
  id: string,
  create: boolean
): Promise<void> {
  if (
    !/\.(md|markdown)$/i.test(relativePath) ||
    /[\\:]/u.test(relativePath) ||
    Array.from(relativePath).some((char) => char.charCodeAt(0) < 32) ||
    relativePath.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    throw new Error(refusal)
  }
  const realRoot = await realpath(root)
  const requested = join(realRoot, relativePath)
  const parent = await realpath(dirname(requested))
  const fromRoot = relative(realRoot, parent)
  if (isAbsolute(fromRoot) || fromRoot === '..' || fromRoot.startsWith(`..${sep}`)) {
    throw new Error(refusal)
  }
  const destination = join(parent, basename(requested))
  await runSerializedLocalFileWrite(
    destination,
    async () => {
      // Append through the open handle to preserve the original bytes, including a UTF-8 BOM.
      const existing = await lstat(destination).catch((error: unknown) => {
        if (isConfirmedFileNotFoundError(error) && create) {
          return null
        }
        throw error
      })
      if (existing && (!existing.isFile() || existing.nlink !== 1)) {
        throw new Error(refusal)
      }
      const flags =
        constants.O_RDWR |
        constants.O_APPEND |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0)
      const handle = await open(
        destination,
        flags | (existing ? 0 : constants.O_CREAT | constants.O_EXCL),
        0o600
      )
      try {
        const stat = await handle.stat({ bigint: true })
        if (!stat.isFile() || stat.nlink !== 1n || (await realpath(destination)) !== destination) {
          throw new Error(refusal)
        }
        if (stat.size > BigInt(limit)) {
          throw new Error('The note exceeds the 1 MiB limit.')
        }
        const bytes = Buffer.alloc(Number(stat.size))
        let read = 0
        while (read < bytes.length) {
          const result = await handle.read(bytes, read, bytes.length - read, read)
          if (!result.bytesRead) {
            throw new Error(changed)
          }
          read += result.bytesRead
        }
        const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        if (content.includes('\u0000')) {
          throw new Error(refusal)
        }
        const marker = `<!-- stair-note:${id} -->`
        if (content.split(/\r?\n/).includes(marker)) {
          return
        }
        const nl = content.includes('\r\n') ? '\r\n' : '\n'
        const gap = !content || content.endsWith(nl + nl) ? '' : content.endsWith(nl) ? nl : nl + nl
        const addition = Buffer.from(gap + markdown.replace(/\r?\n/g, nl) + nl + nl + marker + nl)
        if (bytes.length + addition.length > limit) {
          throw new Error('The note exceeds the 1 MiB limit.')
        }
        const live = await lstat(destination, { bigint: true })
        if (
          live.ino !== stat.ino ||
          live.dev !== stat.dev ||
          live.ctimeNs !== stat.ctimeNs ||
          (await realpath(parent)) !== parent
        ) {
          throw new Error(changed)
        }
        await handle.writeFile(addition)
      } finally {
        await handle.close()
      }
    },
    () => {
      throw new Error(changed)
    }
  )
}
