import { useEffect, useRef, type ReactNode } from 'react'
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
  draft: '草稿',
  scheduled: '待发布',
  published: '已发布',
  publishing: '发布中',
  partial: '部分失败',
  failed: '发布失败',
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
export const manual = [
  ['xiaohongshu', '小红书', 'https://creator.xiaohongshu.com/publish/publish'],
  ['douyin', '抖音', 'https://creator.douyin.com/creator-micro/content/upload'],
  ['bilibili', '哔哩哔哩', 'https://member.bilibili.com/platform/upload/video/frame'],
  ['wechat', '微信视频号', 'https://channels.weixin.qq.com/platform'],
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
  new Date(value).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const localTime = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
export const errorText = (err: unknown) => (err instanceof Error ? err.message : '操作失败，请重试')
export const mediaUrl = (id: string) => '/api/media/' + encodeURIComponent(id)
export async function api<T>(url: string, method = 'GET', body?: unknown, version?: string): Promise<T> {
  const headers: Record<string, string> = { 'X-PostHub-Client': '1' }
  if (version) headers['If-Unmodified-Since-Post'] = version
  const upload = body instanceof FormData
  if (body && !upload) headers['Content-Type'] = 'application/json'
  const res = await fetch('/api' + url, { method, headers, body: upload ? body : JSON.stringify(body) })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw new Error(data?.error || '请求失败，请检查本机服务。')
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
          <button className="icon" aria-label="关闭" onClick={close}>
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
    <img src={mediaUrl(media.id)} alt={media.name} />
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
        aria-label="选择本地文件"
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
            {busy ? '上传中…' : '上传素材'}
          </>
        ) : (
          <>
            <span className="uploadIcon">
              <CloudUpload size={22} />
            </span>
            <span>
              {busy ? (
                '正在上传…'
              ) : (
                <>
                  拖放图片或视频到这里，或 <b>点击上传</b>
                </>
              )}
              <small>JPG、PNG、WebP、MP4、MOV、WebM · 单文件最大 1 GB</small>
            </span>
          </>
        )}
      </button>
    </>
  )
}
