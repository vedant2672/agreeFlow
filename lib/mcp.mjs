import {create, update, get} from './store.mjs'
import {isPlainObject, safeEqual} from './domain.mjs'

const text = description => ({type: 'string', description})
const price = {type: 'integer', minimum: 0, description: 'Whole Indian rupees'}
const days = {type: 'integer', minimum: 0, description: 'Calendar days'}

function tool(name, description, properties, required = Object.keys(properties)) {
  return {
    name,
    description,
    inputSchema: {type: 'object', properties, required, additionalProperties: false},
  }
}

export const tools = [
  tool(
    'create_proposal',
    'Create an editable draft in AgreeFlow. Use only the agreed price and duration. Nothing is shared with the client.',
    {
      client: text('Client name'),
      title: text('Project name'),
      summary: text('Short project overview'),
      deliverables: text('One deliverable per line'),
      exclusions: text('Out of scope, one per line (optional)'),
      terms: text('Payment milestones, one per line (optional)'),
      price: {...price, minimum: 1},
      days: {...days, minimum: 1},
    },
    ['client', 'title', 'summary', 'deliverables', 'price', 'days']
  ),
  tool(
    'create_change_request',
    'Add a priced change for client review to an already approved project. Only after owner confirmation. Does not approve the change.',
    {
      projectId: text('16-character project ID from dashboard'),
      title: text('Description of additional work'),
      price,
      days,
    }
  ),
]

function validateArgs(def, args) {
  if (!isPlainObject(args)) return 'Arguments must be a JSON object.'
  const {properties, required = [], additionalProperties} = def.inputSchema
  for (const key of required) {
    if (!(key in args)) return `Missing required field: ${key}.`
  }
  if (additionalProperties === false) {
    for (const key of Object.keys(args)) {
      if (!(key in properties)) return `Unknown field: ${key}.`
    }
  }
  for (const [key, val] of Object.entries(args)) {
    const schema = properties[key]
    if (!schema) continue
    if (schema.type === 'string' && typeof val !== 'string') {
      return `Field "${key}" must be a string.`
    }
    if (schema.type === 'integer') {
      if (!Number.isInteger(val) || (schema.minimum !== undefined && val < schema.minimum)) {
        return `Field "${key}" must be a whole number >= ${schema.minimum ?? 0}.`
      }
    }
  }
  return null
}

function allowedOrigin(origin, host) {
  if (!origin) return true
  if (origin === 'https://claude.ai' || origin === 'https://claude.com') return true
  if (host && origin === 'https://' + host) return true
  if (!process.env.VERCEL && host && origin === 'http://' + host) return true
  return false
}

export async function handleMcp(req, res, {requireToken = false} = {}) {
  res.setHeader('Cache-Control', 'no-store')

  if (requireToken) {
    const expected =
      process.env.MCP_TOKEN || (process.env.LOCAL_DEMO === '1' && !process.env.VERCEL ? 'local-demo' : '')
    const provided = Array.isArray(req.query?.token) ? req.query.token[0] : req.query?.token
    if (!expected || !safeEqual(provided, expected)) return res.status(404).end()
  }

  if (!allowedOrigin(req.headers.origin, req.headers.host)) return res.status(403).end()

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end()
  }

  const contentType = req.headers['content-type'] || ''
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return res.status(415).json({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Content-Type must be application/json'}})
  }

  if (!isPlainObject(req.body)) {
    return res.status(400).json({jsonrpc: '2.0', id: null, error: {code: -32600, message: 'Invalid JSON-RPC request object'}})
  }

  const {id, method, params = {}} = req.body
  if (id === undefined) {
    if (typeof method !== 'string' || !method) {
      return res.status(400).json({jsonrpc: '2.0', id: null, error: {code: -32600, message: 'Invalid JSON-RPC notification'}})
    }
    return res.status(202).end()
  }

  const reply = result => res.json({jsonrpc: '2.0', id, result})
  const fail = (code, message) => res.json({jsonrpc: '2.0', id, error: {code, message}})

  if (typeof method !== 'string' || !method || !isPlainObject(params)) {
    return fail(-32600, 'Invalid request')
  }

  const meta = {capabilities: {tools: {listChanged: false}}, serverInfo: {name: 'AgreeFlow', version: '1.0.0'}}
  if (method === 'initialize') {
    return reply({
      ...meta,
      protocolVersion: ['2025-03-26', '2025-06-18', '2025-11-25'].includes(params.protocolVersion)
        ? params.protocolVersion
        : '2025-11-25',
    })
  }
  if (method === 'server/discover') return reply({...meta, protocolVersions: ['2026-07-28']})
  if (method === 'ping') return reply({})
  if (method === 'tools/list') return reply({tools})
  if (method !== 'tools/call') return fail(-32601, 'Method not found')

  const def = tools.find(t => t.name === params.name)
  if (!def) return fail(-32602, 'Unknown tool')

  const args = params.arguments ?? {}
  const validationError = validateArgs(def, args)
  if (validationError) {
    return reply({isError: true, content: [{type: 'text', text: validationError}]})
  }

  try {
    let p
    if (params.name === 'create_proposal') {
      p = await create(args, 'Claude MCP')
    } else {
      const existing = await get(args.projectId)
      p = await update(args.projectId, 'quote', args, existing.rev, false, 'Claude MCP')
    }
    const base =
      process.env.APP_URL || ((process.env.VERCEL ? 'https' : 'http') + '://' + req.headers.host)
    const url = `${base}/?project=${p._id}`
    return reply({
      content: [
        {
          type: 'text',
          text: `Saved in AgreeFlow. Project ID ${p._id}. Open the owner dashboard at ${url}`,
        },
      ],
    })
  } catch (e) {
    return reply({
      isError: true,
      content: [{type: 'text', text: e.status ? e.message : 'Storage unavailable'}],
    })
  }
}
