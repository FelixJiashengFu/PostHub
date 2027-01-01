import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Feather,
  CalendarDays,
  Layers3,
  Image,
  ChartNoAxesCombined,
  Settings2,
  BookOpen,
  ChevronRight,
  PanelLeft,
  Plus,
  FilePenLine,
  LoaderCircle,
  CheckCircle2,
  CircleAlert,
  Menu,
  X,
  FolderOpen,
  Globe2,
} from 'lucide-react'
import { api, Modal, localTime, errorText, type State, type Media, type Post } from './shared'
import { Composer } from './Composer'
import { Accounts, History, Library, PostDetails, Guide } from './Panels'
import { Calendar, Stats } from './Calendar'
import './style.css'

const pages = {
  compose: '创作台',
  calendar: '发布日历',
  posts: '全部帖子',
  media: '素材库',
  stats: '发布统计',
  accounts: '渠道管理',
  guide: '使用指南',
}
const icons = {
  compose: Feather,
  calendar: CalendarDays,
  posts: Layers3,
  media: Image,
  stats: ChartNoAxesCombined,
  accounts: Settings2,
  guide: BookOpen,
}
type Page = keyof typeof pages
export type Editor = {
  text: string
  channelIds: string[]
  mediaIds: string[]
  when: string
  id?: string
  version?: string
}
const empty = (): Editor => ({ text: '', channelIds: ['local'], mediaIds: [], when: '' })
function App() {
  const [state, setState] = useState<State>({ channels: [], posts: [], media: [] })
  const [online, setOnline] = useState<boolean>()
  const [page, setPage] = useState<Page>('compose')
  const [profile, setProfile] = useState(false)
  const [name, setName] = useState(() => localStorage.getItem('posthub-name') || 'PostHub')
  const [compact, setCompact] = useState(false)
  const [menu, setMenu] = useState(false)
  const [draftFilter, setDraftFilter] = useState(false)
  const [current, setCurrent] = useState('')
  const [editor, setEditor] = useState<Editor>(empty)
  const [notice, setNotice] = useState({ message: '', error: false })
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [confirm, setConfirm] = useState<{
    title: string
    message: string
    ok: string
    run: () => Promise<void>
    danger?: boolean
  }>()
  const latest = useRef(0)
  const timer = useRef<number>(0)
  const notify = (message: string, error = false) => {
    clearTimeout(timer.current)
    setNotice({ message, error })
    timer.current = window.setTimeout(() => setNotice({ message: '', error: false }), error ? 5500 : 2800)
  }
  const refresh = useCallback(async () => {
    const seq = ++latest.current
    try {
      const data = await api<State>('/state')
      if (seq === latest.current) {
        setState(data)
        setOnline(true)
      }
    } catch {
      if (seq === latest.current) setOnline(false)
    }
  }, [])
  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 5000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])
  useEffect(() => {
    document.title = pages[page] + ' · PostHub'
    window.scrollTo(0, 0)
  }, [page])
  useEffect(() => {
    if (!editor.text && !editor.mediaIds.length && !editor.when) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [editor])
  function go(next: Page, drafts = false) {
    setPage(next)
    setDraftFilter(drafts)
    setMenu(false)
  }
  function begin(next: Editor = empty()) {
    const apply = () => {
      setEditor(next)
      setCurrent('')
      go('compose')
    }
    if (editor.text || editor.mediaIds.length || editor.when || editor.id) {
      setConfirm({
        title: '替换编辑中的内容？',
        message: '未保存的修改会丢失，已保存的帖子不受影响。',
        ok: '继续',
        run: async () => apply(),
      })
    } else apply()
  }
  async function execute(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await fn()
      setConfirm(undefined)
      await refresh()
    } catch (err) {
      setConfirm(undefined)
      notify(errorText(err), true)
    } finally {
      setBusy(false)
    }
  }
  async function upload(files: File[], attach: boolean) {
    if (uploading || !files.length) return
    if (attach && files.length + editor.mediaIds.length > 10) return notify('每篇最多添加 10 份素材。', true)
    setUploading(true)
    const ids: string[] = []
    try {
      for (const file of files) {
        if (file.size > 1024 ** 3) throw new Error('单个文件最大 1 GB。')
        const data = new FormData()
        data.append('name', file.name)
        data.append('file', file)
        ids.push((await api<Media>('/media', 'POST', data)).id)
      }
      notify(attach ? '已添加到帖子，并存入素材库' : '已存入素材库')
    } catch (e) {
      notify(errorText(e) + (ids.length ? ' 已上传 ' + ids.length + ' 份。' : ''), true)
    } finally {
      await refresh()
      if (attach && ids.length)
        setEditor((prev) => ({ ...prev, mediaIds: [...prev.mediaIds, ...ids].slice(0, 10) }))
      setUploading(false)
    }
  }
  const shown = state.posts.find((post) => post.id === current)
  const editing = state.posts.find((post) => post.id === editor.id)
  const selected = state.channels.filter((c) => editor.channelIds.includes(c.id))
  function save(draft: boolean) {
    if (!editor.text.trim() && !editor.mediaIds.length) return notify('请写点内容或添加素材。', true)
    if (!draft) {
      if (!selected.length) return notify('请选择发布渠道。', true)
      if (selected.some((c) => !c.connected))
        return notify('所选渠道尚未配置，请前往渠道管理或先存为草稿。', true)
      if (editor.when && !(new Date(editor.when).getTime() > Date.now()))
        return notify('请选择未来的时间，或切换为立即发布。', true)
    }
    const run = async () => {
      if (!draft && editor.when && new Date(editor.when).getTime() <= Date.now())
        throw new Error('这个时间已过，请重新选择。')
      const { id, text, channelIds, mediaIds, version } = editor
      const scheduledAt = draft
        ? null
        : editor.when
          ? new Date(editor.when).toISOString()
          : new Date().toISOString()
      const post = await api<Post>(
        id ? '/posts/' + id : '/posts',
        id ? 'PUT' : 'POST',
        { text, channelIds, mediaIds, scheduledAt },
        version,
      )
      setEditor(empty())
      go('posts', draft)
      notify(draft ? '草稿已保存' : editor.when ? '已加入发布日历' : '已加入发布队列')
      if (!draft && !editor.when) {
        setCurrent(post.id)
        window.setTimeout(refresh, 350)
      }
    }
    if (draft && editing?.status !== 'scheduled') return execute(run)
    const local = selected.every((c) => c.id === 'local')
    const action = draft
      ? '取消排期并存为草稿'
      : editor.when
        ? '确认定时发布'
        : local
          ? '确认本地试发'
          : '确认立即发布'
    const list = selected.map((c) => c.name + (c.handle ? '（' + c.handle + '）' : '')).join('、')
    setConfirm({
      title: action,
      message: draft
        ? '原定的发布时间将被取消。'
        : (editor.when ? new Date(editor.when).toLocaleString('zh-CN') + ' · ' : '') +
          list +
          '。' +
          (local
            ? '只在本机记录，不会发到社交平台。'
            : '将使用上述渠道当前配置的账号发送，请确认账号与可见性。') +
          (editor.when ? ' 到点需保持服务运行，关机期间错过的任务会在重启后补发。' : ''),
      ok: action,
      run,
    })
  }
  function details(p: Post) {
    setCurrent(p.id)
  }
  function deleteFile(m: Media) {
    if (editor.mediaIds.includes(m.id)) return notify('请先从当前编辑内容中移除这份素材。', true)
    setConfirm({
      title: '删除素材？',
      message: m.name + ' 将从本机素材库移除。',
      ok: '删除',
      danger: true,
      run: async () => {
        await api('/media/' + m.id, 'DELETE')
        notify('素材已删除')
      },
    })
  }
  function postAction(post: Post, action: 'edit' | 'copy' | 'delete' | 'retry' | 'cancel') {
    const { text, channelIds, mediaIds, id, scheduledAt, updatedAt } = post
    if (action === 'edit' || action === 'copy')
      return begin({
        text,
        channelIds,
        mediaIds,
        when: action === 'edit' && scheduledAt ? localTime(new Date(scheduledAt)) : '',
        ...(action === 'edit' ? { id, version: updatedAt } : {}),
      })
    const label = { delete: '删除本地记录', retry: '重试失败的渠道', cancel: '取消排期' }[action]
    const message = {
      delete: '本机将删除这条帖子及其发布记录，素材库和各平台上的内容会保留。',
      retry: '请先核对平台记录，避免重复发布。将使用当前账号重试失败的渠道。',
      cancel: '帖子会转为草稿，不再自动发送。',
    }[action]
    setConfirm({
      title: label + '？',
      message,
      ok: label,
      danger: action === 'delete',
      run: async () => {
        if (action === 'cancel')
          await api('/posts/' + id, 'PUT', { text, channelIds, mediaIds, scheduledAt: null }, updatedAt)
        else if (action === 'retry') await api('/posts/' + id + '/retry', 'POST')
        else await api('/posts/' + id, 'DELETE')
        if (id === editor.id) setEditor((prev) => ({ ...prev, id: undefined, version: undefined, when: '' }))
        if (action === 'delete') setCurrent('')
        notify(
          action === 'cancel'
            ? '已取消排期，帖子已转为草稿'
            : action === 'retry'
              ? '失败项已重新加入队列'
              : '已删除本机记录',
        )
      },
    })
  }
  const shared = {
    posts: state.posts,
    channels: state.channels,
    open: details,
    newAt: (date: Date) => begin({ ...empty(), when: localTime(date) }),
  }
  const drafts = state.posts.filter((p) => p.status === 'draft').length
  const waiting = state.posts.filter((p) => p.status === 'scheduled').length
  const profileButton = (
    <button className="person" onClick={() => setProfile(true)}>
      <span className="avatar">{Array.from(name)[0].toUpperCase()}</span>
      <span className="profileText">
        <b>{name}</b>
        <small>个人工作区</small>
      </span>
      <ChevronRight size={16} />
    </button>
  )
  return (
    <div className={'app ' + (compact ? 'compact ' : '') + (menu ? 'expanded' : '')}>
      {menu && <button className="veil" aria-label="收起菜单" onClick={() => setMenu(false)} />}
      <aside>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          <strong>PostHub</strong>
          <button className="mobile icon" onClick={() => setMenu(false)} aria-label="关闭菜单">
            <X size={18} />
          </button>
        </div>
        <nav aria-label="主要导航">
          {(Object.keys(pages) as Page[]).map((key) => {
            const Icon = icons[key]
            return (
              <div key={key}>
                {key === 'accounts' && <div className="navLine" />}
                <button
                  onClick={() => go(key)}
                  title={pages[key]}
                  aria-label={pages[key]}
                  aria-current={page === key ? 'page' : undefined}
                >
                  <Icon size={19} />
                  <span>{pages[key]}</span>
                  {key === 'calendar' && waiting > 0 && <small>{waiting}</small>}
                </button>
              </div>
            )
          })}
        </nav>
        <div className="asideBottom">
          <a
            className="repo"
            href="https://github.com/FelixJiashengFu/PostHub"
            target="_blank"
            rel="noreferrer"
            aria-label="PostHub GitHub 仓库"
          >
            <FolderOpen size={17} />
            <span>GitHub 仓库</span>
          </a>
          {profileButton}
        </div>
      </aside>
      <div className="shell">
        <header className="row between">
          <div className="row crumb">
            <button className="icon desktop" aria-label="切换侧栏" onClick={() => setCompact(!compact)}>
              <PanelLeft size={18} />
            </button>
            <button className="icon mobile" aria-label="打开菜单" onClick={() => setMenu(true)}>
              <Menu size={21} />
            </button>
            <i />
            <span className="desktop">个人工作区</span>
            <strong className="mobile">PostHub</strong>
            <ChevronRight size={14} />
            <b>{pages[page]}</b>
          </div>
          <div className="row connection">
            <span className={'dot ' + (online ? 'ok' : '')} />
            {online ? '本机服务在线' : online === undefined ? '连接中' : '服务离线'}
            <i />
            <div className="row zone">
              <Globe2 size={15} />
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </div>
          </div>
        </header>
        <main>
          {online === false && (
            <div role="alert" className="alert">
              无法连接本机服务，请确认 PostHub 正在运行。
              <button className="link" onClick={refresh}>
                重新连接
              </button>
            </div>
          )}
          <div className="row between heading">
            <h1>{page === 'compose' ? (editor.id ? '编辑帖子' : '新建帖子') : pages[page]}</h1>
            {page === 'compose' ? (
              <button className="btn" onClick={() => go('posts', true)}>
                <FilePenLine size={16} />
                草稿箱<span className="count">{drafts}</span>
              </button>
            ) : page === 'media' ? null : (
              <button className="primary" onClick={() => begin()}>
                <Plus size={18} />
                新建帖子
              </button>
            )}
          </div>
          {online === undefined ? (
            <div className="loading">
              <LoaderCircle />
            </div>
          ) : (
            <>
              {page === 'compose' && (
                <Composer
                  {...{ state, name, editor, setEditor, uploading, busy, save, notify }}
                  reset={() => begin()}
                  manage={() => go('accounts')}
                  add={(files) => upload(files, true)}
                />
              )}
              {page === 'posts' && (
                <History
                  key={String(draftFilter)}
                  state={state}
                  drafts={draftFilter}
                  open={details}
                  start={() => begin()}
                />
              )}
              {page === 'calendar' && <Calendar {...shared} />}
              {page === 'stats' && <Stats {...shared} />}
              {page === 'media' && (
                <Library
                  media={state.media}
                  remove={deleteFile}
                  add={(files) => upload(files, false)}
                  uploading={uploading}
                  use={(m) => begin({ ...empty(), mediaIds: [m.id] })}
                />
              )}
              {page === 'accounts' && (
                <Accounts channels={state.channels} changed={refresh} notify={notify} />
              )}
              {page === 'guide' && <Guide />}
            </>
          )}
        </main>
      </div>
      {shown && (
        <PostDetails
          post={shown}
          state={state}
          close={() => setCurrent('')}
          action={postAction}
          notify={notify}
        />
      )}
      {profile && (
        <Modal title="个人工作区" close={() => setProfile(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const value = String(new FormData(e.currentTarget).get('name')).trim() || 'PostHub'
              localStorage.setItem('posthub-name', value)
              setName(value)
              setProfile(false)
            }}
          >
            <label>
              预览显示名称
              <input name="name" defaultValue={name} maxLength={24} required />
            </label>
            <p>仅在当前浏览器显示。实际发布时，将使用平台账号名称。</p>
            <div className="actions">
              <button className="primary">保存</button>
            </div>
          </form>
        </Modal>
      )}
      {confirm && (
        <Modal title={confirm.title} close={() => !busy && setConfirm(undefined)}>
          <p>{confirm.message}</p>
          <div className="actions">
            <button className="btn" disabled={busy} onClick={() => setConfirm(undefined)}>
              取消
            </button>
            <button
              className={confirm.danger ? 'danger' : 'primary'}
              disabled={busy}
              onClick={() => execute(confirm.run)}
            >
              {busy ? '处理中…' : confirm.ok}
            </button>
          </div>
        </Modal>
      )}
      {notice.message && <Toast {...notice} />}
    </div>
  )
}
function Toast({ message, error }: { message: string; error: boolean }) {
  const [dest, setDest] = useState<Element>(document.body)
  useEffect(() => {
    const update = () =>
      setDest(Array.from(document.querySelectorAll('dialog[open]')).at(-1) || document.body)
    update()
    const observer = new MutationObserver(update)
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
    })
    return () => observer.disconnect()
  }, [])
  return createPortal(
    <div className={'toast ' + (error ? 'issue' : '')} role="status">
      {error ? <CircleAlert size={18} /> : <CheckCircle2 size={18} />}
      {message}
    </div>,
    dest,
  )
}
createRoot(document.getElementById('root')!).render(<App />)
