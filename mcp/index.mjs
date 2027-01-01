import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const port = process.env.POSTHUB_PORT || '4783'
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  throw new Error('POSTHUB_PORT 应为 1 至 65535 的整数。')
}
const api = `http://127.0.0.1:${Number(port)}/api`
const allowPublish = process.env.POSTHUB_ALLOW_PUBLISH === '1'
const server = new McpServer({ name: 'posthub', version: '1.0.0' })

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
      signal: AbortSignal.timeout(10000),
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
        const result = await run(args)
        return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result }
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error.message }] }
      }
    },
  )
}

const id = z.string().min(1).max(128)
const pageArgs = {
  query: z.string().max(300).optional(),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(50).default(10),
}

function page(key, items, { offset, limit }) {
  const next = offset + limit
  return {
    [key]: items.slice(offset, next),
    total: items.length,
    nextOffset: next < items.length ? next : null,
  }
}

function contains(value, query) {
  return !query || value.toLowerCase().includes(query.toLowerCase())
}

tool(
  'list_channels',
  '查询 PostHub 渠道、账号配置状态、内容限制及本客户端的发布权限。',
  {},
  read,
  async () => {
    const { channels } = await request('/state')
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
    const { media } = await request('/state')
    const results = media
      .filter(
        (item) => contains(item.name, args.query) && (!args.type || item.mime.startsWith(args.type + '/')),
      )
      .map(({ id, name, mime, size, createdAt }) => ({ id, name, mime, size, createdAt }))
    return page('media', results, args)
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
  async (args) => {
    const { posts } = await request('/state')
    const results = posts
      .filter(
        (post) =>
          (!args.status || post.status === args.status) &&
          (!args.channelId || post.channelIds.includes(args.channelId)) &&
          contains(post.text, args.query),
      )
      .map(({ id, status, text, channelIds, mediaIds, scheduledAt, updatedAt }) => ({
        id,
        status,
        preview: Array.from(text).slice(0, 160).join(''),
        channelIds,
        mediaIds,
        scheduledAt,
        updatedAt,
      }))
    return page('posts', results, args)
  },
)

async function findPost(postId) {
  const { posts } = await request('/state')
  const post = posts.find((item) => item.id === postId)
  if (!post) throw new Error('找不到帖子，请先调用 list_posts。')
  return post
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

await server.connect(new StdioServerTransport())
