import { t, locale, message } from './i18n'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X, HardDrive, CloudUpload, ImagePlus } from 'lucide-react'
import {
  SiX,
  SiBluesky,
  SiInstagram,
  SiYoutube,
  SiThreads,
  SiFacebook,
  SiTelegram,
  SiMastodon,
  SiPinterest,
  SiXiaohongshu,
  SiTiktok,
  SiBilibili,
  SiWechat,
} from '@icons-pack/react-simple-icons'

export const statuses = {
  get draft() {
    return t('草稿', 'Draft')
  },
  get scheduled() {
    return t('待发布', 'Scheduled')
  },
  get published() {
    return t('已发布', 'Published')
  },
  get publishing() {
    return t('发布中', 'Publishing')
  },
  get partial() {
    return t('部分失败', 'Partially failed')
  },
  get failed() {
    return t('发布失败', 'Failed')
  },
}
export type Channel = {
  id: string
  name: string
  handle: string
  description: string
  connected: boolean
  setup: string
  accepts: string[]
  maxChars: number
  maxFiles: number
  fields?: string[]
  oauth?: boolean
  webOnly?: boolean
  webHome?: string
  webComposer?: string
  webSupported?: boolean
  webAccount?: { handle: string; checkedAt: string } | null
  fromEnv?: boolean
  saved?: boolean
}
export type Media = { id: string; name: string; mime: string; size: number; createdAt: string }
export type Post = {
  id: string
  text: string
  mediaIds: string[]
  channelIds: string[]
  status: keyof typeof statuses
  scheduledAt: string | null
  updatedAt: string
  createdAt: string
  deliveries: {
    channelId: string
    status: 'pending' | 'publishing' | 'published' | 'failed'
    url?: string
    remoteId?: string
    error?: string
    publishedAt?: string
  }[]
}
export type State = { channels: Channel[]; posts: Post[]; media: Media[] }
export const manual = () => [
  ['xiaohongshu', t('小红书', 'RedNote'), 'https://creator.xiaohongshu.com/publish/publish'],
  ['douyin', t('抖音', 'Douyin'), 'https://creator.douyin.com/creator-micro/content/upload'],
  ['bilibili', t('哔哩哔哩', 'Bilibili'), 'https://member.bilibili.com/platform/upload/video/frame'],
  ['wechat', t('微信视频号', 'WeChat Channels'), 'https://channels.weixin.qq.com/platform'],
  ['tiktok', 'TikTok', 'https://www.tiktok.com/tiktokstudio/upload'],
]
const logos: Record<string, [typeof SiX | null, string]> = {
  x: [SiX, '#101218'],
  bluesky: [SiBluesky, '#1384ff'],
  instagram: [SiInstagram, 'linear-gradient(40deg,#ffc652 7%,#f93152 37%,#d62288 64%,#683be6)'],
  youtube: [SiYoutube, '#f21b2c'],
  facebook: [SiFacebook, '#1673ef'],
  threads: [SiThreads, '#17171a'],
  mastodon: [SiMastodon, '#6256f1'],
  telegram: [SiTelegram, '#22a6df'],
  linkedin: [null, '#0966b8'],
  pinterest: [SiPinterest, '#df0025'],
  xiaohongshu: [SiXiaohongshu, '#ff2741'],
  wechat: [SiWechat, '#06bc67'],
  douyin: [SiTiktok, '#101218'],
  tiktok: [SiTiktok, '#121212'],
  bilibili: [SiBilibili, '#f96c96'],
}
export function Logo({ id, size = 32 }: { id: string; size?: number }) {
  const [Icon, color] = logos[id] || [null, '#2759ef']
  return (
    <span
      className="logo"
      aria-hidden="true"
      style={{ width: size, height: size, background: color, fontSize: size * 0.57 }}
    >
      {Icon ? (
        <Icon size={size * (id === 'youtube' || id === 'xiaohongshu' ? 0.66 : 0.55)} />
      ) : id === 'linkedin' ? (
        <b style={{ fontFamily: 'Arial' }}>in</b>
      ) : (
        <HardDrive size={size * 0.55} />
      )}
    </span>
  )
}
export const bytes = (n: number) =>
  n < 1024 ** 2 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 ** 2).toFixed(1) + ' MB'
export const dateText = (value: string) =>
  new Date(value).toLocaleString(locale(), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const localTime = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
export const errorText = (err: unknown) =>
  err instanceof Error ? message(err.message) : t('操作失败，请重试', 'Something went wrong. Try again.')
export const mediaUrl = (id: string) => '/api/media/' + encodeURIComponent(id)
export function useCopyFeedback(duration = 1600) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const mark = () => {
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), duration)
  }
  return [copied, mark] as const
}
export async function api<T>(
  url: string,
  method = 'GET',
  body?: unknown,
  version?: string,
  requestId?: string,
): Promise<T> {
  const headers: Record<string, string> = { 'X-PostHub-Client': '1' }
  if (requestId) headers['Idempotency-Key'] = requestId
  if (version) headers['If-Unmodified-Since-Post'] = version
  const upload = body instanceof FormData
  if (body && !upload) headers['Content-Type'] = 'application/json'
  const res = await fetch('/api' + url, {
    method,
    headers,
    signal: AbortSignal.timeout(upload ? 300000 : url.includes('/web') ? 65000 : 35000),
    body: upload ? body : JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data)
    throw new Error(data?.error || t('请求失败，请检查本机服务。', 'Request failed. Check the local server.'))
  return data
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      className={wide ? 'wide' : ''}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section className="modal">
        <div className="row between">
          <h2>{title}</h2>
          <button className="icon" aria-label={t('关闭', 'Close')} onClick={close}>
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}
export function Asset({ media, controls = false }: { media: Media; controls?: boolean }) {
  return media.mime.startsWith('video/') ? (
    <video
      src={mediaUrl(media.id)}
      aria-label={media.name}
      controls={controls}
      playsInline
      preload="metadata"
    />
  ) : (
    <img loading="lazy" decoding="async" src={mediaUrl(media.id)} alt={media.name} />
  )
}
export function Drop({
  add,
  busy,
  compact = false,
}: {
  add: (files: File[]) => void
  busy: boolean
  compact?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        hidden
        aria-label={t('选择本地文件', 'Choose local files')}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
        onChange={(e) => {
          add(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
      <button
        className={compact ? 'btn' : 'upload'}
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          e.currentTarget.classList.add('hover')
        }}
        onDragLeave={(e) => e.currentTarget.classList.remove('hover')}
        onDrop={(e) => {
          e.preventDefault()
          e.currentTarget.classList.remove('hover')
          if (!busy) add(Array.from(e.dataTransfer.files))
        }}
      >
        {compact ? (
          <>
            <ImagePlus size={17} />
            {busy ? t('上传中…', 'Uploading…') : t('上传素材', 'Upload media')}
          </>
        ) : (
          <>
            <span className="uploadIcon">
              <CloudUpload size={22} />
            </span>
            <span>
              {busy ? (
                t('正在上传…', 'Uploading…')
              ) : (
                <>
                  {t('拖放图片或视频到这里，或', 'Drop images or videos here, or')}{' '}
                  <b>{t('点击上传', 'browse files')}</b>
                </>
              )}
              <small>
                {t(
                  'JPG、PNG、WebP、MP4、MOV、WebM · 单文件最大 1 GB',
                  'JPG, PNG, WebP, MP4, MOV, WebM · Up to 1 GB per file',
                )}
              </small>
            </span>
          </>
        )}
      </button>
    </>
  )
}
