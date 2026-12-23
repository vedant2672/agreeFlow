import fs from 'node:fs'
import {check, act, draft} from './domain.mjs'

const LIST_LIMIT = 100
const getFile = () => process.env.AF_TEST_FILE || '.agreeflow-local.json'
const isLocal = () => !process.env.MONGODB_URI && !process.env.VERCEL && process.env.LOCAL_DEMO === '1'

async function collection() {
  check(process.env.MONGODB_URI, 'Set MONGODB_URI before deploying.', 503)
  if (!global.afDb) {
    const {default: mongoose} = await import('mongoose')
    global.afDb = mongoose
      .createConnection(process.env.MONGODB_URI, {
        dbName: 'agreeflow',
        maxPoolSize: 4,
        serverSelectionTimeoutMS: 6000,
      })
      .asPromise()
      .catch(e => {
        global.afDb = null
        throw e
      })
  }
  return (await global.afDb).db.collection('proposals')
}

const read = () => {
  const file = getFile()
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []
}

function write(list) {
  const file = getFile()
  fs.writeFileSync(file + '.tmp', JSON.stringify(list))
  fs.renameSync(file + '.tmp', file)
}

export async function list() {
  if (isLocal()) {
    const all = read().sort((a, b) => b.updated.localeCompare(a.updated))
    return {items: all.slice(0, LIST_LIMIT), total: all.length}
  }
  const col = await collection()
  const [items, total] = await Promise.all([
    col.find({}).sort({updated: -1}).limit(LIST_LIMIT).toArray(),
    col.countDocuments({}),
  ])
  return {items, total}
}

export async function create(x, source = 'dashboard') {
  const p = draft(x, source)
  if (isLocal()) {
    write([p, ...read()])
  } else {
    await (await collection()).insertOne({...p})
  }
  return p
}

export async function get(key, client = false) {
  const field = client ? 'link' : '_id'
  check(typeof key === 'string' && /^[a-f0-9]{16,48}$/.test(key), 'Link unavailable', 404)
  const p = isLocal()
    ? read().find(v => v[field] === key)
    : await (await collection()).findOne({[field]: key})
  check(p && (!client || p.state !== 'Draft'), 'Link unavailable', 404)
  return p
}

export async function update(key, a, x, rev, client = false, source = 'dashboard') {
  const p = await get(key, client)
  check(Number.isInteger(rev) && rev === p.rev, 'Updated elsewhere. Refresh before trying again.', 409)
  act(p, a, x, client, source)
  if (isLocal()) {
    const rows = read()
    const i = rows.findIndex(t => t._id === p._id && t.rev === rev)
    check(i >= 0, 'Refresh to see the latest changes.', 409)
    rows[i] = p
    write(rows)
  } else {
    const res = await (await collection()).replaceOne({_id: p._id, rev}, p)
    check(res.matchedCount, 'Refresh to see the latest changes.', 409)
  }
  return p
}

export async function remove(key, rev) {
  const p = await get(key, false)
  check(Number.isInteger(rev) && rev === p.rev, 'Updated elsewhere. Refresh before trying again.', 409)
  check(p.state === 'Draft', 'Only draft proposals can be deleted.', 409)
  if (isLocal()) {
    const rows = read()
    const i = rows.findIndex(t => t._id === p._id && t.rev === rev && t.state === 'Draft')
    check(i >= 0, 'Refresh to see the latest changes.', 409)
    rows.splice(i, 1)
    write(rows)
  } else {
    const res = await (await collection()).deleteOne({_id: p._id, rev, state: 'Draft'})
    check(res.deletedCount, 'Refresh to see the latest changes.', 409)
  }
  return {deleted: p._id}
}
