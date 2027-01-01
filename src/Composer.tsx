import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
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
} from 'lucide-react'
import { Logo, Asset, Modal, Drop, localTime, dateText, errorText, type State } from './shared'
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
  if (!blob) throw new Error('示例图生成失败。')
  return new File([blob], 'PostHub-海岸.jpg', { type: 'image/jpeg' })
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
  const channels = state.channels.filter((c) => channelIds.includes(c.id))
  const local = channels.length === 1 && channels[0].id === 'local'
  const display = channels.find((c) => c.id === preview) || channels[0]
  const missing = channels.filter((c) => !c.connected)
  const items = mediaIds.flatMap((id) => state.media.filter((m) => m.id === id))
  const current = items[position] || items[0]
  const placeholder = !items.length
  const strictest = channels
    .map((c) => {
      const limit = c.id === 'telegram' && items.length ? 1024 : c.maxChars
      const count = textLength(c.id, text)
      return { limit, count, label: c.name, ratio: count / limit }
    })
    .sort((a, b) => b.ratio - a.ratio || a.limit - b.limit)[0]
  const { count, limit } = strictest || { count: text.length, limit: 30000 }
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
    if (mediaIds.length === 10 && !mediaIds.includes(id)) return notify('每篇最多添加 10 份素材。', true)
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
            <h2>发布渠道</h2>
            <button className="link" onClick={manage}>
              管理渠道
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="platforms">
            {state.channels.map((c) => (
              <button
                key={c.id}
                className="channel"
                aria-pressed={channelIds.includes(c.id)}
                aria-label={c.name}
                data-tip={c.name + (c.id === 'local' ? '' : c.connected ? ' · 已配置' : ' · 未配置')}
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
                <Logo id={c.id} size={36} />
                {channelIds.includes(c.id) && (
                  <span className="mark">
                    <Check size={11} strokeWidth={3.5} />
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="selected">
            {!channels.length ? (
              '选择一个或多个渠道，也可以先保存草稿。'
            ) : missing.length ? (
              <>
                <button className="link" onClick={manage}>
                  {missing.map((c) => c.name).join('、')} 待配置，先存草稿或前往设置{' '}
                  <ChevronRight size={13} />
                </button>
              </>
            ) : local ? (
              <>
                <ShieldCheck size={15} /> 本地试发，仅自己可见
              </>
            ) : (
              <>已选择 {channels.map((c) => c.name).join('、')}</>
            )}
          </div>
        </div>
        <div className="section bodyField">
          <div className="row between">
            <h2>
              <label htmlFor="post">帖子内容</label>
            </h2>
            <button className="quiet" onClick={reset}>
              <RotateCcw size={14} />
              重置
            </button>
          </div>
          <div className="textBox">
            <textarea
              id="post"
              ref={area}
              value={text}
              maxLength={30000}
              onChange={(e) => patch({ text: e.target.value })}
              placeholder="分享你的新鲜事…"
              onPaste={(e) => {
                if (e.clipboardData.files.length) {
                  e.preventDefault()
                  add(Array.from(e.clipboardData.files))
                }
              }}
            />
            <div className="row between toolRow">
              <div className="row">
                <button
                  className="icon"
                  aria-label="插入表情"
                  title="插入表情"
                  onClick={() => emojis(!showEmoji)}
                >
                  <Smile size={19} />
                </button>
                <button className="icon" aria-label="插入话题" title="插入话题" onClick={() => insert('#')}>
                  <Hash size={19} />
                </button>
                <button
                  className="icon"
                  aria-label="复制文案"
                  title="复制文案"
                  onClick={async () => {
                    if (!text) return notify('请先输入文案。', true)
                    try {
                      await navigator.clipboard.writeText(text)
                      notify('文案已复制')
                    } catch {
                      notify('复制失败，请手动复制。', true)
                    }
                  }}
                >
                  <Copy size={17} />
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
            <h2>图片与视频{items.length > 0 && <small> {items.length} / 10</small>}</h2>
            <button className="link" disabled={disabled} onClick={() => setPick(true)}>
              <Images size={16} />
              从素材库选择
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
                    title="移除"
                    aria-label={'移除 ' + m.name}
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
            {when ? dateText(when) : '定时发布'}
            <ChevronDown size={14} />
          </button>
          <div className="row">
            <button className="btn" onClick={() => save(true)} disabled={disabled}>
              <FilePenLine size={16} />
              存草稿
            </button>
            <button className="primary" disabled={disabled} onClick={() => save(false)}>
              <Send size={16} />
              {when ? '加入排期' : local ? '本地试发' : '立即发布'}
            </button>
          </div>
        </div>
      </section>
      <div className="rightRail">
        <section className="card preview">
          <div className="row between">
            <h2 className="row">
              <Eye size={18} />
              实时预览
            </h2>
            {channels.length > 1 ? (
              <select aria-label="预览渠道" value={platform} onChange={(e) => view(e.target.value)}>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <small>{local || !platform ? '通用视图' : display?.name}</small>
            )}
          </div>
          <article>
            <div className="row author">
              <span className="avatar">{Array.from(name)[0].toUpperCase()}</span>
              <div>
                <b>{name}</b>
                <small>
                  {when ? dateText(when) : '刚刚'} · {local ? '仅自己可见' : '预览'} <Globe2 size={12} />
                </small>
              </div>
              {platform && !local && <Logo id={platform} size={26} />}
            </div>
            <div className={'sampleText ' + (!text ? 'muted' : '')}>
              {text || '你的帖子内容将在这里显示…'}
            </div>
            {placeholder ? (
              <div className="sample">
                <img alt="示例插画，海岸与灯塔" src="/coast.svg" />
                <span>示例图</span>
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
                  使用此图
                </button>
              </div>
            ) : (
              <div className="attached">
                <Asset media={current} controls />
                {items.length > 1 && (
                  <div className="row">
                    <button
                      aria-label="上一个素材"
                      onClick={() => change((position + items.length - 1) % items.length)}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    {items.indexOf(current) + 1} / {items.length}
                    <button aria-label="下一个素材" onClick={() => change((position + 1) % items.length)}>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </article>
          <div className="footnote">
            {placeholder ? '示例图不会随帖子发布' : '各平台最终展示效果可能略有不同'}
          </div>
        </section>
        <section className="card checks">
          <h2 className="row">
            <Lightbulb size={18} />
            发布提示
          </h2>
          {channels.length ? (
            channels.map((c) => (
              <p key={c.id}>
                {c.id !== 'local' && <b>{c.name} · </b>}
                {c.id === 'local'
                  ? '试发内容仅保存在本机。准备好后，可在渠道管理中配置社交账号，选择多个平台一起发布。'
                  : c.description + '。'}
              </p>
            ))
          ) : (
            <p>选择发布渠道后，可在这里查看对应的字数和格式要求。</p>
          )}
          {when && <p>请保持本机服务运行。错过的任务会在下次启动时补发。</p>}
        </section>
      </div>
      {showEmoji && (
        <Modal title="添加表情" close={() => emojis(false)}>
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
        <Modal title="设置发布时间" close={() => setTiming(false)}>
          <label>
            本地时间 · {Intl.DateTimeFormat().resolvedOptions().timeZone}
            <input
              type="datetime-local"
              value={time}
              min={localTime(new Date())}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          <p>请保持本机服务运行。错过的任务会在服务重启后补发。</p>
          <div className="actions">
            <button
              className="btn"
              onClick={() => {
                patch({ when: '' })
                setTiming(false)
              }}
            >
              改为立即发布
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
              确认时间
            </button>
          </div>
        </Modal>
      )}
      {pick && (
        <Modal title="从素材库选择" wide close={() => setPick(false)}>
          {state.media.length ? (
            <div className="picker">
              {state.media.map((m) => (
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
              <h3>素材库还是空的</h3>
              <span>上传图片和视频后，就可以在多篇帖子中使用。</span>
            </div>
          )}
          <div className="actions">
            <Drop compact busy={disabled} add={add} />
            <button className="primary" onClick={() => setPick(false)}>
              完成（{mediaIds.length}）
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
