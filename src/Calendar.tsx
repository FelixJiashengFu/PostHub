import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Globe2,
  HardDrive,
  Plus,
  Send,
  TriangleAlert,
} from 'lucide-react'
import { type Post, type Channel, Logo, statuses } from './shared'
import './calendar.css'

type Props = {
  posts: Post[]
  channels: Channel[]
  open: (post: Post) => void
  newAt: (date: Date) => void
}

type Entry = { post: Post; at: Date }
const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const clock = new Intl.DateTimeFormat('zh-CN', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })
const dateLabel = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })
const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
const shortDate = (d: Date) => d.getMonth() + 1 + '/' + d.getDate()
const caption = (post: Post) => post.text.trim() || `${post.mediaIds.length} 份素材`
const localOnly = (post: Post) => post.channelIds.length === 1 && post.channelIds[0] === 'local'
const label = (post: Post) => {
  if (!localOnly(post)) return statuses[post.status]
  return post.status === 'published' ? '试发完成' : '本地 · ' + statuses[post.status]
}

function Timeline({
  entries,
  channels,
  open,
  showDate = false,
}: Pick<Props, 'channels' | 'open'> & {
  entries: Entry[]
  showDate?: boolean
}) {
  return (
    <div className="ph-timeline">
      {entries.map(({ post, at }) => {
        const names = post.channelIds.map((id) => channels.find((c) => c.id === id)?.name || id).join('、')
        return (
          <button key={post.id} className="ph-row" onClick={() => open(post)}>
            <span className="ph-row-meta">
              <time dateTime={at.toISOString()}>
                {showDate && shortDate(at) + ' '}
                {clock.format(at)}
              </time>
              <span className="ph-state" data-tone={post.status}>
                {label(post)}
              </span>
            </span>
            <strong>{caption(post)}</strong>
            <span className="ph-accounts" role="img" aria-label={names} title={names}>
              {post.channelIds.slice(0, 5).map((id) => (
                <Logo key={id} id={id} size={20} />
              ))}
              {post.channelIds.length > 5 && '+' + (post.channelIds.length - 5)}
              {post.channelIds.length === 1 && names}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function Calendar({ posts, channels, open, newAt }: Props) {
  const today = plusDays(new Date(), 0)
  const [selected, select] = useState(today)
  const selectedButton = useRef<HTMLButtonElement>(null)
  const focusAfterMove = useRef(false)
  useLayoutEffect(() => {
    if (focusAfterMove.current) selectedButton.current?.focus()
    focusAfterMove.current = false
  }, [selected])
  const year = selected.getFullYear()
  const month = selected.getMonth()
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const last = new Date(year, month + 1, 0)
  const cells = Math.ceil((last.getDate() + offset) / 7) * 7
  const changeMonth = (step: number) => {
    const end = new Date(year, month + step + 1, 0)
    select(new Date(year, month + step, Math.min(selected.getDate(), end.getDate())))
  }
  const move = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    focusAfterMove.current = true
    select(plusDays(selected, step))
  }

  const entries = posts
    .flatMap((post) => (post.scheduledAt ? [{ post, at: new Date(post.scheduledAt) }] : []))
    .sort((a, b) => a.at.getTime() - b.at.getTime())
  const days = new Map<string, Entry[]>()
  for (const entry of entries) {
    const key = entry.at.toDateString()
    if (!days.has(key)) days.set(key, [])
    days.get(key)!.push(entry)
  }
  const agenda = days.get(selected.toDateString()) || []
  const upcoming = entries
    .filter(({ post, at }) => post.status === 'scheduled' && !sameDay(at, selected))
    .slice(0, 4)
  const add = () => {
    const date = new Date(selected)
    date.setHours(9, 0, 0, 0)
    if (date.getTime() <= Date.now()) date.setTime(Math.ceil((Date.now() + 60000) / 900000) * 900000)
    newAt(date)
  }
  return (
    <div className="ph-cal">
      <div className="ph-split">
        <section className="card ph-month" aria-label="月历">
          <div className="ph-month-head">
            <h2 aria-live="polite">
              {year} 年 {month + 1} 月
            </h2>
            <button className="btn" onClick={() => select(today)}>
              今天
            </button>
            <button aria-label="上个月" onClick={() => changeMonth(-1)}>
              <ChevronLeft size={17} />
            </button>
            <button aria-label="下个月" onClick={() => changeMonth(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
          <div className="ph-grid">
            {weekdays.map((w) => (
              <span className="ph-weekday" key={w}>
                周{w}
              </span>
            ))}
            {Array.from({ length: cells }, (_, i) => {
              const day = plusDays(first, i - offset)
              const items = days.get(day.toDateString()) || []
              const active = sameDay(day, selected)
              return (
                <div
                  key={day.toDateString()}
                  className="ph-day"
                  data-active={active}
                  data-other={day.getMonth() !== month}
                >
                  <button
                    className="ph-date"
                    aria-pressed={active}
                    aria-current={sameDay(day, today) ? 'date' : undefined}
                    aria-label={dateLabel.format(day) + '，' + items.length + ' 条帖子'}
                    tabIndex={active ? 0 : -1}
                    ref={active ? selectedButton : undefined}
                    onClick={() => select(day)}
                    onKeyDown={move}
                  >
                    <span>{day.getDate()}</span>
                  </button>
                  {items.slice(0, 2).map(({ post, at }) => {
                    const title = clock.format(at) + ' · ' + label(post) + ' · ' + caption(post)
                    return (
                      <button
                        className="ph-entry"
                        data-tone={post.status}
                        key={post.id}
                        title={title}
                        aria-label={title}
                        onClick={() => {
                          select(day)
                          open(post)
                        }}
                      >
                        <span>
                          {clock.format(at)} {caption(post)}
                        </span>
                      </button>
                    )
                  })}
                  {items.length > 2 && (
                    <button
                      className="ph-more"
                      onClick={() => select(day)}
                      aria-label={dateLabel.format(day) + '，另有 ' + (items.length - 2) + ' 条帖子'}
                    >
                      +{items.length - 2}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          <div className="ph-legend">
            <span data-tone="scheduled">待发布</span>
            <span data-tone="published">已完成</span>
            <span data-tone="failed">含失败</span>
            <span className="ph-zone">
              <Globe2 size={13} />
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </span>
          </div>
        </section>
        <div className="ph-aside">
          <section className="card ph-agenda">
            <h2 aria-live="polite">
              {dateLabel.format(selected)} <small>{agenda.length} 条</small>
            </h2>
            {agenda.length > 0 ? (
              <Timeline entries={agenda} channels={channels} open={open} />
            ) : (
              <div className="ph-empty">
                <CalendarDays size={26} />
                当天没有发布安排
              </div>
            )}
            {selected >= today && (
              <button className="btn" onClick={add}>
                <Plus size={16} />
                安排帖子
              </button>
            )}
          </section>
          {upcoming.length > 0 && (
            <section className="card ph-agenda">
              <h2>其他日期的排期</h2>
              <Timeline entries={upcoming} channels={channels} open={open} showDate />
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

export function Stats({ posts, channels, open }: Props) {
  const [offset, setOffset] = useState(0)
  const today = plusDays(new Date(), 0)
  const week = Array.from({ length: 7 }, (_, i) => ({
    date: plusDays(today, 7 * offset + i - 6),
    external: 0,
    local: 0,
  }))
  const totals = new Map<string, number>()
  const successes: Entry[] = []
  let pending = 0
  let failed = 0

  for (const post of posts) {
    if (post.status === 'draft') continue
    let latest = 0
    for (const d of post.deliveries) {
      if (d.channelId !== 'local') {
        if (d.status === 'failed') failed++
        if (d.status === 'pending' || d.status === 'publishing') pending++
      }
      if (d.status !== 'published' || !d.publishedAt) continue
      const at = new Date(d.publishedAt)
      const day = week.find((item) => sameDay(item.date, at))
      if (!day) continue
      latest = Math.max(latest, at.getTime())
      day[d.channelId === 'local' ? 'local' : 'external']++
      totals.set(d.channelId, (totals.get(d.channelId) || 0) + 1)
    }
    if (latest) successes.push({ post, at: new Date(latest) })
  }
  successes.sort((a, b) => b.at.getTime() - a.at.getTime())
  const maximum = Math.max(1, ...week.flatMap((d) => [d.external, d.local]))
  const ranking = [...totals.entries()].filter(([id]) => id !== 'local').sort(([, a], [, b]) => b - a)
  const external = week.reduce((n, d) => n + d.external, 0)
  const local = totals.get('local') || 0
  const metrics = [
    { text: '外部发布成功', value: external, Icon: Send, tone: 'published' },
    { text: '本地试发成功', value: local, Icon: HardDrive, tone: 'local' },
    { text: '当前待发与发布中', value: pending, Icon: Clock3, tone: 'scheduled' },
    { text: '当前发布失败', value: failed, Icon: TriangleAlert, tone: 'failed' },
  ]
  return (
    <div className="ph-cal">
      <section className="card ph-report">
        <div className="ph-month-head">
          <h2 aria-live="polite">
            {shortDate(week[0].date)} – {shortDate(week[6].date)}
          </h2>
          <button className="btn" disabled={offset === 0} onClick={() => setOffset(0)}>
            近 7 天
          </button>
          <button aria-label="前 7 天" onClick={() => setOffset(offset - 1)}>
            <ChevronLeft size={17} />
          </button>
          <button aria-label="后 7 天" disabled={offset === 0} onClick={() => setOffset(offset + 1)}>
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="ph-metrics">
          {metrics.map(({ text, value, Icon, tone }) => (
            <div key={text} data-tone={tone}>
              <span>
                <Icon size={15} />
                {text}
              </span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <p>成功次数按所选日期内的实际发送时间统计，每个渠道单独计数。待发和失败只计当前的外部渠道。</p>
      </section>
      <div className="ph-split">
        <section className="card ph-chart">
          <h2>每日成功次数</h2>
          <div className="ph-bars">
            {week.map(({ date, external, local }) => {
              const report =
                date.toLocaleDateString('zh-CN') + '，外部发布 ' + external + ' 次，本地试发 ' + local + ' 次'
              return (
                <div key={date.toDateString()} title={report} role="img" aria-label={report}>
                  <div className="ph-pair">
                    <div style={{ height: (external / maximum) * 100 + '%' }}>
                      <span>{external}</span>
                    </div>
                    <div style={{ height: (local / maximum) * 100 + '%' }}>
                      <span>{local}</span>
                    </div>
                  </div>
                  <span>{sameDay(date, today) ? '今天' : shortDate(date)}</span>
                </div>
              )
            })}
          </div>
          <div className="ph-legend">
            <span data-tone="scheduled">外部发布</span>
            <span data-tone="local">本地试发</span>
          </div>
        </section>
        <section className="card ph-agenda">
          <h2>外部渠道分布</h2>
          {!ranking.length && (
            <div className="ph-empty">
              <Globe2 size={26} />这 7 天没有外部发布记录
            </div>
          )}
          {ranking.map(([id, count]) => (
            <div key={id} className="ph-rank">
              <Logo id={id} size={26} />
              <div>
                <strong>{channels.find((c) => c.id === id)?.name || id}</strong>
                <div>
                  <div style={{ width: (count / external) * 100 + '%' }} />
                </div>
              </div>
              <span>{count} 次</span>
            </div>
          ))}
        </section>
      </div>
      {successes.length > 0 && (
        <section className="card ph-agenda ph-recent">
          <h2>近期有成功记录的帖子</h2>
          <Timeline entries={successes.slice(0, 5)} open={open} channels={channels} showDate />
        </section>
      )}
    </div>
  )
}
