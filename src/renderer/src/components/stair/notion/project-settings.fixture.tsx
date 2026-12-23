import { defineFixture } from '../../../component-fixtures/component-fixture'
import { subscribeThroughCall } from '../../../component-fixtures/fixture-runtime-subscribe'
import type { Project } from '../../../../../shared/project/project-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { ProjectNotionSettings } from './project-settings'
import { NotionProjectDialog } from './project-dialog'

const rootId = '11111111111111111111111111111111'
const noteId = '22222222222222222222222222222222'
const repo: Repo = {
  id: 'fixture-notes',
  path: '/mock/notes',
  kind: 'folder',
  displayName: 'Learning notes',
  badgeColor: '',
  addedAt: 1
}
const note = {
  pageId: noteId,
  title: 'Reading notes',
  url: `https://www.notion.so/${noteId}`,
  serverId: 'fixture-notion',
  rootPageId: rootId,
  path: [noteId]
}
const project: Project = {
  id: 'fixture-project',
  displayName: 'Learning notes',
  badgeColor: '',
  sourceRepoIds: [repo.id],
  createdAt: 1,
  updatedAt: 1,
  config: {
    notion: {
      serverId: 'fixture-notion',
      serverName: 'Notion · Personal workspace',
      rootPageId: rootId,
      title: 'Learning workspace',
      url: `https://www.notion.so/${rootId}`,
      defaultNote: note
    }
  }
}

function runtime() {
  Reflect.set(window.api, 'runtime', {
    ...window.api.runtime,
    subscribe: subscribeThroughCall,
    call: async ({ method, params }: { method: string; params?: { path?: string[] } }) => {
      const results: Record<string, unknown> = {
        'stair.notion.connections': [
          {
            id: 'fixture-notion',
            name: 'Notion · Personal workspace',
            available: true,
            status: 'connected'
          }
        ],
        'stair.notion.readPage': params?.path?.length
          ? {
              ...note,
              markdown:
                '# Reading notes\n\n> Good notes retain their source.\n\nThis is a mock page for UI validation.',
              children: []
            }
          : {
              pageId: rootId,
              title: 'Learning workspace',
              url: `https://www.notion.so/${rootId}`,
              markdown: '',
              children: [note]
            },
        'repo.defaultCreateParent': { parentPath: '/mock/projects' }
      }
      return method in results
        ? { ok: true, result: results[method] }
        : {
            ok: false,
            error: { code: 'fixture-only', message: 'This fixture does not write data.' }
          }
    }
  })
}
async function waitUntil(predicate: () => boolean) {
  if (predicate()) {
    return
  }
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      observer.disconnect()
      reject(new Error('Notion fixture did not settle'))
    }, 5000)
    const observer = new MutationObserver(() => {
      if (predicate()) {
        observer.disconnect()
        clearTimeout(timeout)
        resolve()
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
}
export const bound = defineFixture({
  width: 760,
  store: { projects: [project], repos: [repo] },
  setup: runtime,
  render: () => (
    <div className="settings-view-shell bg-background p-6">
      <ProjectNotionSettings project={project} repo={repo} />
    </div>
  ),
  interact: async (frame) => {
    await waitUntil(() =>
      Array.from(frame.querySelectorAll('button')).some(
        (button) => button.textContent === 'Reading notes'
      )
    )
    Array.from(frame.querySelectorAll('button'))
      .find((button) => button.textContent === 'Reading notes')
      ?.click()
    await waitUntil(
      () => frame.textContent?.includes('This is a mock page for UI validation.') ?? false
    )
  }
})
export const unbound = defineFixture({
  width: 760,
  store: { projects: [{ ...project, config: {} }], repos: [repo] },
  setup: runtime,
  render: () => (
    <div className="settings-view-shell bg-background p-6">
      <ProjectNotionSettings project={{ ...project, config: {} }} repo={repo} />
    </div>
  )
})
export const newProject = defineFixture({
  width: 720,
  store: { projects: [], repos: [] },
  setup: runtime,
  render: () => <NotionProjectDialog open onOpenChange={() => {}} />
})
