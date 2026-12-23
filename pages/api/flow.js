import {create, list, get, update, remove} from '../../lib/store.mjs'
import {check, isPlainObject, safeEqual} from '../../lib/domain.mjs'
import {createHmac} from 'node:crypto'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      check(false, 'POST required', 405)
    }
    const contentType = req.headers['content-type'] || ''
    check(contentType.toLowerCase().startsWith('application/json'), 'Content-Type must be application/json', 415)
    check(isPlainObject(req.body), 'Invalid JSON request body.', 400)

    const {action, key, data = {}, rev, link, password} = req.body
    check(typeof action === 'string' && action.length > 0, 'Missing action.', 400)
    check(isPlainObject(data), 'Invalid payload data.', 400)

    if (link) {
      check(typeof link === 'string', 'Link unavailable', 404)
      const p =
        action === 'view'
          ? await get(link, true)
          : await update(link, action, data, rev, true)
      return res.json(p)
    }

    const demo = process.env.LOCAL_DEMO === '1' && !process.env.VERCEL
    const locked = process.env.REQUIRE_PASSWORD === '1'
    const secret = process.env.OWNER_PASSWORD

    if (action === 'logout') {
      res.setHeader(
        'Set-Cookie',
        'af=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + (demo ? '' : '; Secure')
      )
      return res.json({})
    }

    if (locked) {
      check(secret?.length >= 12, 'Configure OWNER_PASSWORD (12+ characters).', 503)
      const session = createHmac('sha256', secret).update('agreeflow-owner').digest('hex')
      if (action === 'login' && safeEqual(password, secret)) {
        res.setHeader(
          'Set-Cookie',
          'af=' + session + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800' + (demo ? '' : '; Secure')
        )
      } else {
        check(safeEqual(req.cookies?.af, session), 'Sign in', 401)
      }
    }

    const mcpOpen = process.env.REQUIRE_MCP_TOKEN !== '1'
    if (action === 'list' || action === 'login') {
      const {items, total} = await list()
      return res.json({
        items,
        total,
        local: demo && !process.env.MONGODB_URI,
        open: !locked,
        mcpOpen,
        mcp: mcpOpen ? '' : process.env.MCP_TOKEN || (demo ? 'local-demo' : ''),
      })
    }
    if (action === 'create') return res.json(await create(data))
    if (action === 'delete') return res.json(await remove(key, rev))
    return res.json(await update(key, action, data, rev))
  } catch (e) {
    res
      .status(e.status || 500)
      .json({error: e.status ? e.message : 'Database unavailable. Check Atlas connectivity.'})
  }
}

export const config = {api: {bodyParser: {sizeLimit: '64kb'}}}
