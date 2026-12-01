import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { openCodexAppServerConnection } from '../codex/app-server/codex-app-server-connection'
import type { CodexAppServerConnection } from '../codex/app-server/codex-app-server-connection-types'
import { codexStructuredLaunchArgs } from '../codex/structured/launch/codex-structured-launch-args'
import { structuredAgentConfiguredArgs } from '../native-chat/agent-launch/structured-agent-configured-args'
import { resolveCodexCommandAsync } from '../codex-cli/command'
import { resolveExecutableCommandAsync } from '../../shared/shell/command-resolution/node-cli-command-async-resolution'
import {
  expandHomeArgs,
  isSpawnableCommand
} from '../../shared/shell/command-resolution/node-cli-command-resolution'
import { structuredAgentCommandPlan } from '../../shared/agent-launch/startup/tui-agent-launch-command-override'
import { prepareLocalCodexAgentEnv } from '../text-generation/execution/commit-message-agent-environment'
import { resolveHiddenProbeCwdAsync } from '../lib/hidden-probe-cwd'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { NotionConnection } from './project-notion-notes'

const officialOrigin = 'https://mcp.notion.com'
const Config = lazyZodSchema(() =>
  z.object({
    config: z.object({ mcp_servers: z.record(z.string(), z.unknown()).optional() })
  })
)
const Server = lazyZodSchema(() => z.object({ url: z.string(), enabled: z.boolean().optional() }))
const Status = lazyZodSchema(() =>
  z.object({
    data: z.array(
      z.object({
        name: z.string(),
        httpOrigin: z.string().nullish(),
        runtimeStatus: z.string().nullish(),
        authStatus: z.string().nullish()
      })
    ),
    nextCursor: z.string().nullish()
  })
)
const Started = lazyZodSchema(() => z.object({ thread: z.object({ id: z.string().min(1) }) }))
const Login = lazyZodSchema(() => z.object({ authorizationUrl: z.string().url() }))
type Session = { rpc: CodexAppServerConnection; thread?: Promise<NotionConnection> }
type Cached = { key: string; session: Promise<Session>; expiry?: NodeJS.Timeout }
const byRuntime = new WeakMap<OrcaRuntimeService, Cached>()

function release(runtime: OrcaRuntimeService, item: Cached): void {
  clearTimeout(item.expiry)
  if (byRuntime.get(runtime) === item) {
    byRuntime.delete(runtime)
  }
  void item.session
    .then(
      ({ rpc }) => rpc.close(),
      () => undefined
    )
    .catch(() => undefined)
}

async function getSession(runtime: OrcaRuntimeService): Promise<Cached> {
  const envResult = await prepareLocalCodexAgentEnv(
    runtime.getCommitMessageAgentEnvironmentResolvers()
  )
  if (!envResult.ok) {
    throw new Error('Could not open the selected Codex account.')
  }
  const settings = runtime.requireStore().getSettings()
  const env = Object.fromEntries(
    Object.entries(envResult.env ?? {}).filter(
      (item): item is [string, string] => typeof item[1] === 'string'
    )
  )
  const options = {
    pathEnv: env.PATH ?? env.Path ?? process.env.PATH,
    homePath: env.HOME ?? env.USERPROFILE
  }
  const configured = settings.agentCmdOverrides?.codex?.trim()
  const plan = configured ? structuredAgentCommandPlan(configured, process.platform) : null
  const command = configured
    ? plan && (await resolveExecutableCommandAsync(plan.program, options))
    : await resolveCodexCommandAsync(options)
  if (!command || !isSpawnableCommand(process.platform, command)) {
    throw new Error('The selected Codex command is not runnable.')
  }
  const prefixArgs = plan ? expandHomeArgs(plan.prefixArgs, options.homePath) : []
  const args = [
    ...prefixArgs,
    ...codexStructuredLaunchArgs(structuredAgentConfiguredArgs('codex', settings)),
    'app-server'
  ]
  const key = JSON.stringify([
    command,
    args,
    envResult.env ? env.CODEX_HOME : process.env.CODEX_HOME
  ])
  let cached = byRuntime.get(runtime)
  if (cached?.key !== key) {
    if (cached) {
      release(runtime, cached)
    }
    const session = resolveHiddenProbeCwdAsync()
      .then((cwd) =>
        openCodexAppServerConnection({
          command,
          args,
          env,
          cwd,
          envToDelete: envResult.env && !env.CODEX_HOME ? ['CODEX_HOME'] : []
        })
      )
      .then((rpc) => ({ rpc }))
    cached = { key, session }
    byRuntime.set(runtime, cached)
  }
  const current = cached
  keepAlive(runtime, current)
  return current
}

function keepAlive(runtime: OrcaRuntimeService, cached: Cached): void {
  clearTimeout(cached.expiry)
  cached.expiry = setTimeout(() => release(runtime, cached), 10 * 60_000)
  cached.expiry.unref()
}
class NotionSignInRequired extends Error {}
async function discover(rpc: CodexAppServerConnection) {
  const config = Config.parse(await rpc.request('config/read', { includeLayers: false }))
  const entries = Object.entries(config.config.mcp_servers ?? {})
  const names = entries.flatMap(([name, entry]) => {
    const server = Server.safeParse(entry).data
    return server && server.enabled !== false && URL.parse(server.url)?.origin === officialOrigin
      ? [name]
      : []
  })
  let signIn: string | undefined
  for (const name of names) {
    let cursor: string | null | undefined
    do {
      const result = Status.parse(
        await rpc.request('mcpServerStatus/list', {
          serverName: name,
          detail: 'toolsAndAuthOnly',
          ...(cursor ? { cursor } : {})
        })
      )
      const server = result.data.find(
        (row) => row.name === name && row.httpOrigin === officialOrigin
      )
      if (
        server?.runtimeStatus === 'authenticationRequired' ||
        server?.authStatus === 'notLoggedIn'
      ) {
        signIn ??= name
      } else if (server?.authStatus === 'oAuth' || server?.authStatus === 'bearerToken') {
        return { name, ready: true, entries }
      }
      cursor = result.nextCursor
    } while (cursor)
  }
  if (!signIn) {
    throw new Error(
      names.length
        ? 'The official Notion MCP server is unavailable.'
        : 'Configure https://mcp.notion.com/mcp in the selected Codex account.'
    )
  }
  return { name: signIn, ready: false, entries }
}

export async function beginNotionLogin(rpc: CodexAppServerConnection): Promise<string | null> {
  const { name, ready } = await discover(rpc)
  if (ready) {
    return null
  }
  const login = Login.parse(await rpc.request('mcpServer/oauth/login', { name, timeoutSecs: 300 }))
  const url = new URL(login.authorizationUrl)
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Invalid sign-in address.')
  }
  return url.href
}

export async function notionSignIn(runtime: OrcaRuntimeService): Promise<string | null> {
  const cached = await getSession(runtime)
  try {
    return await beginNotionLogin((await cached.session).rpc)
  } catch (error) {
    release(runtime, cached)
    throw error
  }
}

export async function startNotionThread(
  rpc: CodexAppServerConnection,
  cwd: string
): Promise<NotionConnection> {
  const { name, ready, entries } = await discover(rpc)
  if (!ready) {
    throw new NotionSignInRequired('Sign in to the official Notion MCP server in project settings.')
  }
  const { thread } = Started.parse(
    await rpc.request('thread/start', {
      ephemeral: true,
      cwd,
      sandbox: 'read-only',
      approvalPolicy: 'never',
      config: Object.fromEntries(
        entries
          .filter(([key]) => key !== name)
          .map(([key]) => [`mcp_servers.${key}.enabled`, false])
      )
    })
  )
  return {
    id: randomUUID(),
    call: (tool, args) =>
      rpc.request(
        'mcpServer/tool/call',
        { threadId: thread.id, server: name, tool, arguments: args },
        { timeoutMs: 20_000 }
      )
  }
}

export async function openNotion(runtime: OrcaRuntimeService): Promise<NotionConnection> {
  const cached = await getSession(runtime)
  try {
    const session = await cached.session
    session.thread ??= resolveHiddenProbeCwdAsync().then((cwd) =>
      startNotionThread(session.rpc, cwd)
    )
    const conn = await session.thread
    return {
      id: conn.id,
      async call(tool, args) {
        keepAlive(runtime, cached)
        try {
          return await conn.call(tool, args)
        } catch (error) {
          release(runtime, cached)
          throw error
        }
      }
    }
  } catch (error) {
    if (error instanceof NotionSignInRequired) {
      const session = await cached.session
      session.thread = undefined
    } else {
      release(runtime, cached)
    }
    throw error
  }
}
