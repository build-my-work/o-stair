// Local JSON-RPC fixture for the configured Codex account and its official Notion integration.
const { createInterface } = require('node:readline')
const { appendFileSync } = require('node:fs')
const writesFile = process.argv
  .find((arg) => arg.startsWith('--trace-writes='))
  ?.slice('--trace-writes='.length)
let authorized = false
const calls = []
const page = (id) => `https://www.notion.so/${id.repeat(32)}`
createInterface({ input: process.stdin }).on('line', (text) => {
  const { id, method, params } = JSON.parse(text)
  if (id === undefined) {
    return
  }
  calls.push({ method, params })
  let result
  switch (method) {
    case 'initialize':
      result = { userAgent: 'fixture' }
      break
    case 'config/read':
      result = {
        config: {
          mcp_servers: {
            docs: { url: 'https://example.com/mcp' },
            notionWork: { url: 'https://mcp.notion.com/mcp' }
          }
        }
      }
      break
    case 'mcpServerStatus/list':
      result = {
        data: [
          {
            name: 'notionWork',
            httpOrigin: 'https://mcp.notion.com',
            authStatus: authorized ? 'oAuth' : 'notLoggedIn',
            runtimeStatus: authorized ? 'connected' : 'authenticationRequired'
          }
        ]
      }
      break
    case 'mcpServer/oauth/login':
      authorized = true
      result = { authorizationUrl: 'https://example.invalid/notion-sign-in' }
      break
    case 'thread/start':
      result = { thread: { id: 'note-thread' } }
      break
    case 'mcpServer/tool/call': {
      if (
        writesFile &&
        (params.tool === 'notion-update-page' || params.tool === 'notion-create-pages')
      ) {
        appendFileSync(writesFile, `${JSON.stringify(params)}\n`)
      }
      if (params.tool === 'notion-fetch') {
        const url = params.arguments.id
        const child = url.endsWith('a'.repeat(32))
          ? `<page url="${page('b')}">Chapter notes</page>
`
          : ''
        result = {
          content: [
            {
              text: JSON.stringify({
                metadata: { type: 'page' },
                title: 'Book notes',
                url,
                text: `\n<content>\n${child}</content>`
              })
            }
          ]
        }
      } else if (params.tool === 'notion-create-pages') {
        result = { structuredContent: { pages: [{ url: page('c') }] } }
      } else if (params.tool === 'notion-update-page') {
        result = { content: [{ text: 'Updated' }] }
      } else {
        result = { isError: true, content: [] }
      }
      break
    }
    case 'test/calls':
      result = calls.slice(0, -1)
      break
    default:
      process.stdout.write(`${JSON.stringify({ id, error: { code: -32601, message: method } })}\n`)
      return
  }
  process.stdout.write(`${JSON.stringify({ id, result })}\n`)
})
