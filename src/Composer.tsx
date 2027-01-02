import { t } from './i18n'
import { useRef, useState, useMemo, type Dispatch, type SetStateAction } from 'react'
import {
  ArrowUpRight,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Copy,
  Eye,
  FilePenLine,
  Globe2,
  Hash,
  Images,
  Lightbulb,
  Plus,
  RotateCcw,
  Send,
  Smile,
  X,
  Clock3,
  ImagePlus,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import {
  Logo,
  Asset,
  Modal,
  Drop,
  localTime,
  dateText,
  errorText,
  useCopyFeedback,
  type State,
} from './shared'
import { textLength } from '../shared/count.mjs'
import type { Editor } from './main'
type Props = {
  state: State
  name: string
  editor: Editor
  setEditor: Dispatch<SetStateAction<Editor>>
  notify: (message: string, error?: boolean) => void
  uploading: boolean
  busy: boolean
  save: (draft: boolean) => void
  reset: () => void
  manage: () => void
  add: (files: File[]) => Promise<void>
}
const emoji = [
  '😀',
  '🥹',
  '😍',
  '😉',
  '🫡',
  '😎',
  '🎉',
  '🥳',
  '🌍',
  '🏔️',
  '🌊',
  '🌟',
  '✨',
  '💡',
  '🚀',
  '🧪',
  '📖',
  '📝',
  '💙',
  '❤️',
  '👏',
  '👍',
  '🙌',
  '🔥',
  '📌',
  '📸',
  '✅',
  '🦋',
]
async function coast() {
  const image = new Image()
  image.src = '/coast.svg'
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 1680
  canvas.height = 1000
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.93))
  if (!blob) throw new Error(t('示例图生成失败。', 'Could not create the sample image.'))
  return new File([blob], t('PostHub-海岸.jpg', 'PostHub-Coast.jpg'), { type: 'image/jpeg' })
}
export function Composer({
  state,
  name,
  editor,
  setEditor,
  notify,
  uploading,
  busy,
  save,
  reset,
  manage,
  add,
}: Props) {
  const [pick, setPick] = useState(false)
  const [showEmoji, emojis] = useState(false)
  const [timing, setTiming] = useState(false)
  const [time, setTime] = useState('')
  const [preview, view] = useState('')
  const [position, change] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const patch = (values: Partial<Editor>) => setEditor((prev) => ({ ...prev, ...values }))
  const { channelIds, mediaIds, text, when } = editor
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((v) => v !== id) : [...list, id]
  const channels = useMemo(
    () => state.channels.filter((c) => channelIds.includes(c.id)),
    [state.channels, channelIds],
  )
  const local = channels.length === 1 && channels[0].id === 'local'
  const display = channels.find((c) => c.id === preview) || channels[0]
  const missing = channels.filter((c) => !c.connected)
  const webReady = missing.length > 0 && channels.every((c) => c.webAccount)
  const [pickLimit, load] = useState(36)
  const items = useMemo(() => {
    if (!mediaIds.length) return []
    const refs = new Map(state.media.filter((m) => mediaIds.includes(m.id)).map((m) => [m.id, m]))
    return mediaIds.flatMap((id) => refs.get(id) ?? [])
  }, [state.media, mediaIds])
  const current = items[position] || items[0]
  const placeholder = !items.length
  const strictest = useMemo(
    () =>
      channels
        .map((c) => {
          const limit = c.id === 'telegram' && items.length ? 1024 : c.maxChars
          const count = textLength(c.id, text)
          return { limit, count, label: c.name, ratio: count / limit }
        })
        .sort((a, b) => b.ratio - a.ratio || a.limit - b.limit)[0],
    [channels, items.length, text],
  )
  const { count, limit } = strictest || { count: text.length, limit: 30000 }
  const [copied, markCopied] = useCopyFeedback()
  const overLimit = useMemo(
    () =>
      channels
        .map((c) => {
          const max = c.id === 'telegram' && items.length ? 1024 : c.maxChars
          return { name: c.name, count: textLength(c.id, text), limit: max }
        })
        .filter((item) => item.count > item.limit),
    [channels, items.length, text],
  )
  const clock = () => {
    setTime(when || localTime(new Date(Math.ceil((Date.now() + 30 * 60000) / 900000) * 900000)))
    setTiming(true)
  }
  function insert(value: string) {
    const input = area.current!
    const start = input.selectionStart
    patch({ text: (text.slice(0, start) + value + text.slice(input.selectionEnd)).slice(0, 30000) })
    emojis(false)
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + value.length, start + value.length)
    })
  }
  const attach = (id: string) => {
    if (mediaIds.length === 10 && !mediaIds.includes(id))
      return notify(t('每篇最多添加 10 份素材。', 'A post can include up to 10 files.'), true)
    change(0)
    patch({ mediaIds: toggle(mediaIds, id) })
  }
  const disabled = busy || uploading
  const platform = display?.id
  return (
    <div className="composer">
      <section className="card composeCard">
        <div className="targets section">
          <div className="row between">
            <h2 className="row">
              {t('发布渠道', 'Channels')}
              {state.channels.some((c) => c.webAccount || (c.connected && c.id !== 'local')) && (
                <span className="targetLegend">
                  <span>
                    <i />
                    {t('网页', 'Web')}
                  </span>
                  <span>
                    <i className="api" />
                    {t('自动', 'Auto')}
                  </span>
                </span>
              )}
            </h2>
            <button className="link" onClick={manage}>
              {t('管理渠道', 'Manage channels')}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="platforms">
            {[...state.channels]
              .sort((a, b) => Number(b.connected || !!b.webAccount) - Number(a.connected || !!a.webAccount))
              .map((c) => (
                <button
                  key={c.id}
                  className="channel"
                  aria-pressed={channelIds.includes(c.id)}
                  aria-label={c.name}
                  data-tip={
                    c.name +
                    (c.webAccount
                      ? ' · ' + c.webAccount.handle
                      : c.id === 'local'
                        ? ''
                        : c.connected
                          ? t(' · 已配置', ' · Configured')
                          : t(' · 未配置', ' · Not configured'))
                  }
                  onClick={() => {
                    const ids = toggle(channelIds, c.id)
                    patch({
                      channelIds:
                        c.id === 'local' && !channelIds.includes('local')
                          ? ['local']
                          : ids.filter((id) => id !== 'local'),
                    })
                    view(c.id)
                  }}
                >
                  <span className="channelIcon">
                    <Logo id={c.id} size={36} />
                    {c.id !== 'local' && (c.webAccount || c.connected) && (
                      <span className={'ready ' + (c.connected ? 'auto' : '')} />
                    )}
                    {channelIds.includes(c.id) && (
                      <span className="mark">
                        <Check size={11} strokeWidth={3.5} />
                      </span>
                    )}
                  </span>
                  <span className="channelLabel">
                    {c.id === 'local'
                      ? t('本地', 'Local')
                      : c.id === 'wechat'
                        ? t('视频号', 'WeChat')
                        : c.id === 'bilibili'
                          ? t('B站', 'Bilibili')
                          : c.name}
                  </span>
                </button>
              ))}
          </div>
          <div className="selected">
            {!channels.length ? (
              t(
                '选择一个或多个渠道，也可以先保存草稿。',
                'Choose one or more channels, or save a draft for later.',
              )
            ) : webReady ? (
              <span className="webNote">
                <Globe2 size={14} />
                {when
                  ? t('网页渠道不能自动排期。', 'Browser channels cannot be scheduled.')
                  : channels.map((c) => c.name).join(t('、', ', ')) +
                    ' · ' +
                    t('网页辅助，保存后核对账号。', 'Verify profiles after saving.')}
              </span>
            ) : missing.length ? (
              <>
                <button className="link" onClick={manage}>
                  {missing.map((c) => c.name).join(t('、', ', '))}{' '}
                  {t('待配置，先存草稿或前往设置', ' needs setup. Save a draft or open settings')}{' '}
                  <ChevronRight size={13} />
                </button>
              </>
            ) : local ? (
              <>
                <ShieldCheck size={15} /> {t('本地试发，仅自己可见', 'Local test, visible only to you')}
              </>
            ) : (
              <>
                {t('已选择', 'Selected ')} {channels.map((c) => c.name).join(t('、', ', '))}
              </>
            )}
          </div>
        </div>
        <div className="section bodyField">
          <div className="row between">
            <h2>
              <label htmlFor="post">{t('帖子内容', 'Post content')}</label>
            </h2>
            <button className="quiet" onClick={reset}>
              <RotateCcw size={14} />
              {t('重置', 'Reset')}
            </button>
          </div>
          <div className="textBox">
            <textarea
              id="post"
              ref={area}
              value={text}
              maxLength={30000}
              onChange={(e) => patch({ text: e.target.value })}
              placeholder={t('分享你的新鲜事…', 'What’s on your mind?')}
              onPaste={(e) => {
                if (e.clipboardData.files.length) {
                  e.preventDefault()
                  add(Array.from(e.clipboardData.files))
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  if (!disabled) save(false)
                }
              }}
            />
            <div className="row between toolRow">
              <div className="row">
                <button
                  className="icon"
                  aria-label={t('插入表情', 'Insert emoji')}
                  title={t('插入表情', 'Insert emoji')}
                  onClick={() => emojis(!showEmoji)}
                >
                  <Smile size={19} />
                </button>
                <button
                  className="icon"
                  aria-label={t('插入话题', 'Add a hashtag')}
                  title={t('插入话题', 'Add a hashtag')}
                  onClick={() => insert('#')}
                >
                  <Hash size={19} />
                </button>
                <button
                  className="icon"
                  aria-label={copied ? t('已复制', 'Copied') : t('复制文案', 'Copy text')}
                  title={copied ? t('已复制', 'Copied') : t('复制文案', 'Copy text')}
                  onClick={async () => {
                    if (!text) return notify(t('请先输入文案。', 'Write something first.'), true)
                    try {
                      await navigator.clipboard.writeText(text)
                      markCopied()
                      notify(t('文案已复制', 'Text copied'))
                    } catch {
                      notify(t('复制失败，请手动复制。', 'Select and copy the text manually.'), true)
                    }
                  }}
                >
                  {copied ? <Check size={17} /> : <Copy size={17} />}
                </button>
              </div>
              <small className={count > limit ? 'red' : ''}>
                {channels.length > 1 && strictest.label + ' · '}
                {count.toLocaleString()} / {limit.toLocaleString()}
              </small>
            </div>
          </div>
        </div>
        <div className="section assets">
          <div className="row between">
            <h2>
              {t('图片与视频', 'Media')}
              {items.length > 0 && <small> {items.length} / 10</small>}
            </h2>
            <button className="link" disabled={disabled} onClick={() => setPick(true)}>
              <Images size={16} />
              {t('从素材库选择', 'Choose from library')}
            </button>
          </div>
          {items.length > 0 && (
            <div className="thumbs">
              {items.map((m, index) => (
                <div key={m.id}>
                  <button title={m.name} onClick={() => change(index)}>
                    <Asset media={m} />
                  </button>
                  <button
                    className="remove"
                    title={t('移除', 'Remove')}
                    aria-label={t('移除 ', 'Remove ') + m.name}
                    onClick={() => attach(m.id)}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {items.length < 10 && <Drop compact={items.length > 0} busy={disabled} add={add} />}
        </div>
        <div className="composeFoot">
          <button className={'schedule ' + (when ? 'link' : '')} onClick={clock}>
            <CalendarClock size={17} />
            {when ? dateText(when) : t('定时发布', 'Schedule')}
            <ChevronDown size={14} />
          </button>
          <div className="row">
            <button className="btn" onClick={() => save(true)} disabled={disabled}>
              <FilePenLine size={16} />
              {t('存草稿', 'Save draft')}
            </button>
            <button
              className="primary"
              disabled={disabled}
              title={t('快捷键：⌘/Ctrl + Enter', 'Shortcut: ⌘/Ctrl + Enter')}
              onClick={() => save(false)}
            >
              <Send size={16} />
              {webReady && !when
                ? t('准备网页发布', 'Prepare post')
                : when
                  ? t('加入排期', 'Schedule post')
                  : local
                    ? t('本地试发', 'Local test')
                    : t('立即发布', 'Publish now')}
            </button>
          </div>
        </div>
      </section>
      <div className="rightRail">
        <section className="card preview">
          <div className="row between">
            <h2 className="row">
              <Eye size={18} />
              {t('实时预览', 'Live preview')}
            </h2>
            {channels.length > 1 ? (
              <select
                aria-label={t('预览渠道', 'Preview channel')}
                value={platform}
                onChange={(e) => view(e.target.value)}
              >
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <small>{local || !platform ? t('通用视图', 'Standard view') : display?.name}</small>
            )}
          </div>
          <article>
            <div className="row author">
              <span className="avatar">{Array.from(name)[0].toUpperCase()}</span>
              <div>
                <b>{name}</b>
                <small>
                  {when ? dateText(when) : t('刚刚', 'Just now')} ·{' '}
                  {local ? t('仅自己可见', 'Only you') : t('预览', 'Preview')} <Globe2 size={12} />
                </small>
              </div>
              {platform && !local && <Logo id={platform} size={26} />}
            </div>
            <div className={'sampleText ' + (!text ? 'muted' : '')}>
              {text || t('你的帖子内容将在这里显示…', 'Your post will appear here…')}
            </div>
            {placeholder ? (
              <div className="sample">
                <img
                  alt={t('示例插画，海岸与灯塔', 'Illustration of a coastal lighthouse')}
                  src="/coast.svg"
                />
                <span>{t('示例图', 'Sample')}</span>
                <button
                  disabled={disabled}
                  onClick={async () => {
                    try {
                      await add([await coast()])
                    } catch (e) {
                      notify(errorText(e), true)
                    }
                  }}
                >
                  <Plus size={14} />
                  {t('使用此图', 'Use image')}
                </button>
              </div>
            ) : (
              <div className="attached">
                <Asset media={current} controls />
                {items.length > 1 && (
                  <div className="row">
                    <button
                      aria-label={t('上一个素材', 'Previous file')}
                      onClick={() => change((position + items.length - 1) % items.length)}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    {items.indexOf(current) + 1} / {items.length}
                    <button
                      aria-label={t('下一个素材', 'Next file')}
                      onClick={() => change((position + 1) % items.length)}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </article>
          <div className="footnote">
            {placeholder
              ? t('示例图不会随帖子发布', 'The sample image is excluded until you add it.')
              : t('各平台最终展示效果可能略有不同', 'The final layout may vary by platform.')}
          </div>
        </section>
        <section className="card checks">
          <h2 className="row">
            <Lightbulb size={18} />
            {t('发布提示', 'Publishing tips')}
          </h2>
          {overLimit.length > 0 && (
            <p className="limitWarning" role="status">
              <TriangleAlert size={15} />
              <span>
                {overLimit
                  .map(
                    (item) =>
                      item.name +
                      t(' 超出 ', ' is over by ') +
                      (item.count - item.limit) +
                      t(' 字', ' chars'),
                  )
                  .join(t('；', '; '))}
                {t('，发布前请精简。', '. Shorten the text before publishing.')}
              </span>
            </p>
          )}
          {channels.length ? (
            channels.map((c) => (
              <p key={c.id}>
                {c.id !== 'local' && <b>{c.name} · </b>}
                {c.id === 'local'
                  ? t(
                      '试发内容仅保存在本机。准备好后，可在渠道管理中配置社交账号，选择多个平台一起发布。',
                      'A local test stays on this device. Connect your accounts in Channels to publish to multiple platforms.',
                    )
                  : c.description + t('。', '.')}
              </p>
            ))
          ) : (
            <p>
              {t(
                '选择发布渠道后，可在这里查看对应的字数和格式要求。',
                'Select a channel to see its media requirements and character limits.',
              )}
            </p>
          )}
          {when && (
            <p>
              {t(
                '请保持本机服务运行。错过的任务会在下次启动时补发。',
                'Keep PostHub running. Overdue posts will be sent on restart.',
              )}
            </p>
          )}
        </section>
      </div>
      {showEmoji && (
        <Modal title={t('添加表情', 'Add emoji')} close={() => emojis(false)}>
          <div className="emoji">
            {emoji.map((e) => (
              <button key={e} onClick={() => insert(e)}>
                {e}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {timing && (
        <Modal title={t('设置发布时间', 'Schedule a post')} close={() => setTiming(false)}>
          <label>
            {t('本地时间 ·', 'Local time ·')} {Intl.DateTimeFormat().resolvedOptions().timeZone}
            <input
              type="datetime-local"
              value={time}
              min={localTime(new Date())}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          <p>
            {t(
              '请保持本机服务运行。错过的任务会在服务重启后补发。',
              'Leave PostHub running. Any missed posts will be sent when it restarts.',
            )}
          </p>
          <div className="actions">
            <button
              className="btn"
              onClick={() => {
                patch({ when: '' })
                setTiming(false)
              }}
            >
              {t('改为立即发布', 'Send immediately')}
            </button>
            <button
              className="primary"
              disabled={!(new Date(time).getTime() > Date.now())}
              onClick={() => {
                patch({ when: time })
                setTiming(false)
              }}
            >
              <Clock3 size={16} />
              {t('确认时间', 'Set time')}
            </button>
          </div>
        </Modal>
      )}
      {pick && (
        <Modal title={t('从素材库选择', 'Choose from library')} wide close={() => setPick(false)}>
          {state.media.length ? (
            <div className="picker">
              {state.media.slice(0, pickLimit).map((m) => (
                <button
                  className="pick"
                  aria-pressed={mediaIds.includes(m.id)}
                  key={m.id}
                  onClick={() => attach(m.id)}
                >
                  <Asset media={m} />
                  <small>{m.name}</small>
                  {mediaIds.includes(m.id) && <CircleCheck size={24} />}
                </button>
              ))}
            </div>
          ) : (
            <div className="blank">
              <ImagePlus />
              <h3>{t('素材库还是空的', 'Your library is empty')}</h3>
              <span>
                {t(
                  '上传图片和视频后，就可以在多篇帖子中使用。',
                  'Upload media once and reuse it across posts.',
                )}
              </span>
            </div>
          )}
          <div className="actions">
            {state.media.length > pickLimit && (
              <button className="btn" onClick={() => load((n) => n + 36)}>
                {t('更多', 'More')}
              </button>
            )}
            <Drop compact busy={disabled} add={add} />
            <button className="primary" onClick={() => setPick(false)}>
              {t('完成（', 'Done (')}
              {mediaIds.length}
              {t('）', ')')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
