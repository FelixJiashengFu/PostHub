import { useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  CloudOff,
  Copy,
  Download,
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
  type State,
  type Post,
  type Media,
  type Channel,
} from './shared'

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
        <button aria-label="清空搜索" onClick={() => set('')}>
          <X size={14} />
        </button>
      )}
    </div>
  )
}
function Blank({ text, start }: { text: string; start?: () => void }) {
  return (
    <div className="blank">
      <FileText size={30} />
      <h3>{text}</h3>
      {start && (
        <button className="primary" onClick={start}>
          <Plus size={16} />
          新建帖子
        </button>
      )}
    </div>
  )
}
function tabs(keys: Record<string, string>, key: string, select: (v: string) => void) {
  return (
    <div className="tabs">
      {Object.entries(keys).map(([v, label]) => (
        <button aria-pressed={key === v} key={v} onClick={() => select(v)}>
          {label}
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
  const posts = state.posts.filter(
    (p) =>
      (filter === 'all' ||
        p.status === filter ||
        (filter === 'failed' && p.status === 'partial') ||
        (filter === 'scheduled' && p.status === 'publishing')) &&
      (!channel || p.channelIds.includes(channel)) &&
      p.text.toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <section className="card panel">
      <div className="toolbar">
        {tabs(
          { all: '全部', draft: '草稿', scheduled: '待发布', published: '已发布', failed: '失败' },
          filter,
          set,
        )}
        <div className="row filters">
          <select aria-label="筛选渠道" value={channel} onChange={(e) => select(e.target.value)}>
            <option value="">所有渠道</option>
            {state.channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Searchbox placeholder="搜索帖子" value={query} set={search} />
        </div>
      </div>
      {!posts.length ? (
        <Blank
          text={
            channel || query ? '没有匹配的帖子' : filter === 'draft' ? '草稿箱还是空的' : '这里还没有帖子'
          }
          start={!query && !channel && filter !== 'failed' ? start : undefined}
        />
      ) : (
        posts.map((p) => {
          const media = state.media.find((m) => m.id === p.mediaIds[0])
          return (
            <button className="postRow" key={p.id} onClick={() => open(p)}>
              <span className="square">{media ? <Asset media={media} /> : <FileText size={21} />}</span>
              <span className="excerpt">
                <b>{p.text || media?.name || '无文字内容'}</b>
                <small>
                  {p.status === 'draft' ? '上次编辑 ' : p.status === 'scheduled' ? '计划于 ' : ''}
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
                  ? '已试发'
                  : statuses[p.status]}
              </span>
              <ChevronRight size={17} />
            </button>
          )
        })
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
  const labels = { views: '浏览', likes: '喜欢', comments: '评论', shares: '转发' }
  return (
    <div className="engagement">
      <button className="link" disabled={loading} onClick={read}>
        <RefreshCw size={13} />
        {loading ? '正在查询…' : data ? '刷新数据' : '查看互动数据'}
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
          <small>更新于 {dateText(data.checkedAt)}</small>
        </>
      )}
    </div>
  )
}
export function PostDetails({
  post,
  state,
  action,
  close,
  notify,
}: {
  post: Post
  state: State
  action: (p: Post, a: 'edit' | 'copy' | 'delete' | 'retry' | 'cancel') => void
  close: () => void
  notify: Notice
}) {
  const { status, mediaIds, text } = post
  return (
    <Modal title={statuses[status] + ' · 帖子详情'} close={close} wide>
      <div className="row between">
        <small>
          {post.scheduledAt ? '发布计划 ' : '最后修改 '}
          {dateText(post.scheduledAt || post.updatedAt)}
        </small>
        <button
          className="link"
          disabled={!text}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text)
              notify('文案已复制')
            } catch {
              notify('复制失败，请手动选择正文。', true)
            }
          }}
        >
          <Copy size={15} />
          复制文案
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
                    下载素材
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
                ? '尚未排期'
                : '等待发送'
              : d.status === 'published' && d.channelId === 'local'
                ? '试发成功 · 仅本机'
                : statuses[d.status]}
          </span>
          {d.url && /^https:\/\//.test(d.url) && (
            <a className="link" href={d.url} target="_blank" rel="noreferrer">
              查看原帖
              <ExternalLink size={14} />
            </a>
          )}
          {d.publishedAt && <small>{dateText(d.publishedAt)}</small>}
          {d.error && <small className="red">{d.error}</small>}
          {d.status === 'published' && ['bluesky', 'youtube', 'mastodon'].includes(d.channelId) && (
            <Engagement id={post.id} channel={d.channelId} />
          )}
        </div>
      ))}
      <details className="manual">
        <summary>手动发布到其他平台</summary>
        <p>复制文案，下载素材，再打开对应平台上传并确认。PostHub 不会自动发送到以下平台。</p>
        <Manual />
      </details>
      <div className="actions wrap">
        {!['scheduled', 'publishing'].includes(status) && (
          <button
            className="icon red left"
            aria-label="删除本地记录"
            title="删除本地记录"
            onClick={() => action(post, 'delete')}
          >
            <Trash2 size={17} />
          </button>
        )}
        <a className="btn" href={'/api/posts/' + post.id + '/export'}>
          <Download size={16} />
          导出 ZIP
        </a>
        {status === 'scheduled' && (
          <button className="btn" onClick={() => action(post, 'cancel')}>
            <Clock size={15} />
            取消排期
          </button>
        )}
        {['partial', 'failed'].includes(status) && (
          <button className="btn" onClick={() => action(post, 'retry')}>
            <RefreshCw size={15} />
            重试失败项
          </button>
        )}
        {['draft', 'scheduled'].includes(status) ? (
          <button className="primary" onClick={() => action(post, 'edit')}>
            <Pencil size={15} />
            编辑帖子
          </button>
        ) : (
          <button className="primary" onClick={() => action(post, 'copy')}>
            <Copy size={15} />
            复制为新帖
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
  const files = media.filter(
    (m) =>
      (filter === 'all' || m.mime.startsWith(filter)) &&
      m.name.toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <section className="card panel">
      <div className="toolbar">
        {tabs({ all: '全部素材', image: '图片', video: '视频' }, filter, set)}
        <div className="row filters">
          <Searchbox placeholder="搜索文件名" value={q} set={search} />
          <Drop compact add={add} busy={uploading} />
        </div>
      </div>
      {files.length ? (
        <div className="collection">
          {files.map((m) => (
            <button className="tile" key={m.id} onClick={() => show(m)}>
              <Asset media={m} />
              <b>{m.name}</b>
              <small>
                {m.mime.split('/')[1].toUpperCase()} · {bytes(m.size)}
              </small>
            </button>
          ))}
        </div>
      ) : q || filter !== 'all' ? (
        <Blank text="没有匹配的素材" />
      ) : (
        <div className="blank">
          <ImageIcon size={28} />
          <h3>上传第一份素材</h3>
          <Drop add={add} busy={uploading} />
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
              aria-label="删除素材"
              onClick={() => {
                show(undefined)
                remove(current)
              }}
            >
              <Trash2 size={17} />
            </button>
            <a className="btn" href={mediaUrl(current.id) + '?download'}>
              <Download size={16} />
              下载
            </a>
            <button
              className="primary"
              onClick={() => {
                show(undefined)
                use(current)
              }}
            >
              <Plus size={16} />
              用于新帖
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
      {manual.map(([id, name, url]) => (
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
  const configure = async (values: Record<string, FormDataEntryValue> | null) => {
    if (!current || busy) return
    setBusy(true)
    try {
      await api('/channels/' + current.id, 'PUT', { values })
      show(undefined)
      notify(values ? '配置已保存，实际权限将在发布时检查。' : '本地配置已移除')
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
          <h2>自动发布</h2>
          <p>每个平台可配置一个账号。状态表示本机已填写配置，实际授权由平台在发送时检查。</p>
        </div>
        {channels.map((c) => (
          <div className="account" key={c.id}>
            <Logo id={c.id} size={38} />
            <div>
              <b>{c.name}</b>
              <small>{c.description}</small>
            </div>
            {c.connected ? (
              <span className="configured">
                <Check size={15} />
                {c.id === 'local' ? '可用' : c.handle || '已配置'}
              </span>
            ) : (
              <small>未配置</small>
            )}
            {c.fields ? (
              <button
                className="btn"
                onClick={() => {
                  setClear(false)
                  show(c)
                }}
              >
                {c.connected ? '管理' : '配置'}
              </button>
            ) : (
              <div />
            )}
          </div>
        ))}
      </section>
      <section className="card summary manualCard">
        <h2>手动发布</h2>
        <p>在帖子详情中复制文案、导出 ZIP，前往以下创作中心自行上传和发布。</p>
        <Manual />
      </section>
      {current && (
        <Modal title={current.name + ' · 渠道设置'} close={() => !busy && show(undefined)}>
          <p>{current.description}</p>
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
            查看平台配置指南
            <ArrowUpRight size={14} />
          </a>
          {current.fromEnv ? (
            <p>这个渠道由环境变量管理，请在本机更新环境变量并重启服务。</p>
          ) : clear ? (
            <>
              <p>确认从本机移除 {current.name} 配置？此操作不会撤销平台侧授权。</p>
              <div className="actions">
                <button className="btn" onClick={() => setClear(false)}>
                  取消
                </button>
                <button className="danger" disabled={busy} onClick={() => configure(null)}>
                  确认移除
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
              {current.fields?.map((field) => (
                <label key={field}>
                  {field}
                  {field === 'YOUTUBE_PRIVACY_STATUS' ? (
                    <select name={field}>
                      <option value="private">私享</option>
                      <option value="unlisted">不公开列出</option>
                      <option value="public">公开</option>
                    </select>
                  ) : (
                    <input
                      type={/PASSWORD|TOKEN|SECRET/.test(field) ? 'password' : 'text'}
                      autoComplete="off"
                      name={field}
                      maxLength={8000}
                      required
                    />
                  )}
                </label>
              ))}
              <p className="hint">
                <KeyRound size={16} />
                配置以明文存入本机数据目录的 channels.json，权限
                0600。请只在个人设备上使用。保存会替换该渠道全部配置。
              </p>
              <div className="actions">
                {current.saved && (
                  <button
                    type="button"
                    className="btn red left"
                    disabled={busy}
                    onClick={() => setClear(true)}
                  >
                    移除配置
                  </button>
                )}
                <button className="primary" disabled={busy}>
                  保存配置
                </button>
              </div>
            </form>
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
        先在本机试发
      </h2>
      <p>
        选择「本地试发」，写下内容，或在预览中点「使用此图」。确认后，打开「全部帖子」查看试发记录。示例配图只在手动添加后才会随帖发布。
      </p>
      <h2>
        <KeyRound />
        配置社交账号
      </h2>
      <p>
        在「渠道管理」按平台填写自己的凭据，或在项目目录中设置 .env 后重启服务。配置不会从 HubPost
        迁移。每个渠道的素材类型、字数限制和可见性可能不同。
      </p>
      <h2>
        <Clock />
        安排多平台发布
      </h2>
      <p>
        选择多个渠道，上传素材，在编辑器底部选择时间并确认发布。也可以点击「发布日历」中的未来日期创作。排期按浏览器本地时区设置，保存在本机。关闭网页后服务仍能执行，电脑睡眠或服务关闭期间的任务会在恢复后补发。
      </p>
      <h2>
        <RefreshCw />
        检查结果
      </h2>
      <p>
        在帖子详情中逐个检查渠道。若网络中断，先查看平台上是否已发出，以免重复发送。失败项可以单独重试。删除本机记录不会撤回已发送的帖子。
      </p>
      <h2>
        <Link2 />
        使用 AI 助手
      </h2>
      <p>
        可选的 MCP 服务支持通过 Codex
        等客户端查询帖子和管理草稿。排期和发布工具默认关闭。请只给可信客户端访问权限。
      </p>
      <div className="manualLinks">
        {[
          ['连接账号', 'connections'],
          ['更多平台', 'social'],
          ['MCP 设置', 'mcp'],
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
