import { createMindmapDocument } from '@ttsworld/drawnix/editor'
import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import DrawnixViewer from './DrawnixViewer'

const initial = JSON.stringify(createMindmapDocument('# Reading\n## Notes\n## Flashcards'))

function MindmapFixture(): React.JSX.Element {
  const [content, setContent] = useState(initial)
  return (
    <div className="h-[640px] w-full bg-background text-foreground">
      <DrawnixViewer
        file={{
          id: 'fixture-map',
          worktreeId: 'fixture-workspace',
          filePath: '/fixture/reading.drawnix',
          relativePath: 'reading.drawnix',
          language: 'json',
          mode: 'edit',
          isDirty: false
        }}
        content={content}
        onContentChange={setContent}
        onDirtyStateHint={() => {}}
        onSave={async () => true}
      />
    </div>
  )
}

export const editable = defineFixture({ width: 1100, render: () => <MindmapFixture /> })
