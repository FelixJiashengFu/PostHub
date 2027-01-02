import { t, locale, useLanguage, switchLanguage, localized } from './i18n'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useRef, useState, useMemo } from 'react'
import {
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
  Droplets,
} from 'lucide-react'
import { api, Modal, localTime, errorText, type State, type Media, type Post } from './shared'
import { Composer } from './Composer'

import { Navigation, pageNames, type Page } from './Navigation'
import './style.css'
import './workspace.css'

import { History, Accounts, Library, PostDetails, Guide } from './Panels'
import { Calendar, Stats } from './Calendar'

export type Editor = {
  text: string
  channelIds: string[]
  mediaIds: string[]
  when: string
  id?: string
  version?: string
}
const empty = (): Editor => ({ text: '', channelIds: ['local'], mediaIds: [], when: '' })
const resumeEditor = (): Editor => {
  try {
    const e = JSON.parse(sessionStorage.getItem('posthub-editor') || 'null')
    if (
      e &&
      typeof e.text === 'string' &&
      typeof e.when === 'string' &&
      Array.isArray(e.mediaIds) &&
      Array.isArray(e.channelIds) &&
      [...e.mediaIds, ...e.channelIds].every((id) => typeof id === 'string') &&
      (!e.id || (typeof e.id === 'string' && typeof e.version === 'string'))
    )
      return e
  } catch {}
  return empty()
}
function App() {
  const lang = useLanguage()
  const pages = pageNames()
  const [raw, setState] = useState<State>({ channels: [], posts: [], media: [] })
  const state = useMemo(() => ({ ...raw, channels: raw.channels.map(localized) }), [raw, lang])
  const [online, setOnline] = useState<boolean>()
  const [page, setPage] = useState<Page>(location.hash.startsWith('#accounts') ? 'accounts' : 'compose')
  const [profile, setProfile] = useState(false)
  const [name, setName] = useState(() => localStorage.getItem('posthub-name') || 'PostHub')
  const [effect, setEffect] = useState(() => localStorage.getItem('posthub-sidebar') || 'system')
  const [compact, setCompact] = useState(() => localStorage.getItem('posthub-compact') === '1')
  const [menu, setMenu] = useState(false)
  const [draftFilter, setDraftFilter] = useState(false)
  const [current, setCurrent] = useState('')
  const [editor, setEditor] = useState<Editor>(resumeEditor)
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
  const etag = useRef('')
  const requestKey = useRef<{ data: string; id: string; when: string } | null>(null)
  const pending = useRef(false)
  const timer = useRef<number>(0)
  const notify = (message: string, error = false) => {
    clearTimeout(timer.current)
    setNotice({ message, error })
    timer.current = window.setTimeout(() => setNotice({ message: '', error: false }), error ? 5500 : 2800)
  }
  const refresh = useCallback(async () => {
    const seq = ++latest.current
    try {
      const response = await fetch('/api/state', {
        headers: etag.current ? { 'If-None-Match': etag.current } : {},
        signal: AbortSignal.timeout(8000),
      })
      if (response.status === 304) {
        if (seq === latest.current) setOnline(true)
        return
      }
      if (!response.ok) throw new Error()
      const data = (await response.json()) as State
      if (seq === latest.current) {
        etag.current = response.headers.get('etag') || ''
        setState(data)
        setOnline(true)
      }
    } catch {
      if (seq === latest.current) setOnline(false)
    }
  }, [])
  useEffect(() => {
    refresh()
    if (location.hash.startsWith('#accounts?bluesky=')) {
      const ok = location.hash.endsWith('=ok')
      notify(
        ok
          ? t('Bluesky 授权成功', 'Bluesky authorized')
          : t('Bluesky 授权未完成，请重试。', 'Bluesky authorization was not completed.'),
        !ok,
      )
      history.replaceState(null, '', '/#accounts')
    }
    const poll = () => {
      if (!document.hidden) refresh()
    }
    const interval = setInterval(poll, 5000)
    document.addEventListener('visibilitychange', poll)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', poll)
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])
  useEffect(() => {
    document.title = pages[page] + ' · PostHub'
    window.scrollTo(0, 0)
  }, [page, lang])
  useEffect(() => {
    if (!editor.text && !editor.mediaIds.length && !editor.when && !editor.id) {
      try {
        sessionStorage.removeItem('posthub-editor')
      } catch {}
      return
    }
    const snapshot = () => {
      try {
        sessionStorage.setItem('posthub-editor', JSON.stringify(editor))
      } catch {}
    }
    const backup = setTimeout(snapshot, 180)
    window.addEventListener('pagehide', snapshot)
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      clearTimeout(backup)
      window.removeEventListener('pagehide', snapshot)
      window.removeEventListener('beforeunload', warn)
    }
  }, [editor])
  function go(next: Page, drafts = false) {
    if (location.hash.startsWith('#accounts') && next !== 'accounts')
      history.replaceState(null, '', location.pathname)
    setPage(next)
    setDraftFilter(drafts)
    setMenu(false)
  }
  function begin(next: Editor = empty()) {
    if (uploading) return notify(t('请先等待上传完成。', 'Wait for the upload to finish.'), true)
    const apply = () => {
      setEditor(next)
      setCurrent('')
      go('compose')
    }
    if (editor.text || editor.mediaIds.length || editor.when || editor.id) {
      setConfirm({
        title: t('替换编辑中的内容？', 'Replace this post?'),
        message: t(
          '未保存的修改会丢失，已保存的帖子不受影响。',
          'You’ll lose unsaved changes. Saved posts will remain intact.',
        ),
        ok: t('继续', 'Continue'),
        run: async () => apply(),
      })
    } else apply()
  }
  async function execute(fn: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      await fn()
      setConfirm(undefined)
      await refresh()
    } catch (err) {
      setConfirm(undefined)
      notify(errorText(err), true)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  async function upload(files: File[], attach: boolean) {
    if (uploading || !files.length) return
    if (attach && files.length + editor.mediaIds.length > 10)
      return notify(t('每篇最多添加 10 份素材。', 'A post can include up to 10 files.'), true)
    setUploading(true)
    const ids: string[] = []
    try {
      for (const file of files) {
        if (file.size > 1024 ** 3)
          throw new Error(t('单个文件最大 1 GB。', 'Each file must be 1 GB or smaller.'))
        const data = new FormData()
        data.append('name', file.name)
        data.append('file', file)
        ids.push((await api<Media>('/media', 'POST', data)).id)
      }
      notify(
        attach
          ? t('已添加到帖子，并存入素材库', 'Added to this post and saved to the library')
          : t('已存入素材库', 'Saved to the media library'),
      )
    } catch (e) {
      notify(
        errorText(e) + (ids.length ? t(' 已上传 ', ' Uploaded ') + ids.length + t(' 份。', ' files.') : ''),
        true,
      )
    } finally {
      await refresh()
      if (attach && ids.length)
        setEditor((prev) => ({ ...prev, mediaIds: [...prev.mediaIds, ...ids].slice(0, 10) }))
      setUploading(false)
    }
  }
  const shown = current ? state.posts.find((post) => post.id === current) : undefined
  const editing = useMemo(
    () => (editor.id ? state.posts.find((post) => post.id === editor.id) : undefined),
    [state.posts, editor.id],
  )
  const selected = state.channels.filter((c) => editor.channelIds.includes(c.id))
  function save(draft: boolean) {
    if (!editor.text.trim() && !editor.mediaIds.length)
      return notify(t('请写点内容或添加素材。', 'Write something or attach a file.'), true)
    if (!draft) {
      if (!selected.length) return notify(t('请选择发布渠道。', 'Choose a channel.'), true)
      if (selected.some((c) => !c.connected) && (!selected.every((c) => c.webAccount) || editor.when))
        return notify(
          t(
            '所选渠道尚未配置，请前往渠道管理或先存为草稿。',
            'Some channels need setup. Open Channels or save a draft first.',
          ),
          true,
        )
      if (editor.when && !(new Date(editor.when).getTime() > Date.now()))
        return notify(
          t(
            '请选择未来的时间，或切换为立即发布。',
            'Choose a future time or switch to immediate publishing.',
          ),
          true,
        )
    }
    const webOnly = !draft && selected.some((c) => !c.connected) && selected.every((c) => c.webAccount)
    const run = async () => {
      if (!draft && editor.when && new Date(editor.when).getTime() <= Date.now())
        throw new Error(t('这个时间已过，请重新选择。', 'That time has passed. Choose a new time.'))
      const { id, text, channelIds, mediaIds, version } = editor
      const input = JSON.stringify([id, text, channelIds, mediaIds, editor.when, draft, webOnly])
      if (requestKey.current?.data !== input)
        requestKey.current = { id: crypto.randomUUID(), data: input, when: new Date().toISOString() }
      const scheduledAt =
        draft || webOnly ? null : editor.when ? new Date(editor.when).toISOString() : requestKey.current.when
      const post = await api<Post>(
        id ? '/posts/' + id : '/posts',
        id ? 'PUT' : 'POST',
        { text, channelIds, mediaIds, scheduledAt },
        version,
        id ? undefined : requestKey.current.id,
      )
      requestKey.current = null
      setEditor(empty())
      go('posts', draft || webOnly)
      if (webOnly) {
        setCurrent(post.id)
        notify(t('草稿已保存，请核对网页账号。', 'Draft saved. Verify the browser account.'))
        return
      }
      notify(
        draft
          ? t('草稿已保存', 'Draft saved')
          : editor.when
            ? t('已加入发布日历', 'Added to the calendar')
            : t('已加入发布队列', 'Added to the publishing queue'),
      )
      if (!draft && !editor.when) {
        setCurrent(post.id)
        window.setTimeout(refresh, 350)
      }
    }
    if (webOnly && editing?.status === 'scheduled')
      return notify(
        t('先取消原排期，再准备网页发布。', 'Unschedule this post before switching to browser publishing.'),
        true,
      )
    if ((webOnly || draft) && editing?.status !== 'scheduled') return execute(run)
    const local = selected.every((c) => c.id === 'local')
    const action = draft
      ? t('取消排期并存为草稿', 'Unschedule and save as draft')
      : editor.when
        ? t('确认定时发布', 'Confirm schedule')
        : local
          ? t('确认本地试发', 'Confirm local test')
          : t('确认立即发布', 'Confirm publishing')
    const list = selected
      .map((c) => c.name + (c.handle ? t('（', ' (') + c.handle + t('）', ')') : ''))
      .join(t('、', ', '))
    setConfirm({
      title: action,
      message: draft
        ? t('原定的发布时间将被取消。', 'The scheduled time will be removed.')
        : (editor.when ? new Date(editor.when).toLocaleString(locale()) + ' · ' : '') +
          list +
          t('。', '. ') +
          (local
            ? t('只在本机记录，不会发到社交平台。', 'This stays on your computer and won’t be posted online.')
            : t(
                '将使用上述渠道当前配置的账号发送，请确认账号与可见性。',
                'Check the destination accounts and visibility settings before publishing.',
              )) +
          (editor.when
            ? t(
                ' 到点需保持服务运行，关机期间错过的任务会在重启后补发。',
                ' Leave the server running. Missed posts will be sent on restart.',
              )
            : ''),
      ok: action,
      run,
    })
  }
  function details(p: Post) {
    setCurrent(p.id)
  }
  function deleteFile(m: Media) {
    if (editor.mediaIds.includes(m.id))
      return notify(t('请先从当前编辑内容中移除这份素材。', 'Remove this file from the editor first.'), true)
    setConfirm({
      title: t('删除素材？', 'Delete file?'),
      message: m.name + t(' 将从本机素材库移除。', ' will be removed from this device.'),
      ok: t('删除', 'Delete'),
      danger: true,
      run: async () => {
        await api('/media/' + m.id, 'DELETE')
        notify(t('素材已删除', 'File deleted'))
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
    const label = {
      delete: t('删除本地记录', 'Delete local record'),
      retry: t('重试失败的渠道', 'Retry failed channels'),
      cancel: t('取消排期', 'Unschedule'),
    }[action]
    const message = {
      delete: t(
        '本机将删除这条帖子及其发布记录，素材库和各平台上的内容会保留。',
        'This removes the local post and delivery records. Your library and published posts will stay intact.',
      ),
      retry: t(
        '请先核对平台记录，避免重复发布。将使用当前账号重试失败的渠道。',
        'Check each platform first to avoid duplicates. PostHub will retry only failed channels with the current accounts.',
      ),
      cancel: t(
        '帖子会转为草稿，不再自动发送。',
        'This turns the post back into a draft and cancels automatic delivery.',
      ),
    }[action]
    setConfirm({
      title: label + t('？', '?'),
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
            ? t('已取消排期，帖子已转为草稿', 'Schedule removed. Saved as a draft.')
            : action === 'retry'
              ? t('失败项已重新加入队列', 'Failed deliveries queued for retry')
              : t('已删除本机记录', 'Local record deleted'),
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
  const [drafts, waiting] = useMemo(
    () => [
      state.posts.filter((p) => p.status === 'draft').length,
      state.posts.filter((p) => p.status === 'scheduled').length,
    ],
    [state.posts],
  )
  const profileButton = (
    <button className="person" onClick={() => setProfile(true)}>
      <span className="avatar">{Array.from(name)[0].toUpperCase()}</span>
      <span className="profileText">
        <b>{name}</b>
        <small>{t('个人工作区', 'Personal workspace')}</small>
      </span>
      <ChevronRight size={16} />
    </button>
  )
  return (
    <div data-appearance={effect} className={'app ' + (compact ? 'compact ' : '') + (menu ? 'expanded' : '')}>
      {menu && (
        <button className="veil" aria-label={t('收起菜单', 'Dismiss menu')} onClick={() => setMenu(false)} />
      )}
      <div aria-hidden="true" className="sidebarLight" />
      <aside>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          <strong>PostHub</strong>
          <button
            className="icon material"
            aria-label={t('侧栏外观', 'Sidebar appearance')}
            title={t('侧栏外观', 'Sidebar appearance')}
            onClick={() => setProfile(true)}
          >
            <Droplets size={16} />
          </button>
          <button
            className="mobile icon"
            onClick={() => setMenu(false)}
            aria-label={t('关闭菜单', 'Close menu')}
          >
            <X size={18} />
          </button>
        </div>
        <Navigation solid={effect === 'solid'} page={page} go={(key) => go(key)} waiting={waiting} />
        <div className="asideBottom">
          <a
            className="repo"
            href="https://github.com/FelixJiashengFu/PostHub"
            target="_blank"
            rel="noreferrer"
            aria-label={t('PostHub GitHub 仓库', 'PostHub on GitHub')}
          >
            <FolderOpen size={17} />
            <span>{t('GitHub 仓库', 'GitHub repository')}</span>
          </a>
          {profileButton}
        </div>
      </aside>
      <div className="shell">
        <header className="row between">
          <div className="row crumb">
            <button
              className="icon desktop"
              aria-label={t('切换侧栏', 'Toggle sidebar')}
              onClick={() => {
                localStorage.setItem('posthub-compact', compact ? '0' : '1')
                setCompact(!compact)
              }}
            >
              <PanelLeft size={18} />
            </button>
            <button
              className="icon mobile"
              aria-label={t('打开菜单', 'Open menu')}
              onClick={() => setMenu(true)}
            >
              <Menu size={21} />
            </button>
            <i />
            <span className="desktop">{t('个人工作区', 'Personal workspace')}</span>
            <strong className="mobile">PostHub</strong>
            <ChevronRight size={14} />
            <b>{pages[page]}</b>
          </div>
          <div className="row connection">
            <button
              className="localeSwitch"
              aria-label={t('Switch to English', '切换到中文')}
              onClick={switchLanguage}
            >
              <Globe2 size={15} />
              {t('English', '中文')}
            </button>
            <i className="desktop" />
            <span className={'dot ' + (online ? 'ok' : '')} />
            {online
              ? t('本机服务在线', 'Server online')
              : online === undefined
                ? t('连接中', 'Connecting')
                : t('服务离线', 'Offline')}
            <i />
            <div className="row zone">
              <Globe2 size={15} />
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </div>
          </div>
        </header>
        <main id="work-panel" role="tabpanel" aria-labelledby={'nav-' + page}>
          {online === false && (
            <div role="alert" className="alert">
              {t(
                '无法连接本机服务，请确认 PostHub 正在运行。',
                'Can’t reach PostHub. Check that the local server is running.',
              )}
              <button className="link" onClick={refresh}>
                {t('重新连接', 'Reconnect')}
              </button>
            </div>
          )}
          <div className="row between heading">
            <h1>
              {page === 'compose'
                ? editor.id
                  ? t('编辑帖子', 'Edit post')
                  : t('新建帖子', 'New post')
                : pages[page]}
            </h1>
            {page === 'compose' ? (
              <button className="btn" onClick={() => go('posts', true)}>
                <FilePenLine size={16} />
                {t('草稿箱', 'Drafts')}
                <span className="count">{drafts}</span>
              </button>
            ) : page === 'media' ? null : (
              <button className="primary" onClick={() => begin()}>
                <Plus size={18} />
                {t('新建帖子', 'New post')}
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
          changed={refresh}
          state={state}
          close={() => setCurrent('')}
          action={postAction}
          notify={notify}
        />
      )}
      {profile && (
        <Modal title={t('个人工作区', 'Personal workspace')} close={() => setProfile(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const value = String(new FormData(e.currentTarget).get('name')).trim() || 'PostHub'
              localStorage.setItem('posthub-name', value)
              const material = String(new FormData(e.currentTarget).get('material'))
              localStorage.setItem('posthub-sidebar', material)
              setEffect(material)
              setName(value)
              setProfile(false)
            }}
          >
            <label>
              {t('预览显示名称', 'Preview name')}
              <input name="name" defaultValue={name} maxLength={24} required />
            </label>
            <p>
              {t(
                '仅在当前浏览器显示。实际发布时，将使用平台账号名称。',
                'Only this browser uses this name. Published posts use your platform profile.',
              )}
            </p>
            <label>
              {t('侧栏外观', 'Sidebar appearance')}
              <select name="material" defaultValue={effect}>
                <option value="system">{t('跟随系统', 'Follow system')}</option>
                <option value="glass">{t('液态玻璃', 'Liquid glass')}</option>
                <option value="solid">{t('降低透明度', 'Reduce transparency')}</option>
              </select>
            </label>
            <div className="actions">
              <button className="primary">{t('保存', 'Save')}</button>
            </div>
          </form>
          <p className="aboutVersion">
            PostHub v{__APP_VERSION__} · {t('数据保存在本机', 'Data stays on this device')}
          </p>
        </Modal>
      )}
      {confirm && (
        <Modal title={confirm.title} close={() => !busy && setConfirm(undefined)}>
          <p>{confirm.message}</p>
          <div className="actions">
            <button className="btn" disabled={busy} onClick={() => setConfirm(undefined)}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className={confirm.danger ? 'danger' : 'primary'}
              disabled={busy}
              onClick={() => execute(confirm.run)}
            >
              {busy ? t('处理中…', 'Working…') : confirm.ok}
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
