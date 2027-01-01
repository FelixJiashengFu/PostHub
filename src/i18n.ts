import { useSyncExternalStore } from 'react'
import type { Channel } from './shared'

type Language = 'zh' | 'en'
const listeners = new Set<() => void>()
let selected: Language = localStorage.getItem('posthub-language') === 'en' ? 'en' : 'zh'
export const language = () => selected
export const t = (zh: string, en: string) => (selected === 'en' ? en : zh)
export const locale = () => t('zh-CN', 'en-US')
document.documentElement.lang = locale()
export function switchLanguage() {
  selected = selected === 'en' ? 'zh' : 'en'
  document.documentElement.lang = locale()
  localStorage.setItem('posthub-language', selected)
  for (const listener of listeners) listener()
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const useLanguage = () => useSyncExternalStore(subscribe, language)

const channels: Record<string, [string, string]> = {
  local: ['Local test', 'Test the entire workflow without sending your post to a social network.'],
  x: ['X', 'Text, up to 4 images or 1 MP4. Requires a user token with write access.'],
  bluesky: ['Bluesky', 'Public text, up to 4 images or 1 MP4.'],
  mastodon: ['Mastodon', 'Text, up to 4 images or 1 MP4, subject to your server’s limits.'],
  instagram: [
    'Instagram',
    '1 MP4 or MOV Reel up to 300 MB. Requires a professional account and Facebook Login for Business.',
  ],
  youtube: ['YouTube', 'One video. The first line is the title. Visibility defaults to private.'],
  telegram: ['Telegram', 'Send to a chat or channel. Captions can be up to 1,024 characters.'],
  facebook: ['Facebook', 'Text posts to a Page with a Page token.'],
  threads: ['Threads', 'Text only, up to 500 characters. Emoji count by UTF-8 byte length.'],
  linkedin: ['LinkedIn', 'Public text posts to a personal profile.'],
  pinterest: ['Pinterest', 'One JPEG or PNG up to 20 MB with a description of up to 800 characters.'],
  xiaohongshu: ['RedNote', 'Open the RedNote creator portal to finish publishing.'],
  douyin: ['Douyin', 'Open Douyin Creator Center to finish publishing.'],
  bilibili: ['Bilibili', 'Open Bilibili Creator Center to finish publishing.'],
  wechat: ['WeChat Channels', 'Finish posting in WeChat Channels Assistant.'],
  tiktok: ['TikTok', 'Open TikTok Studio to finish publishing.'],
}
const privacy: Record<string, string> = {
  仅自己可见: 'Only you',
  私享: 'Private',
  公开: 'Public',
  不公开列出: 'Unlisted',
}
export function localized(c: Channel): Channel {
  if (language() === 'zh' || !channels[c.id]) return c
  const [name, description] = channels[c.id]
  return {
    ...c,
    name,
    description,
    handle: ['youtube', 'local'].includes(c.id) ? (privacy[c.handle] ?? c.handle) : c.handle,
  }
}

const errors: [RegExp, string][] = [
  [
    /当前浏览器账号已更改|作品账号与所关联/,
    'The browser account does not match. Switch back to the linked profile or unlink it first.',
  ],
  [/尚未识别到登录账号/, 'Sign in on the platform, then check your account again.'],
  [/请先配置 Chrome|无法连接 Chrome/, 'Check the local Chrome connector and its extension.'],
  [/正在核对账号/, 'This profile is already being checked.'],
  [/作品链接/, 'Enter a published post URL from the selected platform.'],
  [
    /草稿或渠道|草稿已发生变化|其他窗口|已被其他操作|已有发布记录/,
    'The post has changed. Reopen it before continuing.',
  ],
  [/正在使用|仍有帖子/, 'A post still uses this file. Remove it from that post first.'],
  [/未知的发布渠道|此渠道不支持/, 'This channel is unavailable.'],
  [/先取消|待发任务/, 'Unschedule pending posts or wait for active deliveries to finish.'],
  [/未找到授权/, 'No active authorization found.'],
  [/移除本地授权/, 'Local credentials removed. Check access on the original platform.'],
  [/无法开始 Bluesky/, 'Check your Bluesky handle and connection, then try again.'],
  [/Bluesky 授权/, 'Check the account and authorize Bluesky again.'],
  [
    /连接中断|结果未知|中断|回执|平台记录/,
    'Delivery is uncertain. Check the original platform before retrying.',
  ],
  [/已在|重复|编号已使用/, 'This action was already submitted. Check your recent posts.'],
  [/支持 JPG|上传图片或视频|文件名/, 'Choose a JPEG, PNG, WebP, MP4, MOV or WebM file.'],
  [/单个文件|文件大小/, 'Check the file size. The maximum is 1 GB.'],
  [/权限|授权|令牌|登录/, 'Check account authorization, permissions and the access token.'],
  [/额度|频繁/, 'The platform limit was reached. Check your quota or retry later.'],
  [/有效的|输入数字|实例根地址|配置|目标 ID/, 'Check the account ID and all configuration fields.'],
  [/字数|文案|字符|标题|介绍|纯文字/, 'Check the text length, title and channel requirements.'],
  [/时间|日期/, 'Check the date, time and time zone.'],
  [/文件|素材|图片|视频|上传/, 'Check media type, count, file size and availability.'],
  [/互动数据|查询/, 'Statistics are unavailable. Check visibility and permissions, then try again.'],
  [/找不到|不存在/, 'Item not found. Refresh PostHub and try again.'],
  [/先关联|已关联的网页/, 'Link each selected browser account first.'],
  [/网络|请求|服务/, 'Could not reach the service. Check your connection and PostHub.'],
]
export function message(value: string): string {
  if (language() === 'zh' || !/[\p{Script=Han}]/u.test(value)) return value
  const code = value.match(/HTTP \d+/)?.[0]
  const result =
    errors.find(([pattern]) => pattern.test(value))?.[1] ??
    'The operation could not be completed. Check your settings and try again.'
  return code ? code + ' · ' + result : result
}
