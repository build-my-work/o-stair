import {
  captureRuntimeFileMutationExpectation,
  type RuntimeFileMutationExpectation
} from './file-mutation-expectation'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import { createBoard, withHistory } from '@plait/core'
import {
  createMindmapDocument,
  applyMindmapOperations,
  getMindmapOutline,
  parseDrawnixDocument,
  type MindmapOperation
} from '@ttsworld/drawnix/editor'
import { EMPTY_DRAWNIX, DRAWNIX_MAX_BYTES } from '../../../shared/stair/mindmap/drawnix-format'
import { getDiskBaselineSignature } from '../../../shared/file-write/disk-baseline-signature'
import { missingOrIdenticalPrecondition } from '../../../shared/file-write/file-write-disk-precondition'
import type { OrcaRuntimeService } from '../orca-runtime'

type FileHost = Pick<OrcaRuntimeService, 'readFileExplorerChunk' | 'writeFileExplorerFile'> & {
  resolveRuntimeFileTarget(selector: string): Promise<{ executionHostId: ExecutionHostId }>
}
type BoardTarget = { worktree: string; relativePath: string }

async function readBoard(host: FileHost, { worktree, relativePath }: BoardTarget): Promise<string> {
  const chunks: Buffer[] = []
  let offset = 0
  for (;;) {
    const result = await host.readFileExplorerChunk(worktree, relativePath, offset, 512 * 1024)
    const bytes = Buffer.from(result.contentBase64, 'base64')
    offset += bytes.length
    if (offset > DRAWNIX_MAX_BYTES) {
      throw new Error('The mind map exceeds the 8 MiB limit.')
    }
    chunks.push(bytes)
    if (result.eof) {
      return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
    }
    if (!bytes.length) {
      throw new Error('The mind map changed while reading.')
    }
  }
}

function describe(relativePath: string, content: string) {
  return {
    relativePath,
    revision: getDiskBaselineSignature(content),
    roots: getMindmapOutline(parseDrawnixDocument(content).elements),
    fileLink: `[Open mind map](<./${relativePath.split('/').map(encodeURIComponent).join('/')}>)`
  }
}

export async function readMindmap(host: FileHost, target: BoardTarget) {
  return describe(target.relativePath, await readBoard(host, target))
}

async function save(
  host: FileHost,
  target: BoardTarget,
  content: string,
  expectation: RuntimeFileMutationExpectation,
  revision?: string
) {
  if (Buffer.byteLength(content) > DRAWNIX_MAX_BYTES) {
    throw new Error('The mind map exceeds the 8 MiB limit.')
  }
  const result = describe(target.relativePath, content)
  const precondition = revision
    ? { expectedSignature: revision, requireLosslessUtf8: true }
    : missingOrIdenticalPrecondition(content)
  const written = await host.writeFileExplorerFile(
    target.worktree,
    target.relativePath,
    content,
    expectation.expectedSshConnectionGeneration,
    expectation.expectedSshTargetId,
    expectation.expectedExecutionHostId,
    precondition
  )
  if (!written.ok || (!revision && written.unchanged)) {
    throw new Error(
      revision
        ? 'The mind map changed on disk. Read it again before editing.'
        : 'A file already exists at this path.'
    )
  }
  return result
}

export async function createMindmap(host: FileHost, target: BoardTarget & { markdown?: string }) {
  const expectation = captureRuntimeFileMutationExpectation(
    (await host.resolveRuntimeFileTarget(target.worktree)).executionHostId
  )
  const text = target.markdown
    ? JSON.stringify(createMindmapDocument(target.markdown))
    : EMPTY_DRAWNIX
  return save(host, target, text, expectation)
}

export async function updateMindmap(
  host: FileHost,
  target: BoardTarget & { revision: string; operations: MindmapOperation[] }
) {
  const expectation = captureRuntimeFileMutationExpectation(
    (await host.resolveRuntimeFileTarget(target.worktree)).executionHostId
  )
  const text = await readBoard(host, target)
  if (getDiskBaselineSignature(text) !== target.revision) {
    throw new Error('The mind map changed on disk. Read it again before editing.')
  }
  const document = parseDrawnixDocument(text)
  const board = withHistory(createBoard(document.elements))
  applyMindmapOperations(board, target.operations)
  return save(
    host,
    target,
    JSON.stringify({ ...document, elements: board.children }),
    expectation,
    target.revision
  )
}
