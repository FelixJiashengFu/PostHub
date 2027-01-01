import { lazy, Suspense, useState, useEffect, type KeyboardEvent } from 'react'
import { BookOpen, CalendarDays, ChartNoAxesCombined, Feather, Image, Layers3, Settings2 } from 'lucide-react'
import { t } from './i18n'
import './glass.css'

const GlassLens = lazy(() =>
  import('@/components/liquid-glass/glass-lens').then((m) => ({ default: m.GlassLens })),
)
const icons = {
  compose: Feather,
  calendar: CalendarDays,
  posts: Layers3,
  media: Image,
  stats: ChartNoAxesCombined,
  accounts: Settings2,
  guide: BookOpen,
}
export type Page = keyof typeof icons
export const pageNames = () => ({
  compose: t('创作台', 'Studio'),
  calendar: t('发布日历', 'Calendar'),
  posts: t('全部帖子', 'All posts'),
  media: t('素材库', 'Media library'),
  stats: t('发布统计', 'Analytics'),
  accounts: t('渠道管理', 'Channels'),
  guide: t('使用指南', 'Guide'),
})
const keys = Object.keys(icons) as Page[]
export function Navigation({
  page,
  go,
  waiting,
  solid,
}: {
  page: Page
  go: (page: Page) => void
  waiting: number
  solid: boolean
}) {
  const [motion, setMotion] = useState<'checking' | 'static' | 'animated'>('checking')
  useEffect(() => {
    if (solid || motion !== 'checking') return
    const worker = new Worker(new URL('./render-cost.worker.ts', import.meta.url), { type: 'module' })
    const deadline = window.setTimeout(() => {
      setMotion('static')
      worker.terminate()
    }, 1000)
    const stop = () => {
      window.clearTimeout(deadline)
      worker.terminate()
    }
    worker.onmessage = ({ data: software }) => {
      setMotion(software ? 'static' : 'animated')
      stop()
    }
    worker.onerror = () => {
      setMotion('static')
      stop()
    }
    return stop
  }, [solid, motion])
  const pages = pageNames()
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const i = keys.indexOf(page)
    const index = (
      {
        Home: 0,
        End: keys.length - 1,
        ArrowUp: (i + keys.length - 1) % keys.length,
        ArrowDown: (i + 1) % keys.length,
      } as Record<string, number>
    )[event.key]
    if (index === undefined) return
    event.preventDefault()
    document.getElementById('nav-' + keys[index])?.focus()
    go(keys[index])
  }
  return (
    <nav aria-label={t('主要导航', 'Main navigation')}>
      <div
        role="tablist"
        aria-label={t('工作区', 'Workspace')}
        aria-orientation="vertical"
        className="navGlass relative isolate"
        data-motion={solid ? 'static' : motion}
        data-glass-host=""
        onKeyDown={onKey}
      >
        <Suspense fallback={null}>
          <GlassLens
            disabled={solid || motion !== 'animated'}
            value={page}
            orientation="vertical"
            surface="hybrid"
          />
        </Suspense>
        {keys.map((key) => {
          const Icon = icons[key]
          const active = key === page
          return (
            <div key={key}>
              {key === 'accounts' && <div className="navLine" />}
              <button
                type="button"
                id={'nav-' + key}
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-label={pages[key]}
                title={pages[key]}
                aria-selected={active}
                aria-controls="work-panel"
                onClick={() => go(key)}
              >
                {active && (
                  <span
                    data-glass-highlight=""
                    className="navHighlight absolute inset-0 rounded-full [[data-glass-moving]_&]:opacity-0"
                  />
                )}
                <Icon size={19} />
                <span className="navLabel">{pages[key]}</span>
                {key === 'calendar' && waiting > 0 && <small>{waiting}</small>}
              </button>
            </div>
          )
        })}
      </div>
    </nav>
  )
}
