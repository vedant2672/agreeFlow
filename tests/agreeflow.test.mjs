import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHmac} from 'node:crypto'
import {draft, act, totals, safeEqual} from '../lib/domain.mjs'
import * as store from '../lib/store.mjs'
import flowHandler from '../pages/api/flow.js'
import mcpOpenHandler from '../pages/api/mcp/index.js'
import mcpTokenHandler from '../pages/api/mcp/[token].js'

function mockRes() {
  const headers = {}
  return {
    statusCode: 200,
    body: undefined,
    ended: false,
    headers,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(data) {
      this.body = data
      this.ended = true
      return this
    },
    end() {
      this.ended = true
      return this
    },
  }
}

function withEnv(vars, fn) {
  const prev = {}
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  const restore = () => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
  return Promise.resolve()
    .then(fn)
    .finally(restore)
}

function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agreeflow-test-'))
  return {
    file: path.join(dir, 'db.json'),
    cleanup() {
      fs.rmSync(dir, {recursive: true, force: true})
    },
  }
}

const baseProposal = {
  client: 'Nova Studio',
  title: 'Online storefront',
  summary: 'Build a responsive online store.',
  deliverables: 'Catalogue\nCart\nPayments',
  exclusions: 'Wishlists',
  terms: '40/30/30',
  price: 50000,
  days: 28,
}

test('domain: draft lifecycle, withdraw, quote attribution, totals, and field-named errors', () => {
  const p = draft(baseProposal, 'Claude MCP')
  assert.equal(p.state, 'Draft')
  assert.equal(p.rev, 0)
  assert.equal(p.history[0].text, 'Proposal created via Claude MCP')

  assert.throws(() => act(p, 'approve', {}, true), /private/)

  act(p, 'share', {...p, price: 55000}, false)
  assert.equal(p.state, 'In review')
  assert.equal(p.price, 55000)

  // Owner cannot edit while In review, but can withdraw back to Draft
  assert.throws(() => act(p, 'save', {...p}, false), /locked/)
  act(p, 'withdraw', {}, false)
  assert.equal(p.state, 'Draft')
  assert.match(p.history[0].text, /Withdrawn/)

  // Re-share and approve
  act(p, 'share', {...p}, false)
  act(p, 'approve', {}, true)
  assert.equal(p.state, 'Approved')

  // Quote via Claude MCP records attribution
  act(p, 'quote', {title: 'Wishlist', price: 15000, days: 7}, false, 'Claude MCP')
  assert.equal(p.history[0].text, 'Change proposed via Claude MCP — Wishlist')
  assert.deepEqual(totals(p), {price: 55000, days: 28})

  act(p, 'acceptExtra', {id: p.changes[0].id}, true)
  assert.deepEqual(totals(p), {price: 70000, days: 35})

  // Field-named validation errors
  assert.throws(() => draft({...baseProposal, price: 0}), /Fee \(₹\) must be a whole number/)
  assert.throws(() => draft({...baseProposal, days: 1.5}), /Duration \(days\) must be a whole number/)
  assert.throws(() => draft({...baseProposal, client: '   '}), /Client must be valid text/)
  assert.throws(() => draft(null), /Invalid proposal data/)

  assert.equal(safeEqual('secret-token', 'secret-token'), true)
  assert.equal(safeEqual('secret-token', 'secret-tokeN'), false)
  assert.equal(safeEqual('short', 'much-longer'), false)
  assert.equal(safeEqual(null, 'abc'), false)
})

test('store: local persistence, optimistic lock, and draft-only delete', async () => {
  const db = tempDb()
  try {
    await withEnv({LOCAL_DEMO: '1', AF_TEST_FILE: db.file, MONGODB_URI: undefined, VERCEL: undefined}, async () => {
      const p = await store.create(baseProposal, 'dashboard')
      const listed = await store.list()
      assert.equal(listed.total, 1)
      assert.equal(listed.items[0]._id, p._id)

      // Draft hidden from client link
      await assert.rejects(() => store.get(p.link, true), /Link unavailable/)

      // Stale rev rejected
      await assert.rejects(() => store.update(p._id, 'share', p, 99), /Updated elsewhere/)

      // Share and confirm delete is blocked for non-Draft
      const shared = await store.update(p._id, 'share', p, 0)
      assert.equal(shared.state, 'In review')
      await assert.rejects(() => store.remove(p._id, shared.rev), /Only draft/)

      // Withdraw and delete draft cleanly
      const withdrawn = await store.update(p._id, 'withdraw', {}, shared.rev)
      assert.equal(withdrawn.state, 'Draft')
      await store.remove(p._id, withdrawn.rev)
      assert.equal((await store.list()).total, 0)
    })
  } finally {
    db.cleanup()
  }
})

test('api/flow: open by default even when OWNER_PASSWORD is set, handles bad bodies and logout cleanly', async () => {
  const db = tempDb()
  try {
    await withEnv(
      {
        LOCAL_DEMO: '1',
        AF_TEST_FILE: db.file,
        MONGODB_URI: undefined,
        VERCEL: undefined,
        OWNER_PASSWORD: 'super-secret-password',
        MCP_TOKEN: 'secret-mcp-token',
        REQUIRE_PASSWORD: undefined,
        REQUIRE_MCP_TOKEN: undefined,
      },
      async () => {
        // GET -> 405
        const rGet = mockRes()
        await flowHandler({method: 'GET', headers: {}, body: {}}, rGet)
        assert.equal(rGet.statusCode, 405)

        // Wrong Content-Type -> 415
        const rCt = mockRes()
        await flowHandler({method: 'POST', headers: {'content-type': 'text/plain'}, body: '{}'}, rCt)
        assert.equal(rCt.statusCode, 415)

        // Null JSON body -> 400 (not 500)
        const rNull = mockRes()
        await flowHandler({method: 'POST', headers: {'content-type': 'application/json'}, body: null}, rNull)
        assert.equal(rNull.statusCode, 400)

        // Open access list works with no cookie even though OWNER_PASSWORD is set, and does NOT leak MCP_TOKEN
        const rList = mockRes()
        await flowHandler(
          {method: 'POST', headers: {'content-type': 'application/json'}, cookies: {}, body: {action: 'list'}},
          rList
        )
        assert.equal(rList.statusCode, 200)
        assert.equal(rList.body.open, true)
        assert.equal(rList.body.mcpOpen, true)
        assert.equal(rList.body.mcp, '')

        // Logout works even when signed out
        const rLogout = mockRes()
        await flowHandler(
          {method: 'POST', headers: {'content-type': 'application/json'}, cookies: {}, body: {action: 'logout'}},
          rLogout
        )
        assert.equal(rLogout.statusCode, 200)

        // Create and delete draft
        const rCreate = mockRes()
        await flowHandler(
          {method: 'POST', headers: {'content-type': 'application/json'}, cookies: {}, body: {action: 'create', data: baseProposal}},
          rCreate
        )
        assert.equal(rCreate.statusCode, 200)
        const created = rCreate.body

        const rDel = mockRes()
        await flowHandler(
          {method: 'POST', headers: {'content-type': 'application/json'}, cookies: {}, body: {action: 'delete', key: created._id, rev: created.rev}},
          rDel
        )
        assert.equal(rDel.statusCode, 200)
        assert.equal(rDel.body.deleted, created._id)
      }
    )

    // Locked mode when REQUIRE_PASSWORD=1
    const secret = 'super-secret-password'
    await withEnv(
      {
        LOCAL_DEMO: '1',
        AF_TEST_FILE: db.file,
        MONGODB_URI: undefined,
        VERCEL: undefined,
        OWNER_PASSWORD: secret,
        REQUIRE_PASSWORD: '1',
        REQUIRE_MCP_TOKEN: '1',
        MCP_TOKEN: 'secret-mcp-token',
      },
      async () => {
        const rUnauth = mockRes()
        await flowHandler(
          {method: 'POST', headers: {'content-type': 'application/json'}, cookies: {}, body: {action: 'list'}},
          rUnauth
        )
        assert.equal(rUnauth.statusCode, 401)

        const rBad = mockRes()
        await flowHandler(
          {method: 'POST', headers: {'content-type': 'application/json'}, cookies: {}, body: {action: 'login', password: 'wrong'}},
          rBad
        )
        assert.equal(rBad.statusCode, 401)

        const rLogin = mockRes()
        await flowHandler(
          {method: 'POST', headers: {'content-type': 'application/json'}, cookies: {}, body: {action: 'login', password: secret}},
          rLogin
        )
        assert.equal(rLogin.statusCode, 200)
        assert.equal(rLogin.body.open, false)
        assert.equal(rLogin.body.mcpOpen, false)
        assert.equal(rLogin.body.mcp, 'secret-mcp-token')
        const expectedSession = createHmac('sha256', secret).update('agreeflow-owner').digest('hex')
        assert.match(rLogin.headers['set-cookie'], new RegExp(`af=${expectedSession}`))
      }
    )
  } finally {
    db.cleanup()
  }
})

test('api/mcp: open endpoint, token endpoint, origins, malformed requests, and strict schema validation', async () => {
  const db = tempDb()
  try {
    await withEnv(
      {
        LOCAL_DEMO: '1',
        AF_TEST_FILE: db.file,
        MONGODB_URI: undefined,
        VERCEL: undefined,
        MCP_TOKEN: 'secret-mcp-token',
        REQUIRE_MCP_TOKEN: undefined,
      },
      async () => {
        // claude.com origin is now allowed
        const rCom = mockRes()
        await mcpOpenHandler(
          {
            method: 'POST',
            headers: {origin: 'https://claude.com', host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {jsonrpc: '2.0', id: 1, method: 'ping'},
          },
          rCom
        )
        assert.equal(rCom.statusCode, 200)
        assert.deepEqual(rCom.body.result, {})

        // evil origin rejected
        const rEvil = mockRes()
        await mcpOpenHandler(
          {
            method: 'POST',
            headers: {origin: 'https://evil.example', host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {jsonrpc: '2.0', id: 1, method: 'ping'},
          },
          rEvil
        )
        assert.equal(rEvil.statusCode, 403)

        // text/plain -> 415, batch array -> 400
        const rPlain = mockRes()
        await mcpOpenHandler(
          {method: 'POST', headers: {host: 'agreeflow.example', 'content-type': 'text/plain'}, body: '{}'},
          rPlain
        )
        assert.equal(rPlain.statusCode, 415)

        const rBatch = mockRes()
        await mcpOpenHandler(
          {method: 'POST', headers: {host: 'agreeflow.example', 'content-type': 'application/json'}, body: [{jsonrpc: '2.0', id: 1, method: 'ping'}]},
          rBatch
        )
        assert.equal(rBatch.statusCode, 400)

        // tools/list marks exclusions & terms optional
        const rTools = mockRes()
        await mcpOpenHandler(
          {method: 'POST', headers: {host: 'agreeflow.example', 'content-type': 'application/json'}, body: {jsonrpc: '2.0', id: 2, method: 'tools/list'}},
          rTools
        )
        const cp = rTools.body.result.tools.find(t => t.name === 'create_proposal')
        assert.equal(cp.inputSchema.required.includes('exclusions'), false)
        assert.equal(cp.inputSchema.required.includes('terms'), false)

        // Unknown extra field rejected with ZERO DB write
        const rExtra = mockRes()
        await mcpOpenHandler(
          {
            method: 'POST',
            headers: {host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {
              jsonrpc: '2.0',
              id: 3,
              method: 'tools/call',
              params: {name: 'create_proposal', arguments: {...baseProposal, bogus: 'nope'}},
            },
          },
          rExtra
        )
        assert.equal(rExtra.body.result.isError, true)
        assert.match(rExtra.body.result.content[0].text, /Unknown field: bogus/)
        assert.equal((await store.list()).total, 0)

        // Missing required field rejected with ZERO DB write
        const rMiss = mockRes()
        await mcpOpenHandler(
          {
            method: 'POST',
            headers: {host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {
              jsonrpc: '2.0',
              id: 4,
              method: 'tools/call',
              params: {name: 'create_proposal', arguments: {client: 'X', title: 'Y'}},
            },
          },
          rMiss
        )
        assert.equal(rMiss.body.result.isError, true)
        assert.match(rMiss.body.result.content[0].text, /Missing required field/)
        assert.equal((await store.list()).total, 0)

        // Valid proposal omitting optional exclusions & terms succeeds
        const rOk = mockRes()
        await mcpOpenHandler(
          {
            method: 'POST',
            headers: {host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {
              jsonrpc: '2.0',
              id: 5,
              method: 'tools/call',
              params: {
                name: 'create_proposal',
                arguments: {
                  client: 'Nova Studio',
                  title: 'Online storefront',
                  summary: 'Responsive store',
                  deliverables: 'Catalogue\nCart',
                  price: 50000,
                  days: 28,
                },
              },
            },
          },
          rOk
        )
        assert.equal(rOk.body.result.isError, undefined)
        const [{_id}] = (await store.list()).items
        const created = await store.get(_id)
        const shared = await store.update(_id, 'share', created, created.rev)
        await store.update(shared.link, 'approve', {}, shared.rev, true)

        // create_change_request records "via Claude MCP"
        const rChange = mockRes()
        await mcpOpenHandler(
          {
            method: 'POST',
            headers: {host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {
              jsonrpc: '2.0',
              id: 6,
              method: 'tools/call',
              params: {
                name: 'create_change_request',
                arguments: {projectId: _id, title: 'Wishlist feature', price: 15000, days: 7},
              },
            },
          },
          rChange
        )
        assert.equal(rChange.body.result.isError, undefined)
        assert.equal((await store.get(_id)).history[0].text, 'Change proposed via Claude MCP — Wishlist feature')

        // Legacy token endpoint still works for matching token and rejects wrong token
        const rTokGood = mockRes()
        await mcpTokenHandler(
          {
            method: 'POST',
            query: {token: 'secret-mcp-token'},
            headers: {host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {jsonrpc: '2.0', id: 7, method: 'ping'},
          },
          rTokGood
        )
        assert.equal(rTokGood.statusCode, 200)

        const rTokBad = mockRes()
        await mcpTokenHandler(
          {
            method: 'POST',
            query: {token: 'wrong-token'},
            headers: {host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {jsonrpc: '2.0', id: 8, method: 'ping'},
          },
          rTokBad
        )
        assert.equal(rTokBad.statusCode, 404)
      }
    )

    // When REQUIRE_MCP_TOKEN=1, open /api/mcp returns 404
    await withEnv(
      {LOCAL_DEMO: '1', AF_TEST_FILE: db.file, REQUIRE_MCP_TOKEN: '1', MCP_TOKEN: 'secret-mcp-token'},
      async () => {
        const rLocked = mockRes()
        await mcpOpenHandler(
          {
            method: 'POST',
            headers: {host: 'agreeflow.example', 'content-type': 'application/json'},
            body: {jsonrpc: '2.0', id: 9, method: 'ping'},
          },
          rLocked
        )
        assert.equal(rLocked.statusCode, 404)
      }
    )
  } finally {
    db.cleanup()
  }
})
