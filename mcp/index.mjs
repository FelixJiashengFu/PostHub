import { ensureReady, importMedia } from './runtime.mjs'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { version } from '../server/version.mjs'

const port = process.env.POSTHUB_PORT || '4783'
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  throw new Error('POSTHUB_PORT 应为 1 至 65535 的整数。')
}
const api = `http://127.0.0.1:${Number(port)}/api`
const allowPublish = process.env.POSTHUB_ALLOW_PUBLISH === '1'
const server = new McpServer({ name: 'posthub', version })

async function request(path, method = 'GET', data, draftVersion) {
  const headers = { 'X-PostHub-Client': '1' }
  if (data) headers['Content-Type'] = 'application/json'
  if (draftVersion) headers['X-PostHub-Draft-Updated-At'] = draftVersion

  let response, body
  try {
    response = await fetch(api + path, {
      method,
      headers,
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(path.includes('/web') ? 60000 : 10000),
      redirect: 'error',
    })
    body = await response.json()
  } catch {
    throw new Error(
      `无法取得 PostHub 响应，请检查本机服务和端口 ${port}。写入后如未收到结果，请先查询帖子状态，避免重复提交。`,
    )
  }
  if (!response.ok) throw new Error(body?.error || `PostHub HTTP ${response.status}`)
  return body
}

const read = { readOnlyHint: true, openWorldHint: false }
const edit = { readOnlyHint: false, openWorldHint: false, destructiveHint: true }
const send = { readOnlyHint: false, openWorldHint: true, destructiveHint: true, idempotentHint: false }

function tool(name, description, schema, annotations, run) {
  server.registerTool(
    name,
    {
      description,
      inputSchema: z.object(schema).strict(),
      annotations,
    },
    async (args) => {
      try {
        await ensureReady(api, port)
        const result = await run(args)
        return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result }
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error.message }] }
      }
    },
  )
}

const id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/)
const pageArgs = {
  query: z.string().max(300).optional(),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(50).default(10),
}

tool(
  'list_channels',
  '查询 PostHub 渠道、账号配置状态、内容限制及本客户端的发布权限。',
  {},
  read,
  async () => {
    const { channels } = await request('/channels')
    return { channels, allowPublish }
  },
)

tool(
  'list_media',
  '按文件名和类型查找素材库中的文件，返回素材 ID 和元数据。',
  {
    ...pageArgs,
    type: z.enum(['image', 'video']).optional(),
  },
  read,
  async (args) => {
    const page = await request('/media?' + new URLSearchParams(args))
    return {
      ...page,
      media: page.media.map(({ id, name, mime, size, createdAt }) => ({ id, name, mime, size, createdAt })),
    }
  },
)

tool(
  'list_posts',
  '按正文、状态和渠道搜索帖子摘要。使用 get_post 核对完整正文与发布结果。',
  {
    ...pageArgs,
    channelId: id.optional(),
    status: z.enum(['draft', 'scheduled', 'publishing', 'published', 'partial', 'failed']).optional(),
  },
  read,
  (args) => request('/posts?' + new URLSearchParams(args)),
)

async function findPost(postId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(postId)) throw new Error('无效的帖子编号。')
  return request('/posts/' + encodeURIComponent(postId))
}

tool(
  'get_post',
  '查看一条帖子的完整内容、版本和各渠道的投递状态。',
  { postId: id },
  read,
  async ({ postId }) => ({ post: await findPost(postId) }),
)

const draftFields = {
  text: z.string(),
  channelIds: z.array(id).describe('使用 list_channels 返回的渠道 ID。'),
  mediaIds: z.array(id).describe('按展示顺序提供 list_media 返回的素材 ID，无素材时传空数组。'),
}
const versionFields = {
  postId: id,
  updatedAt: z.string().datetime().describe('从核对过的草稿原样复制 updatedAt。'),
}

tool(
  'create_draft',
  '新建本地草稿，不会安排发布。',
  draftFields,
  { ...edit, destructiveHint: false, idempotentHint: false },
  async (args) => ({
    post: await request('/posts', 'POST', { ...args, scheduledAt: null }),
  }),
)

async function changeDraft({ postId, updatedAt }, prepare) {
  const post = await findPost(postId)
  if (post.status !== 'draft' || post.updatedAt !== updatedAt) {
    throw new Error('这条帖子已修改或不再是草稿，请重新查看并核对。')
  }
  const data = prepare(post)
  return { post: await request('/posts/' + encodeURIComponent(post.id), 'PUT', data, updatedAt) }
}

tool(
  'update_draft',
  '完整替换现有草稿的正文、渠道和素材。只能修改草稿，不会发布。',
  {
    ...versionFields,
    ...draftFields,
  },
  edit,
  (args) =>
    changeDraft(args, () => ({
      text: args.text,
      channelIds: args.channelIds,
      mediaIds: args.mediaIds,
      scheduledAt: null,
    })),
)

if (allowPublish) {
  const confirmation = {
    ...versionFields,
    confirmedChannelIds: z.array(id).min(1).describe('经用户确认的全部目标渠道 ID，须与草稿顺序一致。'),
  }

  function enqueue(args) {
    return changeDraft(args, ({ text, channelIds, mediaIds }) => {
      if (
        channelIds.length !== args.confirmedChannelIds.length ||
        channelIds.some((value, index) => value !== args.confirmedChannelIds[index])
      ) {
        throw new Error('确认的渠道与草稿不一致。')
      }
      if (args.scheduledAt && !(Date.parse(args.scheduledAt) > Date.now())) {
        throw new Error('定时时间必须在未来，请核对时区。')
      }
      const scheduledAt = args.scheduledAt
        ? new Date(args.scheduledAt).toISOString()
        : new Date().toISOString()
      return { text, channelIds, mediaIds, scheduledAt }
    })
  }

  tool(
    'schedule_draft',
    '仅在用户明确确认草稿全文、素材、渠道及未来时间后安排自动发布。',
    {
      ...confirmation,
      scheduledAt: z.string().datetime({ offset: true }).describe('带 Z 或时区偏移的 ISO 8601 未来时间。'),
      confirmSchedule: z.literal(true),
    },
    send,
    enqueue,
  )

  tool(
    'publish_draft',
    '仅在用户明确确认草稿全文、素材、渠道并要求立即发布后提交。请另用 get_post 核实结果。',
    {
      ...confirmation,
      confirmPublishNow: z.literal(true),
    },
    send,
    enqueue,
  )
}

if (process.env.POSTHUB_INBOX) {
  tool(
    'import_media',
    '从已配置的 PostHub 收件目录导入一个图片或视频，仅接受文件名，不能读取任意路径。',
    { name: z.string().min(1).max(256) },
    { ...edit, destructiveHint: false },
    async ({ name }) => {
      try {
        return await importMedia(process.env.POSTHUB_INBOX, name, api)
      } catch {
        throw new Error('导入失败，请核对收件目录、文件名、大小和格式。')
      }
    },
  )
}
if (process.env.POSTHUB_BROWSER_HANDOFF === '1') {
  const webTarget = { ...versionFields, channelId: id, expectedHandle: z.string().min(1).max(253) }
  tool(
    'get_video_plan',
    '查看本机配置的视频分发清单、画幅、网页辅助或 API 状态。不会创建草稿。',
    {},
    read,
    () => request('/video-plan'),
  )
  tool(
    'prepare_video_drafts',
    '按本机视频清单分平台保存草稿。只使用已有素材，不发布、不排期。同一批次重复提交请用同一个 batchId。',
    {
      batchId: z
        .string()
        .min(12)
        .max(60)
        .regex(/^[a-zA-Z0-9_-]+$/),
      text: z.string().max(30000),
      captions: z.record(id, z.string().max(30000)).optional(),
      files: z
        .object({ landscape: id.optional(), portrait: id.optional(), portraitCanvas: id.optional() })
        .strict(),
      channelIds: z.array(id).min(1).optional(),
    },
    { ...edit, destructiveHint: false, idempotentHint: true },
    (args) => request('/video-drafts', 'POST', args),
  )
  tool(
    'check_web_account',
    '用 Chrome 官方网页核对已关联身份，不读取密码或平台令牌，不发帖。',
    { channelId: id },
    { ...edit, openWorldHint: true, destructiveHint: false },
    ({ channelId }) => request('/web-accounts/' + channelId + '/check', 'POST', {}),
  )
  tool(
    'prepare_web_post',
    '为已授权的网页辅助发布核对账号并返回创作页和草稿素材。此工具不代为提交。发布前还需检查创作页账号和用户指令。',
    webTarget,
    { ...edit, openWorldHint: true, destructiveHint: false },
    async ({ postId, channelId, updatedAt, expectedHandle }) => {
      const data = await request('/posts/' + postId + '/web/' + channelId + '/prepare', 'POST', {
        updatedAt,
        expectedHandle,
      })
      return {
        ...data,
        media: data.media.map((m) => ({
          ...m,
          downloadUrl: api + '/media/' + encodeURIComponent(m.id) + '?download',
        })),
      }
    },
  )
  tool(
    'record_web_receipt',
    '仅在平台确认发布成功并取得该账号真实作品链接后记录回执。不可将草稿链接、上传页或未确认结果登记为成功。',
    { ...webTarget, url: z.string().url().max(2048), confirmed: z.literal(true) },
    edit,
    async ({ postId, channelId, ...body }) => ({
      post: await request('/posts/' + postId + '/web/' + channelId + '/receipt', 'POST', body),
    }),
  )
}
await server.connect(new StdioServerTransport())
