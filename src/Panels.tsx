import { WebSettings, BlueskyLogin, WebAction } from './WebAccounts'
import { t, message } from './i18n'
import { useState, useMemo, useEffect, useDeferredValue } from 'react'
import {
  ArrowUpRight,
  Globe2,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  CloudOff,
  Copy,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  Asset,
  Drop,
  Logo,
  Modal,
  api,
  bytes,
  dateText,
  errorText,
  manual,
  mediaUrl,
  statuses,
  useCopyFeedback,
  type State,
  type Post,
  type Media,
  type Channel,
} from './shared'
import { fieldMeta } from './fields'

type Notice = (message: string, error?: boolean) => void
const docs = 'https://github.com/FelixJiashengFu/PostHub/blob/main/docs/'
function Searchbox({
  value,
  set,
  placeholder,
}: {
  value: string
  set: (s: string) => void
  placeholder: string
}) {
  return (
    <div className="search">
      <Search size={17} />
      <input
        value={value}
        aria-label={placeholder}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <button aria-label={t('清空搜索', 'Clear search')} onClick={() => set('')}>
          <X size={14} />
        </button>
      )}
    </div>
  )
}
function Blank({ text, start, clear }: { text: string; start?: () => void; clear?: () => void }) {
  return (
    <div className="blank">
      <FileText size={30} />
      <h3>{text}</h3>
      {clear && (
        <button className="btn" onClick={clear}>
          <X size={15} />
          {t('清除筛选', 'Clear filters')}
        </button>
      )}
      {start && (
        <button className="primary" onClick={start}>
          <Plus size={16} />
          {t('新建帖子', 'New post')}
        </button>
      )}
    </div>
  )
}
function tabs(
  keys: Record<string, string>,
  key: string,
  select: (v: string) => void,
  counts?: Record<string, number>,
) {
  return (
    <div className="tabs">
      {Object.entries(keys).map(([v, label]) => (
        <button aria-pressed={key === v} key={v} onClick={() => select(v)}>
          {label}
          {counts && <span className="tabCount">{counts[v] ?? 0}</span>}
        </button>
      ))}
    </div>
  )
}
export function History({
  state,
  drafts,
  open,
  start,
}: {
  state: State
  drafts: boolean
  open: (p: Post) => void
  start: () => void
}) {
  const [filter, set] = useState(drafts ? 'draft' : 'all')
  const [query, search] = useState('')
  const [channel, select] = useState('')
  const [limit, load] = useState(40)
  const needle = useDeferredValue(query.trim().toLowerCase())
  useEffect(() => load(40), [needle, channel, filter])
  const mediaById = useMemo(() => new Map(state.media.map((m) => [m.id, m])), [state.media])
  const scoped = useMemo(
    () =>
      state.posts.filter(
        (p) =>
          (!channel || p.channelIds.includes(channel)) && (!needle || p.text.toLowerCase().includes(needle)),
      ),
    [state.posts, channel, needle],
  )
  const matches = (p: Post, value: string) =>
    value === 'all' ||
    p.status === value ||
    (value === 'failed' && p.status === 'partial') ||
    (value === 'scheduled' && p.status === 'publishing')
  const counts = useMemo(
    () =>
      Object.fromEntries(
        ['all', 'draft', 'scheduled', 'published', 'failed'].map((value) => [
          value,
          scoped.filter((p) => matches(p, value)).length,
        ]),
      ),
    [scoped],
  )
  const posts = useMemo(() => scoped.filter((p) => matches(p, filter)), [scoped, filter])
  const filtered = Boolean(channel || query)
  const clear = () => {
    search('')
    select('')
  }
  return (
    <section className="card panel">
      <div className="toolbar">
        {tabs(
          {
            all: t('全部', 'All'),
            draft: t('草稿', 'Drafts'),
            scheduled: t('待发布', 'Scheduled'),
            published: t('已发布', 'Published'),
            failed: t('失败', 'Failed'),
          },
          filter,
          set,
          counts,
        )}
        <div className="row filters">
          <select
            aria-label={t('筛选渠道', 'Filter channels')}
            value={channel}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">{t('所有渠道', 'All channels')}</option>
            {state.channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Searchbox placeholder={t('搜索帖子', 'Search posts')} value={query} set={search} />
          {filtered && (
            <button
              className="icon clearFilter"
              aria-label={t('清除筛选', 'Clear filters')}
              title={t('清除筛选', 'Clear filters')}
              onClick={clear}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>
      {!posts.length ? (
        <Blank
          text={
            filtered
              ? t('没有匹配的帖子', 'No matching posts')
              : filter === 'draft'
                ? t('草稿箱还是空的', 'No drafts yet')
                : t('这里还没有帖子', 'No posts here yet')
          }
          clear={filtered ? clear : undefined}
          start={!filtered && filter !== 'failed' ? start : undefined}
        />
      ) : (
        posts.slice(0, limit).map((p) => {
          const media = mediaById.get(p.mediaIds[0])
          return (
            <button className="postRow" key={p.id} onClick={() => open(p)}>
              <span className="square">{media ? <Asset media={media} /> : <FileText size={21} />}</span>
              <span className="excerpt">
                <b>{p.text.slice(0, 300) || media?.name || t('无文字内容', 'Media only')}</b>
                <small>
                  {p.status === 'draft'
                    ? t('上次编辑 ', 'Edited ')
                    : p.status === 'scheduled'
                      ? t('计划于 ', 'Scheduled for ')
                      : ''}
                  {dateText(p.scheduledAt || p.updatedAt)}
                </small>
              </span>
              <span className="row stack">
                {p.channelIds.slice(0, 4).map((id) => (
                  <Logo key={id} id={id} size={25} />
                ))}
                {p.channelIds.length > 4 && <small>+{p.channelIds.length - 4}</small>}
              </span>
              <span className={'tag ' + p.status}>
                {p.status === 'published' && p.channelIds.length === 1 && p.channelIds[0] === 'local'
                  ? t('已试发', 'Tested')
                  : p.status === 'draft' && p.deliveries.some((d) => d.status === 'published')
                    ? t('部分已发', 'In progress')
                    : statuses[p.status]}
              </span>
              <ChevronRight size={17} />
            </button>
          )
        })
      )}
      {posts.length > limit && (
        <div className="libraryMore">
          <button className="btn" onClick={() => load((l) => l + 40)}>
            {t('显示更多', 'Show more')} · {limit}/{posts.length}
          </button>
        </div>
      )}
    </section>
  )
}

type Metrics = { views?: number; likes?: number; comments?: number; shares?: number; checkedAt: string }
function Engagement({ id, channel }: { id: string; channel: string }) {
  const [loading, wait] = useState(false)
  const [data, show] = useState<Metrics>()
  const [error, setError] = useState('')
  async function read() {
    wait(true)
    setError('')
    try {
      show(await api<Metrics>('/posts/' + id + '/metrics/' + channel, 'POST'))
    } catch (e) {
      setError(errorText(e))
    } finally {
      wait(false)
    }
  }
  const labels = {
    views: t('浏览', 'Views'),
    likes: t('喜欢', 'Likes'),
    comments: t('评论', 'Comments'),
    shares: t('转发', 'Shares'),
  }
  return (
    <div className="engagement">
      <button className="link" disabled={loading} onClick={read}>
        <RefreshCw size={13} />
        {loading
          ? t('正在查询…', 'Checking…')
          : data
            ? t('刷新数据', 'Refresh stats')
            : t('查看互动数据', 'View engagement')}
      </button>
      {error && <small className="red">{error}</small>}
      {data && (
        <>
          <div>
            {(Object.keys(labels) as (keyof typeof labels)[]).map(
              (k) =>
                data[k] !== undefined && (
                  <span key={k}>
                    {labels[k]} <b>{data[k]?.toLocaleString()}</b>
                  </span>
                ),
            )}
          </div>
          <small>
            {t('更新于', 'Updated ')} {dateText(data.checkedAt)}
          </small>
        </>
      )}
    </div>
  )
}
export function PostDetails({
  post,
  changed,
  state,
  action,
  close,
  notify,
}: {
  post: Post
  changed: () => Promise<void>
  state: State
  action: (p: Post, a: 'edit' | 'copy' | 'delete' | 'retry' | 'cancel') => void
  close: () => void
  notify: Notice
}) {
  const { status, mediaIds, text } = post
  const [copied, markCopied] = useCopyFeedback()
  const webReady =
    status === 'draft' && post.channelIds.every((id) => state.channels.find((c) => c.id === id)?.webAccount)
  const hasReceipt = post.deliveries.some((d) => d.status === 'published')
  return (
    <Modal title={statuses[status] + t(' · 帖子详情', ' · Post details')} close={close} wide>
      <div className="row between">
        <small>
          {post.scheduledAt ? t('发布计划 ', 'Scheduled ') : t('最后修改 ', 'Edited ')}
          {dateText(post.scheduledAt || post.updatedAt)}
        </small>
        <button
          className="link"
          disabled={!text}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text)
              markCopied()
              notify(t('文案已复制', 'Text copied'))
            } catch {
              notify(t('复制失败，请手动选择正文。', 'Select the text and copy it manually.'), true)
            }
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? t('已复制', 'Copied') : t('复制文案', 'Copy text')}
        </button>
      </div>
      {text && <div className="detailText">{text}</div>}
      {mediaIds.length > 0 && (
        <div className="detailImages">
          {mediaIds.map((id) => {
            const media = state.media.find((m) => m.id === id)
            return (
              media && (
                <div key={id}>
                  <Asset media={media} controls />
                  <a className="link" href={mediaUrl(id) + '?download'}>
                    <Download size={13} />
                    {t('下载素材', 'Download')}
                  </a>
                </div>
              )
            )
          })}
        </div>
      )}
      {post.deliveries.map((d) => (
        <div key={d.channelId} className="delivery">
          <Logo id={d.channelId} size={26} />
          <b>{state.channels.find((c) => c.id === d.channelId)?.name}</b>
          <span>
            {d.status === 'pending'
              ? status === 'draft'
                ? t('尚未排期', 'Unscheduled')
                : t('等待发送', 'Queued')
              : d.status === 'published' && d.channelId === 'local'
                ? t('试发成功 · 仅本机', 'Test completed locally')
                : statuses[d.status]}
          </span>
          {d.url && /^https:\/\//.test(d.url) && (
            <a className="link" href={d.url} target="_blank" rel="noreferrer">
              {t('查看原帖', 'View post')}
              <ExternalLink size={14} />
            </a>
          )}
          {d.publishedAt && <small>{dateText(d.publishedAt)}</small>}
          {d.error && <small className="red">{message(d.error)}</small>}
          {webReady && d.status === 'pending' && (
            <WebAction
              post={post}
              channel={state.channels.find((c) => c.id === d.channelId)!}
              changed={changed}
              notify={notify}
            />
          )}
          {d.status === 'published' &&
            d.remoteId &&
            ['bluesky', 'youtube', 'mastodon'].includes(d.channelId) && (
              <Engagement id={post.id} channel={d.channelId} />
            )}
        </div>
      ))}
      <details className="manual">
        <summary>{t('手动发布到其他平台', 'Post manually on other platforms')}</summary>
        <p>
          {t(
            '复制文案，下载素材，再打开对应平台上传并确认。PostHub 不会自动发送到以下平台。',
            'Copy your text and download your files. Open a creator portal to upload and publish them there.',
          )}
        </p>
        <Manual />
      </details>
      <div className="actions wrap">
        {!['scheduled', 'publishing'].includes(status) && (
          <button
            className="icon red left"
            aria-label={t('删除本地记录', 'Delete local record')}
            title={t('删除本地记录', 'Delete local record')}
            onClick={() => action(post, 'delete')}
          >
            <Trash2 size={17} />
          </button>
        )}
        <a className="btn" href={'/api/posts/' + post.id + '/export'}>
          <Download size={16} />
          {t('导出 ZIP', 'Export ZIP')}
        </a>
        {status === 'scheduled' && (
          <button className="btn" onClick={() => action(post, 'cancel')}>
            <Clock size={15} />
            {t('取消排期', 'Unschedule')}
          </button>
        )}
        {['partial', 'failed'].includes(status) && (
          <button className="btn" onClick={() => action(post, 'retry')}>
            <RefreshCw size={15} />
            {t('重试失败项', 'Retry failed')}
          </button>
        )}
        {['draft', 'scheduled'].includes(status) && !hasReceipt ? (
          <button className="primary" onClick={() => action(post, 'edit')}>
            <Pencil size={15} />
            {t('编辑帖子', 'Edit post')}
          </button>
        ) : (
          <button className="primary" onClick={() => action(post, 'copy')}>
            <Copy size={15} />
            {t('复制为新帖', 'Duplicate')}
          </button>
        )}
      </div>
    </Modal>
  )
}

export function Library({
  media,
  add,
  uploading,
  remove,
  use,
}: {
  media: Media[]
  add: (files: File[]) => void
  uploading: boolean
  remove: (m: Media) => void
  use: (m: Media) => void
}) {
  const [filter, set] = useState('all')
  const [q, search] = useState('')
  const [current, show] = useState<Media>()
  const [limit, load] = useState(36)
  const needle = useDeferredValue(q.trim().toLowerCase())
  useEffect(() => load(36), [filter, needle])
  const searched = media.filter((m) => !needle || m.name.toLowerCase().includes(needle))
  const counts = {
    all: searched.length,
    image: searched.filter((m) => m.mime.startsWith('image')).length,
    video: searched.filter((m) => m.mime.startsWith('video')).length,
  }
  const files = searched.filter((m) => filter === 'all' || m.mime.startsWith(filter))
  const filtered = Boolean(q || filter !== 'all')
  const clear = () => {
    search('')
    set('all')
  }
  return (
    <section className="card panel">
      <div className="toolbar">
        {tabs(
          { all: t('全部素材', 'All media'), image: t('图片', 'Images'), video: t('视频', 'Videos') },
          filter,
          set,
          counts,
        )}
        <div className="row filters">
          <Searchbox placeholder={t('搜索文件名', 'Search files')} value={q} set={search} />
          {filtered && (
            <button
              className="icon clearFilter"
              aria-label={t('清除筛选', 'Clear filters')}
              title={t('清除筛选', 'Clear filters')}
              onClick={clear}
            >
              <X size={16} />
            </button>
          )}
          <Drop compact add={add} busy={uploading} />
        </div>
      </div>
      {files.length ? (
        <div className="collection">
          {files.slice(0, limit).map((m) => (
            <button className="tile" key={m.id} title={m.name} onClick={() => show(m)}>
              <Asset media={m} />
              <b>{m.name}</b>
              <small>
                {m.mime.split('/')[1].toUpperCase()} · {bytes(m.size)}
              </small>
            </button>
          ))}
        </div>
      ) : filtered ? (
        <Blank text={t('没有匹配的素材', 'No matching files')} clear={clear} />
      ) : (
        <div className="blank">
          <ImageIcon size={28} />
          <h3>{t('上传第一份素材', 'Upload your first file')}</h3>
          <Drop add={add} busy={uploading} />
        </div>
      )}
      {files.length > limit && (
        <div className="libraryMore">
          <button className="btn" onClick={() => load((l) => l + 36)}>
            {t('显示更多', 'Show more')} · {limit}/{files.length}
          </button>
        </div>
      )}
      {current && (
        <Modal wide title={current.name} close={() => show(undefined)}>
          <div className="mediaFull">
            <Asset media={current} controls />
          </div>
          <small>
            {bytes(current.size)} · {dateText(current.createdAt)}
          </small>
          <div className="actions wrap">
            <button
              className="icon red left"
              aria-label={t('删除素材', 'Delete file')}
              onClick={() => {
                show(undefined)
                remove(current)
              }}
            >
              <Trash2 size={17} />
            </button>
            <a className="btn" href={mediaUrl(current.id) + '?download'}>
              <Download size={16} />
              {t('下载', 'Download')}
            </a>
            <button
              className="primary"
              onClick={() => {
                show(undefined)
                use(current)
              }}
            >
              <Plus size={16} />
              {t('用于新帖', 'Use in post')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}

function Manual() {
  return (
    <div className="manualLinks">
      {manual().map(([id, name, url]) => (
        <a className="btn" href={url} rel="noreferrer" target="_blank" key={id}>
          <Logo id={id} size={22} />
          {name}
          <ArrowUpRight size={13} />
        </a>
      ))}
    </div>
  )
}

export function Accounts({
  channels,
  changed,
  notify,
}: {
  channels: Channel[]
  changed: () => Promise<void>
  notify: Notice
}) {
  const [current, show] = useState<Channel>()
  const [busy, setBusy] = useState(false)
  const [clear, setClear] = useState(false)
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})
  const configure = async (values: Record<string, FormDataEntryValue> | null) => {
    if (!current || busy) return
    setBusy(true)
    try {
      await api('/channels/' + current.id, 'PUT', { values })
      show(undefined)
      notify(
        values
          ? t(
              '配置已保存，实际权限将在发布时检查。',
              'Settings saved. Permissions are checked when you post.',
            )
          : t('本地配置已移除', 'Local settings removed'),
      )
      await changed()
    } catch (e) {
      notify(errorText(e), true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <section className="card panel">
        <div className="summary">
          <h2>{t('账号与发布方式', 'Accounts and publishing')}</h2>
          <p>
            {t(
              '网页关联用于核对浏览器身份。自动发布需要平台 API 授权，实际权限在发送时检查。',
              'A browser link verifies your signed-in profile. Automatic posting requires API access, checked when you send.',
            )}
          </p>
          <div className="approach">
            <span>
              {t('自动发布', 'Automatic')} · {channels.filter((c) => c.connected && c.id !== 'local').length}
            </span>
            <span>
              {t('已关联网页账号', 'Browser profiles')} · {channels.filter((c) => c.webAccount).length}
            </span>
          </div>
        </div>
        {channels.map((c) => (
          <div className="account" key={c.id}>
            <Logo id={c.id} size={38} />
            <div>
              <b>{c.name}</b>
              <small>{c.description}</small>
              {c.webAccount && (
                <small className="webHandle">
                  <Globe2 size={13} />
                  {c.webAccount.handle} · {t('上次核对', 'Checked')} {dateText(c.webAccount.checkedAt)}
                </small>
              )}
            </div>
            <div className="accountStatus">
              {c.connected ? (
                <span className="configured">
                  <Check size={15} />
                  {c.id === 'local' ? t('可用', 'Available') : c.handle || t('已配置', 'Configured')}
                </span>
              ) : c.webAccount ? (
                <small className="webTag">{t('网页已关联', 'Browser linked')}</small>
              ) : (
                <small>{t('未配置', 'Not configured')}</small>
              )}
            </div>
            {c.fields || c.webHome ? (
              <button
                className="btn"
                onClick={() => {
                  setClear(false)
                  setRevealed({})
                  show(c)
                }}
              >
                {c.connected || c.webAccount ? t('管理', 'Manage') : t('配置', 'Set up')}
              </button>
            ) : (
              <div />
            )}
          </div>
        ))}
      </section>
      <section className="card summary manualCard">
        <h2>{t('手动发布', 'Manual publishing')}</h2>
        <p>
          {t(
            '在帖子详情中复制文案、导出 ZIP，前往以下创作中心自行上传和发布。',
            'Copy your text and export the ZIP from post details, then finish posting in a creator portal.',
          )}
        </p>
        <Manual />
      </section>
      {current && (
        <Modal
          title={current.name + t(' · 渠道设置', ' · Channel settings')}
          wide
          close={() => !busy && show(undefined)}
        >
          <p>{current.description}</p>
          {current.webHome && (
            <WebSettings channel={current} changed={changed} notify={notify} close={() => show(undefined)} />
          )}
          {current.id === 'bluesky' && !current.fromEnv && !current.saved && (
            <BlueskyLogin channel={current} changed={changed} notify={notify} close={() => show(undefined)} />
          )}
          {current.fields && !current.oauth && (
            <>
              {current.id !== 'bluesky' && (
                <>
                  <div className="authDivider" />
                  <h3>{t('自动发布配置', 'Automatic publishing')}</h3>
                </>
              )}

              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href={
                  docs +
                  (['instagram', 'facebook', 'threads', 'linkedin', 'pinterest'].includes(current.id)
                    ? 'social'
                    : 'connections') +
                  '.md'
                }
              >
                <BookOpen size={15} />
                {t('查看平台配置指南', 'View setup guide')}
                <ArrowUpRight size={14} />
              </a>
              {current.fromEnv ? (
                <p>
                  {t(
                    '这个渠道由环境变量管理，请在本机更新环境变量并重启服务。',
                    'This channel uses environment variables. Update them locally and restart PostHub.',
                  )}
                </p>
              ) : clear ? (
                <>
                  <p>
                    {t('确认从本机移除', 'Remove local settings for ')} {current.name}{' '}
                    {t(
                      '配置？此操作不会撤销平台侧授权。',
                      '? This will keep the platform authorization in place.',
                    )}
                  </p>
                  <div className="actions">
                    <button className="btn" onClick={() => setClear(false)}>
                      {t('取消', 'Cancel')}
                    </button>
                    <button className="danger" disabled={busy} onClick={() => configure(null)}>
                      {t('确认移除', 'Remove')}
                    </button>
                  </div>
                </>
              ) : (
                <form
                  autoComplete="off"
                  onSubmit={(e) => {
                    e.preventDefault()
                    configure(Object.fromEntries(new FormData(e.currentTarget)))
                  }}
                >
                  {current.fields?.map((field) => {
                    const meta = fieldMeta(field)
                    const secret = /PASSWORD|TOKEN|SECRET/.test(field)
                    const control = current.id + '-' + field
                    const hint = control + '-hint'
                    return (
                      <div className="channelField" key={field}>
                        <label className="fieldTitle" htmlFor={control}>
                          {meta.label}
                          <code>{field}</code>
                        </label>
                        {field === 'YOUTUBE_PRIVACY_STATUS' ? (
                          <select id={control} name={field} aria-describedby={hint}>
                            <option value="private">{t('私享', 'Private')}</option>
                            <option value="unlisted">{t('不公开列出', 'Unlisted')}</option>
                            <option value="public">{t('公开', 'Public')}</option>
                          </select>
                        ) : (
                          <span className="secretField">
                            <input
                              id={control}
                              type={secret && !revealed[field] ? 'password' : 'text'}
                              autoComplete="off"
                              autoCapitalize="off"
                              spellCheck={false}
                              name={field}
                              placeholder={meta.placeholder}
                              aria-describedby={hint}
                              maxLength={8000}
                              required
                            />
                            {secret && (
                              <button
                                type="button"
                                className="icon"
                                aria-label={
                                  (revealed[field] ? t('隐藏 ', 'Hide ') : t('显示 ', 'Show ')) + meta.label
                                }
                                title={
                                  (revealed[field] ? t('隐藏 ', 'Hide ') : t('显示 ', 'Show ')) + meta.label
                                }
                                onClick={() => setRevealed((prev) => ({ ...prev, [field]: !prev[field] }))}
                              >
                                {revealed[field] ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            )}
                          </span>
                        )}
                        <small className="fieldHint" id={hint}>
                          {meta.hint}
                        </small>
                      </div>
                    )
                  })}
                  <p className="hint">
                    <KeyRound size={16} />
                    {t(
                      '配置以明文存入本机数据目录的 channels.json，权限 0600。请只在个人设备上使用。保存会替换该渠道全部配置。',
                      'PostHub stores these values in plain text in channels.json with mode 0600. Use a personal device. Saving replaces all settings for this channel.',
                    )}
                  </p>
                  <div className="actions">
                    {current.saved && (
                      <button
                        type="button"
                        className="btn red left"
                        disabled={busy}
                        onClick={() => setClear(true)}
                      >
                        {t('移除配置', 'Remove settings')}
                      </button>
                    )}
                    <button className="primary" disabled={busy}>
                      {t('保存配置', 'Save settings')}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </Modal>
      )}
    </>
  )
}
export function Guide() {
  return (
    <section className="card guide">
      <h2>
        <CloudOff />
        {t('先在本机试发', 'Start with a local test')}
      </h2>
      <p>
        {t(
          '选择「本地试发」，写下内容，或在预览中点「使用此图」。确认后，打开「全部帖子」查看试发记录。示例配图只在手动添加后才会随帖发布。',
          'Choose Local test and enter some text. Click Use image to attach the sample. Confirm your test and check the result in All posts. Nothing is sent to a social network.',
        )}
      </p>
      <h2>
        <KeyRound />
        {t('配置社交账号', 'Connect social accounts')}
      </h2>
      <p>
        {t(
          '在「渠道管理」按平台填写自己的凭据，或在项目目录中设置 .env 后重启服务。配置不会从 HubPost 迁移。每个渠道的素材类型、字数限制和可见性可能不同。',
          'Configure each platform in Channels or set environment variables and restart PostHub. Accounts are independent of HubPost. Media types, character limits and visibility vary by channel.',
        )}
      </p>
      <h2>
        <Clock />
        {t('安排多平台发布', 'Schedule across platforms')}
      </h2>
      <p>
        {t(
          '选择多个渠道，上传素材，在编辑器底部选择时间并确认发布。也可以点击「发布日历」中的未来日期创作。排期按浏览器本地时区设置，保存在本机。关闭网页后服务仍能执行，电脑睡眠或服务关闭期间的任务会在恢复后补发。',
          'Choose channels, attach media, and set a time at the bottom of the editor. You can also pick a date on the calendar. PostHub uses your browser’s time zone. You can close the tab while the server runs. If the computer sleeps, overdue posts are sent when it wakes.',
        )}
      </p>
      <h2>
        <RefreshCw />
        {t('检查结果', 'Check delivery')}
      </h2>
      <p>
        {t(
          '在帖子详情中逐个检查渠道。若网络中断，先查看平台上是否已发出，以免重复发送。失败项可以单独重试。删除本机记录不会撤回已发送的帖子。',
          'Check each channel in post details. After a connection loss, check the platform before retrying to avoid duplicates. Deleting a local record leaves published posts online.',
        )}
      </p>
      <h2>
        <Link2 />
        {t('使用 AI 助手', 'Use an AI assistant')}
      </h2>
      <p>
        {t(
          '通过 MCP 使用 Codex 核对浏览器账号、准备多平台草稿，或查看已发布内容。网页辅助模式会先核对当前账号。只有拿到真实作品链接后，才能将网页发布登记为成功。',
          'Connect Codex via MCP to check profiles, prepare drafts and review posts. Browser posting checks your signed-in profile first. Only record success after the platform provides a published URL.',
        )}
      </p>
      <div className="manualLinks">
        {[
          [t('连接账号', 'Accounts'), 'connections'],
          [t('更多平台', 'More platforms'), 'social'],
          [t('MCP 设置', 'MCP setup'), 'mcp'],
        ].map(([label, page]) => (
          <a className="btn" href={docs + page + '.md'} target="_blank" rel="noreferrer" key={page}>
            {label}
            <ArrowUpRight size={14} />
          </a>
        ))}
      </div>
    </section>
  )
}
