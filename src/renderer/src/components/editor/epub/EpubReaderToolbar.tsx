import type { Dispatch, SetStateAction } from 'react'
import { ChevronLeft, ChevronRight, ListTree, Minus, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

export function EpubReaderToolbar({
  navigationOpen,
  setNavigationOpen,
  index,
  chapterCount,
  navigate,
  fixed,
  fontSize,
  setFontSize,
  zoom,
  setZoom,
  title
}: {
  navigationOpen: boolean
  setNavigationOpen: Dispatch<SetStateAction<boolean>>
  index: number
  chapterCount: number
  navigate: (target: string | number) => void
  fixed: boolean
  fontSize: number
  setFontSize: Dispatch<SetStateAction<number>>
  zoom: number
  setZoom: Dispatch<SetStateAction<number>>
  title: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-wrap items-center gap-1 border-t px-2 py-1 text-xs text-muted-foreground">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('stair.reader.contents', 'Contents')}
        aria-expanded={navigationOpen}
        onClick={() => setNavigationOpen(!navigationOpen)}
      >
        <ListTree />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('stair.reader.previous', 'Previous chapter')}
        disabled={index <= 0}
        onClick={() => navigate(Math.max(0, index - 1))}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('stair.reader.next', 'Next chapter')}
        disabled={index >= chapterCount - 1}
        onClick={() => navigate(index + 1)}
      >
        <ChevronRight />
      </Button>
      <span className="tabular-nums">{chapterCount ? `${index + 1} / ${chapterCount}` : ''}</span>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t('stair.reader.smallerText', 'Smaller text')}
        disabled={fixed || fontSize <= 50}
        onClick={() => setFontSize((value) => Math.max(50, value - 10))}
      >
        {t('stair.reader.smallerTextSymbol', 'A−')}
      </Button>
      <span className="tabular-nums">{fontSize}%</span>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t('stair.reader.largerText', 'Larger text')}
        disabled={fixed || fontSize >= 200}
        onClick={() => setFontSize((value) => Math.min(200, value + 10))}
      >
        {t('stair.reader.largerTextSymbol', 'A+')}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('stair.reader.zoomOut', 'Zoom out')}
        disabled={zoom <= 0.5}
        onClick={() => setZoom((value) => Math.max(0.5, Math.round((value - 0.1) * 10) / 10))}
      >
        <Minus />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('stair.reader.resetZoom', 'Reset zoom')}
        onClick={() => setZoom(1)}
      >
        <RotateCcw />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('stair.reader.zoomIn', 'Zoom in')}
        disabled={zoom >= 2}
        onClick={() => setZoom((value) => Math.min(2, Math.round((value + 0.1) * 10) / 10))}
      >
        <Plus />
      </Button>
      <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
      <span className="min-w-0 flex-1 truncate px-2" title={title}>
        {title}
      </span>
    </div>
  )
}
