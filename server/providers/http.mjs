import { openAsBlob } from 'node:fs'

// Only these errors are safe to persist in the queue. Transport errors can
// include the request URL (which contains the token in Telegram's Bot API).
export class DeliveryError extends Error {}

export function required(value, message = '平台没有返回完整的回执，请先检查平台记录再重试') {
  if (!value) throw new DeliveryError(message)
  return value
}

export function bearer(token) {
  return { Authorization: `Bearer ${token}` }
}

export function json(body, token) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && bearer(token)) },
    body: JSON.stringify(body),
  }
}

export function blob(file) {
  return openAsBlob(file.path, { type: file.mime })
}

const notices = {
  400: '请检查文案、素材和账号配置',
  401: '授权无效或已过期，请更新凭据',
  402: '请检查 API 额度及计费设置',
  403: '请检查发布权限、账号限制和 API 额度',
  404: '请检查目标地址和账号权限',
  413: '素材超出平台大小限制',
  422: '文案或媒体不符合平台要求',
  429: '请求过于频繁，请稍后重试',
}

export async function request(url, init, step, timeout = 30_000) {
  const response = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    const hint = notices[response.status] ?? '请检查平台记录再重试'
    throw new DeliveryError(`${step}失败（HTTP ${response.status}），${hint}`)
  }
  return response
}

export async function read(url, init, step, timeout) {
  const response = await request(url, init, step, timeout)
  return required(await response.json().catch(() => null))
}
