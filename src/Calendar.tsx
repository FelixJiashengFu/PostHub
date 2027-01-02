import { t, locale } from './i18n'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock3,
  Globe2,
  HardDrive,
  Plus,
  Send,
  TriangleAlert,
} from 'lucide-react'
import { type Post, type Channel, Logo, statuses } from './shared'
import { summarizeWeek } from '../shared/stats.mjs'
import './calendar.css'

type Props = {
  posts: Post[]
  channels: Channel[]
  open: (post: Post) => void
  newAt: (date: Date) => void
}

type Entry = { post: Post; at: Date }
const clock = new Intl.DateTimeFormat('en-GB', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })
const agendaPreview = 6

const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
const shortDate = (d: Date) => d.getMonth() + 1 + '/' + d.getDate()
const caption = (post: Post) => post.text.trim() || post.mediaIds.length + t(' 份素材', ' files')
const localOnly = (post: Post) => post.channelIds.length === 1 && post.channelIds[0] === 'local'
const label = (post: Post) => {
  if (!localOnly(post)) return statuses[post.status]
  return post.status === 'published'
    ? t('试发完成', 'Test complete')
    : t('本地 · ', 'Local · ') + statuses[post.status]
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
        const names = post.channelIds
          .map((id) => channels.find((c) => c.id === id)?.name || id)
          .join(t('、', ', '))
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
  const weekdays = [
    t('一', 'Mon'),
    t('二', 'Tue'),
    t('三', 'Wed'),
    t('四', 'Thu'),
    t('五', 'Fri'),
    t('六', 'Sat'),
    t('日', 'Sun'),
  ]
  const dateLabel = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', weekday: 'short' })
  const today = plusDays(new Date(), 0)
  const [selected, select] = useState(today)
  const [expandedDay, setExpandedDay] = useState('')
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
  const agendaKey = selected.toDateString()
  const expanded = expandedDay === agendaKey
  const shownAgenda = expanded ? agenda : agenda.slice(0, agendaPreview)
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
        <section className="card ph-month" aria-label={t('月历', 'Calendar')}>
          <div className="ph-month-head">
            <h2 aria-live="polite">
              {first.toLocaleDateString(locale(), { year: 'numeric', month: 'long' })}
            </h2>
            <button className="btn" onClick={() => select(today)}>
              {t('今天', 'Today')}
            </button>
            <button aria-label={t('上个月', 'Previous month')} onClick={() => changeMonth(-1)}>
              <ChevronLeft size={17} />
            </button>
            <button aria-label={t('下个月', 'Next month')} onClick={() => changeMonth(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
          <div className="ph-grid">
            {weekdays.map((w) => (
              <span className="ph-weekday" key={w}>
                {t('周', '')}
                {w}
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
                    aria-label={
                      dateLabel.format(day) +
                      t('，', ', ') +
                      items.length +
                      t(' 条帖子', items.length === 1 ? ' post' : ' posts')
                    }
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
                      aria-label={
                        dateLabel.format(day) +
                        t('，另有 ', ', ') +
                        (items.length - 2) +
                        t(' 条帖子', ' posts')
                      }
                    >
                      +{items.length - 2}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          <div className="ph-legend">
            <span data-tone="scheduled">{t('待发布', 'Scheduled')}</span>
            <span data-tone="published">{t('已完成', 'Completed')}</span>
            <span data-tone="failed">{t('含失败', 'Issues')}</span>
            <span className="ph-zone">
              <Globe2 size={13} />
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </span>
          </div>
        </section>
        <div className="ph-aside">
          <section className="card ph-agenda">
            <h2 aria-live="polite">
              {dateLabel.format(selected)}{' '}
              <small>
                {agenda.length} {t('条', 'posts')}
              </small>
            </h2>
            {agenda.length > 0 ? (
              <>
                <Timeline entries={shownAgenda} channels={channels} open={open} />
                {agenda.length > agendaPreview && (
                  <button
                    className="ph-expand"
                    aria-expanded={expanded}
                    onClick={() => setExpandedDay(expanded ? '' : agendaKey)}
                  >
                    {expanded
                      ? t('收起', 'Show less')
                      : t('展开全部 ', 'Show all ') + agenda.length + t(' 条', ' posts')}
                    {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                )}
              </>
            ) : (
              <div className="ph-empty">
                <CalendarDays size={26} />
                {t('当天没有发布安排', 'No posts scheduled for this day')}
              </div>
            )}
            {selected >= today && (
              <button className="btn" onClick={add}>
                <Plus size={16} />
                {t('安排帖子', 'Schedule a post')}
              </button>
            )}
          </section>
          {upcoming.length > 0 && (
            <section className="card ph-agenda">
              <h2>{t('其他日期的排期', 'Other upcoming posts')}</h2>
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
  const week = Array.from({ length: 7 }, (_, i) => plusDays(today, 7 * offset + i - 6))
  const summary = summarizeWeek(posts, week)
  const successes = summary.successes as Entry[]
  let pending = 0
  let failed = 0

  for (const post of posts) {
    if (post.status === 'draft') continue
    for (const d of post.deliveries) {
      if (d.channelId !== 'local') {
        if (d.status === 'failed') failed++
        if (d.status === 'pending' || d.status === 'publishing') pending++
      }
    }
  }
  const maximum = Math.max(1, ...summary.daily.flatMap((d) => [d.external, d.local]))
  const { ranking, external, local } = summary
  const metrics = [
    { text: t('外部发布成功', 'Sent to platforms'), value: external, Icon: Send, tone: 'published' },
    { text: t('本地试发成功', 'Local tests'), value: local, Icon: HardDrive, tone: 'local' },
    { text: t('当前待发与发布中', 'In queue now'), value: pending, Icon: Clock3, tone: 'scheduled' },
    { text: t('当前发布失败', 'Failed now'), value: failed, Icon: TriangleAlert, tone: 'failed' },
  ]
  return (
    <div className="ph-cal">
      <section className="card ph-report">
        <div className="ph-month-head">
          <h2 aria-live="polite">
            {shortDate(week[0])} – {shortDate(week[6])}
          </h2>
          <button className="btn" disabled={offset === 0} onClick={() => setOffset(0)}>
            {t('近 7 天', 'Last 7 days')}
          </button>
          <button aria-label={t('前 7 天', 'Previous 7 days')} onClick={() => setOffset(offset - 1)}>
            <ChevronLeft size={17} />
          </button>
          <button
            aria-label={t('后 7 天', 'Next 7 days')}
            disabled={offset === 0}
            onClick={() => setOffset(offset + 1)}
          >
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
        <p>
          {t(
            '成功次数按所选日期内的实际发送时间统计，每个渠道单独计数。待发和失败只计当前的外部渠道。',
            'Successes count each destination at the time of delivery. Pending and failed counts cover external posts across all dates.',
          )}
        </p>
      </section>
      <div className="ph-split">
        <section className="card ph-chart">
          <h2>{t('每日成功次数', 'Daily deliveries')}</h2>
          <div className="ph-bars">
            {summary.daily.map(({ date, external, local }) => {
              const report =
                date.toLocaleDateString(locale()) +
                t('，外部发布 ', ', external deliveries ') +
                external +
                t(' 次，本地试发 ', ', local tests ') +
                local +
                t(' 次', '')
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
                  <span>{sameDay(date, today) ? t('今天', 'Today') : shortDate(date)}</span>
                </div>
              )
            })}
          </div>
          <div className="ph-legend">
            <span data-tone="scheduled">{t('外部发布', 'External')}</span>
            <span data-tone="local">{t('本地试发', 'Local test')}</span>
          </div>
        </section>
        <section className="card ph-agenda">
          <h2>{t('外部渠道分布', 'Deliveries by channel')}</h2>
          {!ranking.length && (
            <div className="ph-empty">
              <Globe2 size={26} />
              {t('这 7 天没有外部发布记录', 'No external posts in these 7 days')}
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
              <span>
                {count} {t('次', '')}
              </span>
            </div>
          ))}
        </section>
      </div>
      {successes.length > 0 && (
        <section className="card ph-agenda ph-recent">
          <h2>{t('近期有成功记录的帖子', 'Recently delivered')}</h2>
          <Timeline entries={successes.slice(0, 5)} open={open} channels={channels} showDate />
        </section>
      )}
    </div>
  )
}
