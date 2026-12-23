import { Suspense, useSyncExternalStore } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { BookMarked } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { getStairDialog, showStairDialog, subscribeToStairDialog } from './actions'
import { targetLabel, useNoteTarget } from './targets'

const NoteDialog = lazy(() => import('./NoteDialog'))

const NotionProjectDialog = lazy(() =>
  import('../notion/project-dialog').then((module) => ({ default: module.NotionProjectDialog }))
)
export function StairDialogHost(): React.JSX.Element | null {
  const inSettings = useAppStoreKey('activeView', (view) => view === 'settings')
  const request = useSyncExternalStore(subscribeToStairDialog, getStairDialog)
  return request ? (
    <Suspense fallback={null}>
      {'notionProject' in request ? (
        <NotionProjectDialog
          target={request.notionProject}
          open={!inSettings}
          onOpenChange={(next) => {
            if (!next) {
              showStairDialog(null)
            }
          }}
        />
      ) : (
        <NoteDialog open={!inSettings} request={request} key={request.worktreeId} />
      )}
    </Suspense>
  ) : null
}

export function NoteTargetButton({ worktreeId }: { worktreeId: string }): React.JSX.Element {
  const t = useTranslate()
  const target = useNoteTarget(worktreeId)
  const name = target ? targetLabel(target) : t('stair.notes.target', 'Note target')
  return (
    <Button
      variant="ghost"
      size="xs"
      title={name}
      aria-label={t('stair.notes.chooseTarget', 'Choose note target · {{name}}', { name })}
      onClick={() => showStairDialog({ worktreeId })}
    >
      <BookMarked />
      <span className="max-w-28 truncate">{name}</span>
    </Button>
  )
}
