import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { createApp } from '../server/app.mjs'

test('MCP runs against the real HTTP server, checks profiles, imports only staged media and never publishes a handoff', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'posthub-mcp-'))
  const inbox = join(directory, 'inbox')
  mkdirSync(inbox)
  const service = createApp({ directory, port: 0, browser: { probe: async () => 'example' } })
  const http = service.app.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const port = http.address().port
  const client = new Client({ name: 'posthub-check', version: '1' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../mcp/index.mjs', import.meta.url))],
    env: {
      POSTHUB_PORT: String(port),
      POSTHUB_INBOX: inbox,
      POSTHUB_BROWSER_HANDOFF: '1',
      POSTHUB_AUTOSTART: '1',
    },
  })
  t.after(async () => {
    await client.close()
    await new Promise((resolve) => http.close(resolve))
    service.store.close()
    rmSync(directory, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + port
  await fetch(origin + '/api/web-accounts/x/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin, 'X-PostHub-Client': '1' },
    body: JSON.stringify({ link: true }),
  })
  await client.connect(transport)
  async function call(name, args = {}, error = false) {
    const result = await client.callTool({ name, arguments: args })
    assert.equal(Boolean(result.isError), error, name + ' ' + result.content[0].text.slice(0, 100))
    return result.structuredContent
  }
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  writeFileSync(join(inbox, 'sample.png'), png)
  await call('import_media', { name: '../sample.png' }, true)
  if (process.platform !== 'win32') {
    symlinkSync(join(inbox, 'sample.png'), join(inbox, 'alias.png'))
    await call('import_media', { name: 'alias.png' }, true)
  }
  const { media } = await call('import_media', { name: 'sample.png' })
  assert.equal(media.name, 'sample.png')
  assert.equal((await call('list_media')).total, 1)
  assert.equal((await call('check_web_account', { channelId: 'x' })).account.handle, 'example')
  assert.deepEqual((await call('get_video_plan')).targets, [])
  const { post } = await call('create_draft', { text: 'photo', channelIds: ['x'], mediaIds: [media.id] })
  const input = { channelId: 'x', postId: post.id, updatedAt: post.updatedAt, expectedHandle: 'example' }
  await call('prepare_web_post', { ...input, expectedHandle: 'other' }, true)
  const prepared = await call('prepare_web_post', input)
  assert.equal(prepared.sent, false)
  assert.deepEqual(Buffer.from(await (await fetch(prepared.media[0].downloadUrl)).arrayBuffer()), png)
  assert.equal(service.store.getPost(post.id).status, 'draft')
  assert.equal((await call('list_posts', { channelId: 'x', status: 'draft' })).total, 1)
  await call(
    'record_web_receipt',
    { ...input, confirmed: false, url: 'https://x.com/example/status/1' },
    true,
  )
  const result = await call('record_web_receipt', {
    ...input,
    confirmed: true,
    url: 'https://x.com/example/status/1',
  })
  assert.equal(result.post.status, 'published')
  assert.equal(
    (await call('get_post', { postId: post.id })).post.deliveries[0].url,
    'https://x.com/example/status/1',
  )
})
