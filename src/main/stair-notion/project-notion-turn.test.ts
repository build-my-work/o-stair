import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { hostTestRestingOptionsRecord } from '../native-chat/agent-session-wire/host/testing/structured-agent-session-host-test-data.test-fixture'
import { structuredAgentSessionRideAlong } from '../native-chat/agent-session-wire/structured-agent-session-ride-along'
import { SqlAgentSessionJournal } from '../native-chat/agent-session-journal/journal-sql-store'
import {
  openTestAgentSessionDatabase,
  closeTestAgentSessionRecordStores
} from '../runtime/agent-session/records/agent-session-record-store-test-harness'
import type {
  AgentJournalMessageItem,
  AgentJournalSubmission
} from '../../shared/agent-session/journal/agent-session-journal-types'

it('delivers the bound project page with ordinary structured turns, preserving the journal text and commands', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'o-stair-notion-turn-'))
  try {
    const record = hostTestRestingOptionsRecord()
    const journal = await SqlAgentSessionJournal.open({
      database: await openTestAgentSessionDatabase(directory),
      identity: {
        sessionId: record.sessionId,
        workspaceId: record.location.workspaceId,
        hostId: 'local',
        agent: 'codex',
        providerHandle: null
      }
    })
    try {
      const url = `https://www.notion.so/${'a'.repeat(32)}`
      const projectNotionPage = vi.fn(() => url)
      const inbound: AgentJournalSubmission = {
        clientMessageId: 'user',
        fence: 1,
        payloadFingerprint: 'fp',
        dispatchState: 'pending',
        providerItemId: null,
        reason: null,
        submittedAt: 1,
        resolvedAt: null,
        source: { kind: 'user' }
      }
      const request = async (words: string, queued = false) => {
        const body: AgentJournalMessageItem = {
          kind: 'message',
          role: 'user',
          blocks: [{ type: 'text', text: words }]
        }
        const ride = structuredAgentSessionRideAlong(
          {
            sessionId: record.sessionId,
            journal,
            record: () => record,
            turnContext: { plan: async () => null, projectNotionPage }
          },
          queued ? { ...inbound, source: undefined, queuedMessageId: 'queued' } : inbound,
          body
        )
        await ride.claim(1, { kind: 'thread' })
        const sent = ride.outgoing(body)
        expect(body.blocks).toEqual([{ type: 'text', text: words }])
        return sent.blocks
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join('\n\n')
      }
      const expected = `Review notes\n\n<project_notion_page>${url}</project_notion_page>`
      expect(await request('Review notes')).toBe(expected)
      expect(await request('Review notes', true)).toBe(expected)
      expect(await request('/compact')).toBe('/compact')
      expect(await request('')).toBe('')
      expect(projectNotionPage).toHaveBeenCalledTimes(2)
      expect(projectNotionPage).toHaveBeenCalledWith(record.location)
    } finally {
      await journal.close()
    }
  } finally {
    await closeTestAgentSessionRecordStores()
    await rm(directory, { recursive: true, force: true })
  }
})
