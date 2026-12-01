import { useEffect, useState } from 'react'
import { create } from 'zustand'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  getRepoExecutionHostId,
  parseExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import { getProjectHostSetupForRepo } from '../../../../shared/project/host-setup/project-host-setup-lookup'
import {
  notionPageLink,
  type StairNotionBranch,
  type StairNotionSave
} from '../../../../shared/project/stair-notion'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { resolveWorktreeOperationRoute } from '@/lib/workspace/ownership/worktree-operation-route'
import { openOwnedHttpLink } from '@/lib/browser/navigation/http-link-routing'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog'
import { useTranslate } from '@/i18n/use-translate'

type NoteMode = 'default' | 'choose' | 'new'
type PagePath = { ids: string[]; proof?: string; title: string }
type Note = {
  worktreeId: string
  projectId: string
  rootId: string
  markdown: string
  mode: NoteMode
  target: RuntimeClientTarget
}
type NoteState = {
  note: Note | null
  busy: boolean
  error: string
  saved: (StairNotionSave & { requestedDefault: boolean }) | null
}
const rootPath: PagePath = { ids: [], title: '' }
const empty: NoteState = { note: null, busy: false, error: '', saved: null }
const useNote = create<NoteState>(() => empty)

function projectFor(state: AppState, worktreeId: string) {
  const route = resolveWorktreeOperationRoute(state, worktreeId)
  const host = parseExecutionHostId(route?.executionHostId)
  if (!route || !host || host.kind === 'ssh') {
    return null
  }
  const repoId = getRepoIdFromWorktreeId(worktreeId)
  const repo = state.repos.find(
    (row) => row.id === repoId && getRepoExecutionHostId(row) === route.executionHostId
  )
  if (!repo) {
    return null
  }
  const setup = getProjectHostSetupForRepo(state.projectHostSetups, repo)
  const project = state.projects.find((row) => row.id === setup.projectId)
  const target: RuntimeClientTarget = route.runtimeEnvironmentId
    ? { kind: 'environment', environmentId: route.runtimeEnvironmentId }
    : { kind: 'local' }
  return project ? { project, target } : null
}

export function selectNoteBinding(state: AppState, worktreeId: string) {
  return projectFor(state, worktreeId)?.project.stairNotion ?? null
}

export function useStairNotionBinding(worktreeId: string) {
  return useAppStore((state) => selectNoteBinding(state, worktreeId))
}

export function openStairNotionNote(
  worktreeId: string,
  markdown: string,
  mode: NoteMode = 'default'
): void {
  if (useNote.getState().busy) {
    return
  }
  const owner = projectFor(useAppStore.getState(), worktreeId)
  const binding = owner?.project.stairNotion
  const root = binding && notionPageLink(binding.url)
  if (!owner || !binding || !root) {
    return
  }
  const note = {
    worktreeId,
    markdown,
    mode,
    projectId: owner.project.id,
    rootId: root.id,
    target: owner.target
  }
  useNote.setState({ ...empty, note })
  if (mode === 'default' && binding.defaultNote) {
    void submitNote(note, binding.defaultNote.path, false)
  }
}

async function submitNote(
  note: Note,
  path: string[],
  makeDefault: boolean,
  newTitle?: string
): Promise<void> {
  if (useNote.getState().busy || useNote.getState().note !== note) {
    return
  }
  useNote.setState({ busy: true, error: '' })
  try {
    const saved = await callRuntimeRpc<StairNotionSave>(
      note.target,
      'project.notionSave',
      {
        projectId: note.projectId,
        rootId: note.rootId,
        markdown: note.markdown,
        path,
        makeDefault,
        newTitle
      },
      { timeoutMs: 120000 }
    )
    useNote.setState({ busy: false, saved: { ...saved, requestedDefault: makeDefault } })
    if (saved.defaultSaved) {
      const bound = projectFor(useAppStore.getState(), note.worktreeId)?.project.stairNotion
      if (bound && notionPageLink(bound.url)?.id === note.rootId) {
        const defaultNote = {
          path: newTitle ? [...path, saved.page.id] : path,
          title: saved.page.title
        }
        useAppStore.setState((state) => ({
          projects: state.projects.map((project) =>
            project.id === note.projectId && project.stairNotion?.url === bound.url
              ? { ...project, stairNotion: { ...bound, defaultNote } }
              : project
          )
        }))
      }
    }
  } catch (error) {
    useNote.setState({ busy: false, error: error instanceof Error ? error.message : String(error) })
  }
}

function ChooseNote({ note }: { note: Note }) {
  const t = useTranslate()
  const [parents, setParents] = useState<PagePath[]>([rootPath])
  const [branch, setBranch] = useState<StairNotionBranch | null>(null)
  const [loadError, setLoadError] = useState('')
  const [creating, setCreating] = useState(note.mode === 'new')
  const [title, setTitle] = useState('')
  const [makeDefault, setDefault] = useState(false)
  const current = parents.at(-1) ?? rootPath
  useEffect(() => {
    let active = true
    setBranch(null)
    setLoadError('')
    void callRuntimeRpc<StairNotionBranch>(
      note.target,
      'project.notionChildren',
      {
        projectId: note.projectId,
        rootId: note.rootId,
        path: current.ids,
        proof: current.proof
      },
      { timeoutMs: 60000 }
    ).then(
      (result) => {
        if (active) {
          setBranch(result)
        }
      },
      (err: unknown) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : String(err))
        }
      }
    )
    return () => {
      active = false
    }
  }, [current, note])
  return (
    <>
      <nav
        className="flex flex-wrap gap-1"
        aria-label={t('stair.notion.folder', 'Notion page path')}
      >
        {parents.map((parent, index) => (
          <Button
            variant="ghost"
            size="sm"
            key={parent.ids.join('/')}
            onClick={() => setParents(parents.slice(0, index + 1))}
          >
            {index === 0 ? t('stair.notion.root', 'Project root') : parent.title}
          </Button>
        ))}
      </nav>
      {loadError ? (
        <div role="alert">
          {loadError}{' '}
          <Button variant="outline" size="sm" onClick={() => setParents([{ ...rootPath }])}>
            {t('stair.notion.reload', 'Reload')}
          </Button>
        </div>
      ) : !branch ? (
        <p>{t('stair.notion.loading', 'Loading Notion pages…')}</p>
      ) : (
        <div className="max-h-48 overflow-auto scrollbar-sleek">
          <p className="font-semibold">{branch.page.title}</p>
          {branch.children.map((child) => (
            <Button
              key={child.id}
              variant="ghost"
              size="sm"
              className="block"
              onClick={() =>
                setParents([
                  ...parents,
                  { ids: [...current.ids, child.id], proof: child.proof, title: child.title }
                ])
              }
            >
              {child.title}
            </Button>
          ))}
        </div>
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={creating}
          onChange={(e) => setCreating(e.currentTarget.checked)}
        />
        {t('stair.notion.create', 'Create a child page')}
      </label>
      {creating && (
        <Input
          maxLength={200}
          aria-label={t('stair.notion.pageTitle', 'Page title')}
          placeholder={t('stair.notion.pageTitle', 'Page title')}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
        />
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={makeDefault}
          onChange={(e) => setDefault(e.currentTarget.checked)}
        />
        {t('stair.notion.default', 'Use as the project’s default note')}
      </label>
      <DialogFooter>
        <Button
          disabled={!branch || (creating ? !title.trim() : !current.ids.length)}
          onClick={() =>
            void submitNote(note, current.ids, makeDefault, creating ? title.trim() : undefined)
          }
        >
          {t('stair.notion.save', 'Save excerpt')}
        </Button>
      </DialogFooter>
    </>
  )
}

export function StairNotionNoteDialog() {
  const t = useTranslate()
  const note = useNote((state) => state.note)
  const busy = useNote((state) => state.busy)
  const error = useNote((state) => state.error)
  const saved = useNote((state) => state.saved)
  if (!note) {
    return null
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) {
          useNote.setState(empty)
        }
      }}
    >
      <DialogContent size="form" busy={busy}>
        <DialogHeader>
          <DialogTitle>{t('stair.notion.note', 'Notion note')}</DialogTitle>
        </DialogHeader>
        {busy ? (
          <p role="status">{t('stair.notion.saving', 'Saving excerpt…')}</p>
        ) : saved ? (
          <>
            <p role="status">
              {t('stair.notion.saved', 'Saved to')} {saved.page.title}
            </p>
            {saved.requestedDefault && !saved.defaultSaved ? (
              <p role="alert">
                {t('stair.notion.defaultFailed', 'The default note could not be changed.')}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                onClick={() => {
                  openOwnedHttpLink(saved.page.url, {
                    sourceOwner:
                      note.target.kind === 'environment'
                        ? { kind: 'runtime', runtimeEnvironmentId: note.target.environmentId }
                        : { kind: 'local' },
                    worktreeId: note.worktreeId,
                    forceInApp: true,
                    allowRemoteInApp: true
                  })
                  useNote.setState(empty)
                }}
              >
                {t('stair.notion.open', 'Open note')}
              </Button>
            </DialogFooter>
          </>
        ) : error ? (
          <>
            <p role="alert">{error}</p>
            <textarea
              className="min-h-28 w-full rounded border p-2"
              readOnly
              value={note.markdown}
              aria-label={t('stair.notion.excerpt', 'Excerpt')}
            />
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => void navigator.clipboard.writeText(note.markdown)}
              >
                {t('stair.notion.copy', 'Copy excerpt')}
              </Button>
              <Button onClick={() => useNote.setState({ error: '' })}>
                {t('stair.notion.choose', 'Choose page')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <ChooseNote key={note.projectId} note={note} />
        )}
      </DialogContent>
    </Dialog>
  )
}
