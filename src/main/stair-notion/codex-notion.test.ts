import { resolve } from 'node:path'
import { z } from 'zod'
import { expect, it } from 'vitest'
import { openCodexAppServerConnection } from '../codex/app-server/codex-app-server-connection'
import { beginNotionLogin, startNotionThread } from './codex-notion'
import { browseNotion, saveNotion } from './project-notion-notes'

it('signs in, browses and appends through a real app-server stdio connection without starting an agent turn', async () => {
  const rpc = await openCodexAppServerConnection({
    command: process.execPath,
    args: [resolve('tests/e2e/fixtures/stair-notion-app-server.cjs')]
  })
  try {
    await expect(startNotionThread(rpc, process.cwd())).rejects.toThrow('Sign in')
    await expect(beginNotionLogin(rpc)).resolves.toBe('https://example.invalid/notion-sign-in')
    const notion = await startNotionThread(rpc, process.cwd())
    const target = { projectId: 'book', rootId: 'a'.repeat(32), path: [] }
    const binding = { url: `https://www.notion.so/${target.rootId}` }
    const pages = await browseNotion(notion, binding, 'desktop', target)
    const child = pages.children[0]
    await saveNotion(
      notion,
      () => binding,
      () => true,
      { ...target, path: [child.id], markdown: '> Page 12', makeDefault: false }
    )
    const created = await saveNotion(
      notion,
      () => binding,
      () => true,
      {
        ...target,
        path: [child.id],
        markdown: '> New chapter',
        newTitle: 'New note',
        makeDefault: true
      }
    )
    expect(created).toMatchObject({
      page: { title: 'New note', id: 'c'.repeat(32) },
      defaultSaved: true
    })
    const calls = z
      .array(z.object({ method: z.string(), params: z.record(z.string(), z.unknown()) }))
      .parse(await rpc.request('test/calls'))
    expect(calls.find((c) => c.method === 'turn/start')).toBeUndefined()
    expect(
      calls
        .filter((c) => c.method === 'mcpServerStatus/list')
        .every((c) => c.params.serverName === 'notionWork')
    ).toBe(true)
    expect(calls.filter((c) => c.method === 'thread/start').map((c) => c.params)).toMatchObject([
      {
        ephemeral: true,
        sandbox: 'read-only',
        approvalPolicy: 'never',
        config: { 'mcp_servers.docs.enabled': false }
      }
    ])
    expect(
      calls.filter((c) => c.params.tool === 'notion-update-page').map((c) => c.params)
    ).toEqual([
      {
        server: 'notionWork',
        threadId: 'note-thread',
        tool: 'notion-update-page',
        arguments: {
          page_id: child.id,
          command: 'insert_content',
          position: { type: 'end' },
          content: '> Page 12'
        }
      }
    ])
  } finally {
    await rpc.close()
  }
})
