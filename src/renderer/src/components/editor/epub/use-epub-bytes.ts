import { useEffect, useState } from 'react'
import { readRuntimeFileBytes } from '@/runtime/files/reads/runtime-paged-file-read'
import type { FileContent } from '../loading/editor-panel-content-types'

export function useEpubBytes(fileContent: FileContent) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let disposed = false
    setBytes(null)
    setError(null)
    const load = async (): Promise<Uint8Array> => {
      if (fileContent.byteSource) {
        const read = await readRuntimeFileBytes(fileContent.byteSource, 50 * 1024 * 1024)
        if (read.kind !== 'ok') {
          throw new Error(
            read.kind === 'too_large'
              ? 'This EPUB exceeds the 50 MB reading limit.'
              : 'This host cannot read the EPUB file.'
          )
        }
        return read.bytes
      }
      if (fileContent.content) {
        return Uint8Array.from(atob(fileContent.content.replace(/\s/g, '')), (character) =>
          character.charCodeAt(0)
        )
      }
      throw new Error('The EPUB file cannot be read from its source host.')
    }
    void load()
      .then((read) => {
        if (!disposed) {
          setBytes(read)
        }
      })
      .catch((cause: unknown) => {
        if (!disposed) {
          setError(cause instanceof Error ? cause.message : 'The EPUB could not be opened.')
        }
      })
    return () => {
      disposed = true
    }
  }, [fileContent, attempt])
  return { bytes, error, retry: () => setAttempt((value) => value + 1) }
}
