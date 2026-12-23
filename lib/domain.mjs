import {randomBytes, timingSafeEqual} from 'node:crypto'

export const token = () => randomBytes(24).toString('hex')

export function check(ok, message = 'Invalid request', status = 400) {
  if (!ok) throw Object.assign(new Error(message), {status})
}

export function isPlainObject(x) {
  return Boolean(x) && typeof x === 'object' && !Array.isArray(x)
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function str(x, label, max = 2500, required = true) {
  check(
    typeof x === 'string' && x.length <= max && (!required || x.trim()),
    `${label} must be valid text (max ${max} characters).`
  )
  return x.trim()
}

function wholeNumber(x, label, min, max) {
  check(
    Number.isInteger(x) && x >= min && x <= max,
    `${label} must be a whole number between ${min} and ${max}.`
  )
  return x
}

function scope(x) {
  check(isPlainObject(x), 'Invalid proposal data.')
  return {
    client: str(x.client, 'Client', 100),
    title: str(x.title, 'Project title', 160),
    summary: str(x.summary, 'Overview'),
    deliverables: str(x.deliverables, 'Deliverables'),
    exclusions: str(x.exclusions ?? '', 'Out of scope', 2500, false),
    terms: str(x.terms ?? '', 'Payment milestones', 2500, false),
    price: wholeNumber(x.price, 'Fee (₹)', 1, 1e9),
    days: wholeNumber(x.days, 'Duration (days)', 1, 3650),
  }
}

function log(p, text) {
  p.updated = new Date().toISOString()
  p.history.unshift({text, at: p.updated})
}

export function draft(input, source = 'dashboard') {
  const p = {
    _id: token().slice(0, 16),
    rev: 0,
    link: token(),
    state: 'Draft',
    changes: [],
    history: [],
    ...scope(input),
  }
  log(p, 'Proposal created via ' + source)
  return p
}

export function act(p, a, x, client = false, source = 'dashboard') {
  check(isPlainObject(x ?? {}), 'Invalid request payload.')
  const data = x ?? {}
  const approved = p.state === 'Approved'
  const pending = p.state === 'In review'

  if (client) {
    check(p.state !== 'Draft', 'This draft is private.', 403)
    if (a === 'request' && (approved || pending)) {
      const note = str(data.note, 'Change request note', 500)
      if (!approved) p.state = 'Revision requested'
      log(p, 'Client requested changes — ' + note)
    } else if (pending && ['approve', 'reject'].includes(a)) {
      p.state = a === 'approve' ? 'Approved' : 'Declined'
      log(p, 'Client ' + p.state.toLowerCase() + ' the proposal')
    } else if (approved && ['acceptExtra', 'denyExtra'].includes(a)) {
      const item = p.changes.find(c => c.id === data.id && c.state === 'Pending')
      check(item, 'This change is already closed.', 409)
      item.state = a === 'acceptExtra' ? 'Approved' : 'Declined'
      log(p, 'Client ' + item.state.toLowerCase() + ' — ' + item.title)
    } else {
      check(false, 'Action unavailable.', 409)
    }
  } else if (a === 'quote' && approved) {
    check(p.changes.length < 100, 'Change limit reached.')
    const item = {
      id: token().slice(0, 12),
      state: 'Pending',
      title: str(data.title, 'Additional work', 250),
      price: wholeNumber(data.price, 'Extra fee (₹)', 0, 1e9),
      days: wholeNumber(data.days, 'Extra days', 0, 3650),
    }
    p.changes.unshift(item)
    const via = source === 'dashboard' ? '' : ' via ' + source
    log(p, 'Change proposed' + via + ' — ' + item.title)
  } else if (a === 'withdraw' && pending) {
    p.state = 'Draft'
    log(p, 'Withdrawn back to draft for edits')
  } else if (['save', 'share'].includes(a) && !approved && !pending) {
    Object.assign(p, scope(data))
    p.state = a === 'share' ? 'In review' : 'Draft'
    log(p, a === 'share' ? 'Submitted for client review' : 'Saved edits')
  } else {
    check(false, 'This proposal is locked.', 409)
  }

  p.rev++
  return p
}

export function totals(p) {
  return p.changes.reduce(
    (t, c) => (c.state === 'Approved' ? {price: t.price + c.price, days: t.days + c.days} : t),
    {price: p.price, days: p.days}
  )
}
