import {useState, useEffect, useCallback} from 'react'
import Head from 'next/head'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Plus,
  Copy,
  Check,
  Clock3,
  FileText,
  Search,
  Plug,
  Layers,
  LogOut,
  History,
  IndianRupee,
  LockKeyhole,
  X,
  RefreshCw,
  Trash2,
  RotateCcw,
  Briefcase,
  UserCheck,
} from 'lucide-react'

const money = n => '₹' + n.toLocaleString('en-IN')
const date = s =>
  new Date(s).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

const sample = {
  client: 'Nova Studio',
  title: 'Online storefront',
  price: 50000,
  days: 28,
  summary: 'Design and launch a responsive storefront for the new collection.',
  deliverables: 'Product catalogue and search\nShopping cart\nPayment gateway integration',
  exclusions: 'Wishlist and loyalty programme\nNative mobile apps',
  terms: '40% on approval\n30% at design sign-off\n30% on launch',
}

const DEMO_PROMPT =
  'Create an AgreeFlow proposal for Nova Studio for a ₹50,000 online store over 28 days. Include a catalogue, cart and payments, exclude wishlists, split payments 40/30/30. Save it and return the project link.'

const total = (p, k) =>
  p.changes.reduce((n, c) => n + (c.state === 'Approved' ? c[k] : 0), p[k])

const hasPendingChange = p => p.changes.some(c => c.state === 'Pending')

const badge = s => <span className={'pill ' + s.split(' ')[0]}>{s}</span>

function Logo() {
  return (
    <strong className="logo">
      <span>
        <Layers size={19} />
      </span>
      AgreeFlow
    </strong>
  )
}

function Field({label, name, value, rows, type = 'text', optional = false, max, min}) {
  const props = {
    name,
    defaultValue: value,
    required: !optional,
    maxLength: max || 2500,
    placeholder: optional ? 'Optional' : undefined,
    ...(type === 'number' ? {min: min ?? 0, step: 1} : {}),
  }
  return (
    <label>
      {label}
      {rows ? <textarea {...props} rows={rows} /> : <input {...props} type={type} />}
    </label>
  )
}

function values(e) {
  e.preventDefault()
  const x = Object.fromEntries(new FormData(e.currentTarget))
  for (const k of ['price', 'days']) {
    if (k in x) x[k] = x[k] === '' ? NaN : Number(x[k])
  }
  return x
}

function Editor({p, send, onDelete}) {
  return (
    <form
      className="card paper"
      onSubmit={e => send(e.nativeEvent.submitter?.value || 'save', values(e))}
    >
      <h2>Proposal details</h2>
      <div className="pair">
        <Field label="Client" name="client" value={p.client} max={100} />
        <Field label="Project title" name="title" value={p.title} max={160} />
      </div>
      <div className="pair">
        <Field label="Fee (₹)" name="price" type="number" min={1} value={p.price} />
        <Field label="Duration (days)" name="days" type="number" min={1} value={p.days} />
      </div>
      <Field label="Overview" name="summary" rows={3} value={p.summary} />
      <Field label="Deliverables (one per line)" name="deliverables" rows={4} value={p.deliverables} />
      <Field label="Out of scope" name="exclusions" rows={3} optional value={p.exclusions} />
      <Field label="Payment milestones" name="terms" rows={3} optional value={p.terms} />
      <div className="actions-row">
        <div className="row">
          <button type="submit" value="save">
            Save draft
          </button>
          {p._id && (
            <button type="submit" value="share" className="primary">
              Ready for review <ArrowUpRight />
            </button>
          )}
        </div>
        {p._id && p.state === 'Draft' && (
          <button type="button" className="danger" onClick={onDelete}>
            <Trash2 />
            Delete draft
          </button>
        )}
      </div>
    </form>
  )
}

function Overview({items, totalCount, go}) {
  const [q, setQuery] = useState('')
  const [filter, setFilter] = useState('All')

  const approved = items.filter(p => p.state === 'Approved')
  const sum = approved.reduce((s, p) => s + total(p, 'price'), 0)
  const extras = approved.reduce((s, p) => s + total(p, 'price') - p.price, 0)
  const pending = items.filter(p => p.state === 'In review' || hasPendingChange(p)).length
  const needle = q.trim().toLowerCase()
  const visible = items.filter(
    p =>
      (filter === 'All' || p.state === filter) &&
      (!needle || (p.title + ' ' + p.client).toLowerCase().includes(needle))
  )

  return (
    <>
      <div className="between title">
        <h1>Proposals</h1>
        <button type="button" className="primary" onClick={() => go('new')}>
          <Plus />
          New proposal
        </button>
      </div>

      <div className="stats">
        {[
          [
            IndianRupee,
            'Approved value',
            money(sum),
            approved.length + ' approved project' + (approved.length === 1 ? '' : 's'),
          ],
          [ArrowUpRight, 'Approved extras', money(extras), 'Added through signed change requests'],
          [Clock3, 'Awaiting review', String(pending), 'Proposals or changes needing a decision'],
        ].map(([Icon, label, value, desc], i) => (
          <div key={label} className={i === 0 ? 'card metric metric-lead' : 'card metric'}>
            <div className="metric-head">
              <Icon />
              <span>{label}</span>
            </div>
            <b>{value}</b>
            <span className="metric-desc">{desc}</span>
          </div>
        ))}
      </div>

      <div className="card table">
        <div className="between bar">
          <div className="row">
            <h2>All proposals</h2>
            <span className="count-text">{visible.length}</span>
          </div>
          <div className="row">
            <div className="search">
              <Search />
              <input
                aria-label="Search proposals"
                placeholder="Search proposals"
                value={q}
                onChange={e => setQuery(e.target.value)}
              />
            </div>
            <select
              aria-label="Filter status"
              value={filter}
              onChange={e => setFilter(e.target.value)}
            >
              {['All', 'Draft', 'In review', 'Approved', 'Revision requested', 'Declined'].map(s => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All statuses' : s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="scroll">
          <div className="tr head">
            <span>Project and client</span>
            <span>Status</span>
            <span>Value</span>
            <span>Updated</span>
            <span aria-hidden="true" />
          </div>
          {visible.map(p => (
            <button type="button" className="tr" key={p._id} onClick={() => go(p._id)}>
              <span className="row">
                <i className={'avatar a' + (p.client.charCodeAt(0) % 5)}>
                  {p.client.slice(0, 2).toUpperCase()}
                </i>
                <span>
                  <strong>{p.title}</strong>
                  <em className="subline">{p.client}</em>
                  {p.history[0] && (
                    <span className="table-latest" title={p.history[0].text}>
                      {p.history[0].text}
                    </span>
                  )}
                </span>
              </span>
              <span className="status-stack">
                {badge(p.state)}
                {p.state === 'Approved' && hasPendingChange(p) && (
                  <span className="pending-note">Change pending</span>
                )}
              </span>
              <strong className="num">{money(total(p, 'price'))}</strong>
              <span className="muted num">{date(p.updated)}</span>
              <ChevronRight />
            </button>
          ))}
        </div>

        {!visible.length && (
          <div className="empty">
            <FileText />
            <h2>{items.length ? 'No matching proposals' : 'Start with a proposal'}</h2>
            <p>
              {items.length
                ? 'Try a different client name or status filter.'
                : 'Draft a proposal here or send one directly from Claude.'}
            </p>
            {!items.length && (
              <button type="button" onClick={() => go('sample')}>
                Try an example
              </button>
            )}
          </div>
        )}

        {totalCount > items.length && (
          <div className="table-foot">
            Showing the latest {items.length} of {totalCount} proposals. Totals reflect these {items.length} records.
          </div>
        )}
      </div>
    </>
  )
}

function ProgressStrip({p}) {
  const pendingChanges = p.changes.filter(c => c.state === 'Pending').length
  const approvedChanges = p.changes.filter(c => c.state === 'Approved').length
  const latest = p.history[0]

  const steps = [
    {
      label: 'Draft',
      cls: p.state === 'Draft' ? 'current' : 'done',
    },
    {
      label:
        p.state === 'Revision requested'
          ? 'Changes requested'
          : p.state === 'Declined'
          ? 'Declined'
          : 'Client review',
      cls:
        p.state === 'Approved'
          ? 'done'
          : p.state === 'In review'
          ? 'current'
          : p.state === 'Revision requested'
          ? 'warn'
          : p.state === 'Declined'
          ? 'danger-step'
          : '',
    },
    {
      label: 'Approved',
      cls: p.state === 'Approved' ? (p.changes.length ? 'done' : 'current') : '',
    },
    {
      label: pendingChanges
        ? `Changes (${pendingChanges} pending)`
        : approvedChanges
        ? `Changes (${approvedChanges} approved)`
        : 'Scope changes',
      cls: p.state === 'Approved' && p.changes.length ? (pendingChanges ? 'warn' : 'current') : '',
    },
  ]

  return (
    <div className="card progress-card">
      <div className="steps-row" aria-label="Project progress">
        {steps.map(s => (
          <div key={s.label} className={'step-item ' + s.cls}>
            <div className="step-bar" />
            <span className="step-name">{s.label}</span>
          </div>
        ))}
      </div>
      {latest && (
        <div className="latest-strip">
          <div>
            <span className="latest-label">Latest activity</span>
            <strong>{latest.text}</strong>
          </div>
          <em>{date(latest.at)}</em>
        </div>
      )}
    </div>
  )
}

function SettingsCard({p}) {
  const extraPrice = total(p, 'price') - p.price
  const extraDays = total(p, 'days') - p.days
  const pendingChanges = p.changes.filter(c => c.state === 'Pending').length
  const createdLine = p.history[p.history.length - 1]?.text || ''
  const source = createdLine.replace(/^Proposal created via\s+/i, '') || 'Dashboard'
  const scopeStatus =
    p.state === 'Approved'
      ? 'Locked'
      : p.state === 'In review'
      ? 'Read-only in review'
      : 'Editable'

  const rows = [
    ['Project ID', p._id],
    ['Revision', `v${p.rev + 1}`],
    ['Created via', source],
    ['Original scope', `${money(p.price)} · ${p.days} days`],
    [
      'Approved extras',
      extraPrice || extraDays ? `+${money(extraPrice)} · +${extraDays} days` : 'None yet',
    ],
    ['Scope editing', scopeStatus],
    ...(pendingChanges ? [['Pending changes', String(pendingChanges)]] : []),
    ['Last updated', date(p.updated)],
  ]

  return (
    <div className="card">
      <h2>Project settings</h2>
      <dl className="settings-list">
        {rows.map(([k, v]) => (
          <div className="settings-row" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function RoleBanner({p, client}) {
  if (client) {
    let hint = 'Review the proposal details below.'
    if (p?.state === 'In review') {
      hint = 'No login needed. Review the scope below, then approve, decline, or request changes.'
    } else if (p?.state === 'Approved' && hasPendingChange(p)) {
      hint = 'Original scope is locked. Review the pending scope change below.'
    } else if (p?.state === 'Approved') {
      hint = 'Proposal approved and locked. Request extra work below if your needs change.'
    } else if (p?.state === 'Revision requested') {
      hint = 'Your change note was sent. Waiting for an updated proposal.'
    } else if (p?.state === 'Declined') {
      hint = 'You declined this proposal. Waiting for any revised version.'
    }
    return (
      <div className="role-banner role-banner-client">
        <UserCheck />
        <div>
          <strong>Viewing as Client{p ? ` (${p.client})` : ''}</strong>
          <span>{hint}</span>
        </div>
      </div>
    )
  }

  let hint = 'Create a draft below, then mark it ready when it is time to share with the client.'
  if (p?.state === 'Draft') {
    hint = 'Private draft. Edit details below or click Ready for review to generate the client link.'
  } else if (p?.state === 'In review') {
    hint = `Waiting on ${p.client} to approve, decline, or request changes.`
  } else if (p?.state === 'Approved') {
    hint = 'Scope locked. Quote additional paid work below whenever the client asks for extras.'
  } else if (p?.state === 'Revision requested') {
    hint = 'Update the proposal using the client note in Activity, then submit for review again.'
  } else if (p?.state === 'Declined') {
    hint = 'Revise the scope or pricing and submit for review again when ready.'
  }

  return (
    <div className="role-banner">
      <Briefcase />
      <div>
        <strong>Viewing as Owner (service provider)</strong>
        <span>{hint}</span>
      </div>
    </div>
  )
}

function Details({p, client, send}) {
  const approved = p.state === 'Approved'
  const pending = p.state === 'In review'

  return (
    <>
      <article className="card paper">
        <div className="doc-meta">
          <span className="doc-client">Prepared for {p.client}</span>
          {badge(p.state)}
        </div>
        <h1>{p.title}</h1>
        <p className="lead-copy">{p.summary}</p>

        <div className="pair strip">
          <div>
            <div className="strip-label">Original scope</div>
            <h2>
              {money(p.price)} · {p.days} days
            </h2>
          </div>
          <div>
            <div className="strip-label">{approved ? 'Approved total' : 'Proposed total'}</div>
            <h2>
              {money(total(p, 'price'))} · {total(p, 'days')} days
            </h2>
          </div>
        </div>

        {['Deliverables', 'Exclusions', 'Terms'].map(
          (s, i) =>
            p[s.toLowerCase()] && (
              <section key={s}>
                <h3>{['Deliverables', 'Out of scope', 'Payment milestones'][i]}</h3>
                {p[s.toLowerCase()]
                  .split('\n')
                  .filter(Boolean)
                  .map((t, j) => (
                    <div key={j} className={i === 1 ? 'line line-excl' : 'line'}>
                      {i === 1 ? <X /> : <Check />}
                      <span>{t}</span>
                    </div>
                  ))}
              </section>
            )
        )}

        {approved && (
          <div className="lock-note">
            <LockKeyhole />
            <span>Original scope locked</span>
          </div>
        )}

        {!client && pending && (
          <div className="actions-row">
            <span className="muted">Waiting on the client to review this version.</span>
            <button type="button" onClick={() => send('withdraw')}>
              <RotateCcw />
              Withdraw to draft
            </button>
          </div>
        )}

        {client && pending && (
          <div className="actions-row">
            <div className="row">
              <button type="button" className="primary" onClick={() => send('approve')}>
                Approve proposal
              </button>
              <button type="button" onClick={() => send('reject')}>
                Decline
              </button>
            </div>
          </div>
        )}
      </article>

      {approved && (
        <article className="card paper">
          <h2>Scope changes</h2>
          <p className="section-hint">
            {client
              ? 'Additional work proposed by the service provider for your approval.'
              : `Quote additional work for ${p.client} to approve before starting.`}
          </p>
          {p.changes.map(c => (
            <section key={c.id}>
              <div className="between">
                <strong>{c.title}</strong>
                {badge(c.state)}
              </div>
              <p className="num">
                +{money(c.price)} · +{c.days} days
              </p>
              {client && c.state === 'Pending' && (
                <div className="row">
                  <button
                    type="button"
                    className="primary"
                    onClick={() => send('acceptExtra', {id: c.id})}
                  >
                    Approve change
                  </button>
                  <button type="button" onClick={() => send('denyExtra', {id: c.id})}>
                    Decline
                  </button>
                </div>
              )}
            </section>
          ))}

          {!client ? (
            <form className="change-form" onSubmit={e => send('quote', values(e))}>
              <Field name="title" max={250} label="Additional work" />
              <div className="pair">
                <Field name="price" type="number" min={0} label="Extra fee (₹)" />
                <Field name="days" type="number" min={0} label="Extra days" />
              </div>
              <button type="submit" className="primary">
                Submit for approval
              </button>
            </form>
          ) : (
            !p.changes.length && <p>No additional work quoted yet.</p>
          )}
        </article>
      )}

      {client && (pending || approved) && (
        <form className="card paper client-note" onSubmit={e => send('request', values(e))}>
          <h2>Request a change</h2>
          <Field name="note" max={500} rows={3} label="What would you like to change?" />
          <button type="submit">Request changes</button>
        </form>
      )}
    </>
  )
}

export default function Home() {
  const [db, setDb] = useState(null)
  const [id, setId] = useState('')
  const [client, setClient] = useState('')
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState(false)
  const [err, setErr] = useState('')

  const p = db?.items?.find(t => t._id === id)

  const call = useCallback(async body => {
    const r = await fetch('/api/flow', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body),
    })
    const data = await r.json()
    if (r.status === 401) {
      setDb({login: true})
      if (body.action !== 'login') return null
      throw Error('Check your workspace password.')
    }
    if (!r.ok) throw Error(data.error || 'Request failed.')
    return data
  }, [])

  function go(key) {
    setId(key)
    window.history.pushState(null, '', key ? '/?project=' + key : '/')
    window.scrollTo(0, 0)
  }

  const refresh = useCallback(
    async (link = client) => {
      try {
        const data = await call(link ? {action: 'view', link} : {action: 'list'})
        if (data) {
          if (link) {
            setId(data._id)
            setDb({items: [data], total: 1})
          } else {
            setDb(data)
          }
          setErr('')
        }
      } catch (e) {
        setErr(e.message)
      }
    },
    [call, client]
  )

  useEffect(() => {
    const init = () => {
      const u = new URLSearchParams(location.search)
      const l = u.get('review') || ''
      setClient(l)
      setId(u.get('project') || '')
      refresh(l)
    }
    init()
    window.addEventListener('popstate', init)
    return () => window.removeEventListener('popstate', init)
  }, [])

  useEffect(() => {
    if (
      !db?.items ||
      busy ||
      (!client && id && (!p || !['Approved', 'In review'].includes(p.state)))
    ) {
      return
    }
    const t = setInterval(() => {
      if (!document.hidden) refresh()
    }, 5000)
    return () => clearInterval(t)
  }, [db, busy, id, client, p, refresh])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    document.body.classList.toggle('client-mode', Boolean(client))
    return () => document.body.classList.remove('client-mode')
  }, [client])

  useEffect(() => {
    if (!panel) return
    const onKey = e => {
      if (e.key === 'Escape') setPanel(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel])

  async function send(action, data = {}) {
    if (busy) return
    setBusy(true)
    try {
      const out = await call({
        action,
        key: id,
        rev: p?.rev,
        link: client,
        data,
        password: data.password,
      })
      if (!out) return
      if (action === 'login') {
        setDb(out)
        return
      }
      if (action === 'logout') {
        location.assign('/')
        return
      }
      if (action === 'delete') {
        go('')
        await refresh('')
        setToast('Draft deleted')
        return
      }
      if (!client) go(out._id)
      await refresh()
      const msg =
        action === 'share'
          ? 'Ready. Copy the client link to share it.'
          : action === 'withdraw'
          ? 'Returned to draft for edits.'
          : 'Saved successfully'
      setToast(msg)
    } catch (e) {
      setToast(e.message)
    } finally {
      setBusy(false)
    }
  }

  function handleDelete() {
    if (!p) return
    if (!window.confirm('Delete this draft proposal? This cannot be undone.')) return
    send('delete')
  }

  async function copy(s) {
    try {
      await navigator.clipboard.writeText(s)
      setToast('Copied to clipboard')
    } catch {
      window.prompt('Copy this value', s)
    }
  }

  const origin = typeof window !== 'undefined' ? location.origin : ''
  const clientUrl = p && origin ? origin + '/?review=' + p.link : ''
  const mcpUrl = db?.mcpOpen ? origin + '/api/mcp' : db?.mcp ? origin + '/api/mcp/' + db.mcp : ''
  const edit = p && !client && !['Approved', 'In review'].includes(p.state)

  const pageTitle = client
    ? `Client portal${p ? ` · ${p.client}` : ''} · AgreeFlow`
    : 'Owner workspace · AgreeFlow'

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
      </Head>
      <header className={client ? 'header-client' : ''}>
        <nav className="between">
          <div className="brand-group">
            <Logo />
            <span className="role-sep" aria-hidden="true" />
            <span className="role-label">
              <span className="role-full">{client ? 'Client portal' : 'Owner workspace'}</span>
              <span className="role-short">{client ? 'Client' : 'Owner'}</span>
            </span>
          </div>
          {client ? (
            p && <span className="nav-meta">For {p.client}</span>
          ) : (
            db?.items && (
              <div className="row">
                {db.local && <span className="nav-meta">Local preview</span>}
                <button type="button" className="nav-claude-btn" aria-label="Connect Claude" onClick={() => setPanel(true)}>
                  <Plug />
                  <span className="role-full">Connect Claude</span>
                  <span className="role-short">Claude</span>
                </button>
                {!db.local && !db.open && (
                  <button type="button" aria-label="Sign out" onClick={() => send('logout')}>
                    <LogOut />
                  </button>
                )}
              </div>
            )
          )}
        </nav>
      </header>

      <main aria-busy={busy}>
        {err && (
          <div role="alert" className="alert-banner">
            <span>{err}</span>
            <button type="button" onClick={() => refresh()}>
              <RefreshCw />
              Retry
            </button>
          </div>
        )}

        {!db ? (
          !err && <p>Loading workspace...</p>
        ) : db.login ? (
          <form className="card paper login" onSubmit={e => send('login', values(e))}>
            <h2>Open workspace</h2>
            <Field name="password" type="password" label="Workspace password" />
            <button type="submit" className="primary">
              Sign in
            </button>
          </form>
        ) : !id ? (
          <Overview items={db.items} totalCount={db.total ?? db.items.length} go={go} />
        ) : (
          <>
            {!client && (
              <div className="between title">
                <button type="button" onClick={() => go('')}>
                  <ArrowLeft />
                  Proposals
                </button>
                {p && (
                  <button type="button" onClick={() => copy(p._id)}>
                    <Copy />
                    Copy project ID
                  </button>
                )}
              </div>
            )}

            <RoleBanner p={p} client={client} />
            {p && <ProgressStrip p={p} />}

            <div className="layout">
              <div>
                {!p ? (
                  ['new', 'sample'].includes(id) ? (
                    <Editor
                      key={id}
                      p={id === 'sample' ? sample : {}}
                      send={(_, x) => send('create', x)}
                    />
                  ) : (
                    <div className="card paper">
                      <h2>Project unavailable</h2>
                      <p>This proposal could not be found or may have been deleted.</p>
                    </div>
                  )
                ) : edit ? (
                  <Editor key={id} p={p} send={send} onDelete={handleDelete} />
                ) : (
                  <Details key={p.rev} p={p} client={client} send={send} />
                )}
                {client && p && (
                  <p className="client-footnote">
                    Shared privately by the service provider. You can only respond to this proposal and any pending scope changes.
                  </p>
                )}
              </div>

              <aside>
                {p && !client && p.state !== 'Draft' && (
                  <div className="card">
                    <h2>Share with {p.client}</h2>
                    <p>Send this private link so {p.client} can review and respond in the client portal.</p>
                    <button type="button" className="primary" onClick={() => copy(clientUrl)}>
                      <Copy />
                      Copy client link
                    </button>
                    <a
                      className="button-link"
                      href={clientUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open client portal <ArrowUpRight />
                    </a>
                  </div>
                )}

                {p ? (
                  <>
                    <SettingsCard p={p} />
                    <div className="card">
                      <h2 className="row">
                        <History />
                        Activity
                      </h2>
                      {p.history[0] && (
                        <div className="history-latest">
                          {p.history[0].text}
                          <em>Latest · {date(p.history[0].at)}</em>
                        </div>
                      )}
                      {p.history.length > 1 && (
                        <>
                          <div className="history-subhead">Earlier activity</div>
                          <div className="history-list">
                            {p.history.slice(1).map((h, i) => (
                              <div className="history-item" key={i}>
                                {h.text}
                                <em>{date(h.at)}</em>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="card">
                    <h2>Start with a draft</h2>
                    <p>
                      Save your proposal first. When the details look right, mark it ready for
                      review and share the private client link.
                    </p>
                    {id === 'new' && (
                      <button type="button" onClick={() => go('sample')}>
                        Use example
                      </button>
                    )}
                  </div>
                )}
              </aside>
            </div>
          </>
        )}
      </main>

      {panel && (
        <div
          className="overlay"
          onClick={e => {
            if (e.target === e.currentTarget) setPanel(false)
          }}
        >
          <article
            className="card paper modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="connect-claude-title"
          >
            <div className="between">
              <h2 id="connect-claude-title">Connect Claude</h2>
              <button type="button" onClick={() => setPanel(false)} aria-label="Close">
                <X />
              </button>
            </div>
            {db.local && (
              <p>Local preview only. Deploy to a public HTTPS address before connecting Claude.</p>
            )}
            <p>
              In Claude, open Settings → Connectors → Add custom connector. Name it AgreeFlow,
              paste the server URL below, choose No sign in, and enable the tools.
            </p>
            {mcpUrl ? (
              <>
                <p className="url-box">{mcpUrl}</p>
                <button type="button" className="primary" onClick={() => copy(mcpUrl)}>
                  <Copy />
                  {db.mcpOpen ? 'Copy MCP URL' : 'Copy private MCP URL'}
                </button>
              </>
            ) : (
              <p>Configure MCP_TOKEN first.</p>
            )}
            <p>
              {db.mcpOpen
                ? 'Open demo mode is active. Anyone with this link can create proposals and change requests in this shared workspace.'
                : 'Keep this URL private. It grants write access to this workspace.'}
            </p>
            <section>
              <h3>Try this prompt</h3>
              <p className="prompt-box">{DEMO_PROMPT}</p>
            </section>
          </article>
        </div>
      )}

      {toast && <div role="status">{toast}</div>}
    </>
  )
}
