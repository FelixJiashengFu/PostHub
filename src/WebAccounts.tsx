import { useState } from 'react'
import { ArrowUpRight, Check, Globe2, ShieldCheck, Unlink2 } from 'lucide-react'
import { api, dateText, errorText, type Channel, type Post } from './shared'
import { t } from './i18n'

type TaskProps = {
  channel: Channel
  changed: () => Promise<void>
  notify: (message: string, error?: boolean) => void
}
export function WebSettings({ channel: c, changed, notify, close }: TaskProps & { close: () => void }) {
  const [working, setWorking] = useState(false)
  const [remove, confirmRemove] = useState(false)
  async function check(unlink = false) {
    setWorking(true)
    try {
      if (unlink) await api('/web-accounts/' + c.id, 'DELETE')
      else await api('/web-accounts/' + c.id + '/check', 'POST', { link: true })
      await changed()
      close()
      notify(
        unlink
          ? t('已解除本机关联。', 'Browser profile unlinked.')
          : t('已通过浏览器核对登录账号。', 'Browser profile verified.'),
      )
    } catch (e) {
      notify(errorText(e), true)
    } finally {
      setWorking(false)
    }
  }
  return (
    <section className="webBox">
      <h3>
        <Globe2 size={16} />
        {t('网页辅助发布', 'Browser publishing')}
      </h3>
      {c.webAccount && (
        <p>
          <b>{c.webAccount.handle}</b> · {t('上次核对', 'Last checked')} {dateText(c.webAccount.checkedAt)}
        </p>
      )}
      <p>
        {c.webSupported
          ? t(
              '使用本机 Chrome 核对官方页面的账号，登录凭据留在浏览器中。网页发布需要在平台确认，不能自动排期。',
              'PostHub checks your profile in Chrome. Sign-in credentials stay in your browser. Finish publishing on the platform. Browser posts cannot be scheduled.',
            )
          : t(
              '如需关联网页身份，请先在本机配置 Chrome 连接器。',
              'Set up the local Chrome connector to link this profile.',
            )}
      </p>
      <div className="actions">
        {remove ? (
          <>
            <button className="btn" disabled={working} onClick={() => confirmRemove(false)}>
              {t('取消', 'Cancel')}
            </button>
            <button className="danger" disabled={working} onClick={() => check(true)}>
              {t('确认解除关联', 'Confirm unlink')}
            </button>
          </>
        ) : (
          <>
            {c.webSupported && (
              <button className="btn" disabled={working} onClick={() => check()}>
                <ShieldCheck size={16} />
                {working
                  ? t('核对中…', 'Checking…')
                  : c.webAccount
                    ? t('重新核对', 'Check again')
                    : t('关联当前账号', 'Link profile')}
              </button>
            )}
            <a className="link" target="_blank" rel="noreferrer" href={c.webHome}>
              {t('前往平台', 'Open site')}
              <ArrowUpRight size={14} />
            </a>
            {c.webAccount && (
              <button disabled={working} className="quiet" onClick={() => confirmRemove(true)}>
                <Unlink2 size={14} />
                {t('解除关联', 'Unlink')}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

export function BlueskyLogin({ channel: c, changed, notify, close }: TaskProps & { close: () => void }) {
  const [handle, setHandle] = useState(c.webAccount?.handle || '')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  async function authorize() {
    if (location.hostname !== '127.0.0.1') {
      window.location.assign('http://127.0.0.1:' + location.port + '/#accounts')
      return
    }
    setBusy(true)
    try {
      const result = await api<{ url: string }>('/connect/bluesky', 'POST', { handle })
      if (new URL(result.url).origin !== 'https://bsky.social')
        throw Error(t('授权地址无效。', 'Invalid authorization URL.'))
      window.location.assign(result.url)
    } catch (err) {
      notify(errorText(err), true)
      setBusy(false)
    }
  }
  async function revoke() {
    setBusy(true)
    try {
      await api('/connect/bluesky', 'DELETE')
      close()
      notify(t('已解除授权。', 'Authorization removed.'))
    } catch (e) {
      notify(errorText(e), true)
    } finally {
      await changed()
      setBusy(false)
    }
  }
  return (
    <section className="webBox">
      <h3>
        <ShieldCheck size={16} />
        Bluesky OAuth
      </h3>
      {c.oauth ? (
        <>
          <p>
            {c.handle} · {t('已授权创建帖子和上传素材。', 'Authorized to create posts and upload media.')}
          </p>
          {confirm ? (
            <div className="actions">
              <button className="btn" onClick={() => setConfirm(false)}>
                {t('取消', 'Cancel')}
              </button>
              <button className="danger" disabled={busy} onClick={revoke}>
                {t('确认撤销', 'Confirm revocation')}
              </button>
            </div>
          ) : (
            <button className="btn" onClick={() => setConfirm(true)}>
              {t('撤销授权', 'Revoke access')}
            </button>
          )}
        </>
      ) : (
        <>
          <p>
            {t(
              '仅申请创建帖子、上传图片和视频的权限。授权信息保存在本机，过期后需要重新授权。',
              'Requests permission to create posts and upload images and videos. The grant stays on this device and may need renewal.',
            )}
          </p>
          <label>
            {t('Bluesky 用户名', 'Bluesky handle')}
            <input
              type="text"
              placeholder="name.bsky.social"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
            />
          </label>
          <button className="primary oauthStart" disabled={busy || !handle.trim()} onClick={authorize}>
            {busy ? t('正在连接…', 'Connecting…') : t('通过 Bluesky 授权', 'Authorize with Bluesky')}
            <ArrowUpRight size={15} />
          </button>
          <div className="authDivider" />
          <h3>{t('或使用应用密码', 'Or use an app password')}</h3>
        </>
      )}
    </section>
  )
}

export function WebAction({ channel, post, changed, notify }: TaskProps & { post: Post }) {
  const [working, wait] = useState(false)
  const [ready, setReady] = useState<{ updatedAt: string; handle: string; composer: string }>()
  const [url, setURL] = useState('')
  const account = channel.webAccount
  if (!account) return null
  const { handle } = account
  const verified = ready?.updatedAt === post.updatedAt && ready.handle === handle
  const action = '/posts/' + post.id + '/web/' + channel.id
  async function check() {
    wait(true)
    try {
      const result = await api<{ composer: string }>(action + '/prepare', 'POST', {
        updatedAt: post.updatedAt,
        expectedHandle: handle,
      })
      setReady({ updatedAt: post.updatedAt, handle, composer: result.composer })
      await changed()
    } catch (e) {
      notify(errorText(e), true)
    } finally {
      wait(false)
    }
  }
  async function record() {
    wait(true)
    try {
      await api(action + '/receipt', 'POST', {
        updatedAt: post.updatedAt,
        expectedHandle: handle,
        url,
        confirmed: true,
      })
      await changed()
      notify(t('网页发布回执已记录。', 'Browser receipt saved.'))
    } catch (e) {
      notify(errorText(e), true)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="webAction">
      <div className="verified">
        <Globe2 size={15} />
        <strong>{handle}</strong> · {t('网页辅助', 'Browser')}
      </div>
      {verified ? (
        <>
          <p>
            {t(
              '账号已核对。打开官方页面并确认账号、文案及素材，成功后粘贴真实作品链接。',
              'Profile checked. Confirm your account, text and media on the platform. Paste the published post URL after it goes live.',
            )}
          </p>
          <a href={ready.composer} className="link" target="_blank" rel="noreferrer">
            {t('打开发布页', 'Open publishing page')}
            <ArrowUpRight size={14} />
          </a>
          <input
            type="url"
            value={url}
            placeholder={t('已发布作品链接', 'Published post URL')}
            aria-label={t('作品链接', 'Post URL')}
            onChange={(e) => setURL(e.target.value)}
          />
          <div className="row">
            <button className="btn" disabled={working || !url.trim()} onClick={record}>
              <Check size={15} />
              {t('确认已发布并登记', 'Confirm published')}
            </button>
          </div>
        </>
      ) : (
        <button className="link" disabled={working || !channel.webSupported} onClick={check}>
          <ShieldCheck size={15} />
          {working ? t('正在核对…', 'Checking…') : t('核对账号，准备网页发布', 'Check account and prepare')}
        </button>
      )}
    </div>
  )
}
