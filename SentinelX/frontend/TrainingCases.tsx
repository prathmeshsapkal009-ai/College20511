import { useState, useRef, useEffect } from 'react'
import { LockKeyhole, RotateCw, ShieldCheck, ArrowUpRight } from 'lucide-react'
import { endpoint, money, pct, fmt } from './api'
import './training.css'

const statuses = ['Pending', 'Fraud', 'Legitimate', 'Excluded'] as const
type Status = (typeof statuses)[number]
type Case = {
  id: string
  ts: string
  amount: number
  channel: string
  probability: number
  route: string
  reason: string
  decision: Status
  revision: number
  reviewer: string | null
  evidence: string | null
  model: string
}
type Results = { counts: Partial<Record<Status, number>>; cases: Case[] }

async function request(path: string, key: string, body?: object) {
  const response = await fetch(endpoint + '/api/training/cases' + path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      // The HTTPS gateway uses Authorization for the dashboard login.
      ...(import.meta.env.VITE_GATEWAY === 'true'
        ? { 'X-Training-Key': key }
        : { Authorization: 'Bearer ' + key }),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (response.status === 401) throw new Error('Invalid training key. Check your private key file.')
  const result = await response.json()
  if (!response.ok)
    throw new Error(
      typeof result.detail === 'string' ? result.detail : 'Check the reviewer and evidence fields.',
    )
  return result
}

export function TrainingCases({ open }: { open: (id: string) => void }) {
  const secret = useRef('')
  const [results, setResults] = useState<Results>()
  const [status, filter] = useState<Status>('Pending')
  const [offset, page] = useState(0)
  const [picked, pick] = useState<Case>()
  const [busy, update] = useState(false)
  const [error, fail] = useState('')
  const [message, notify] = useState('')
  const count = results?.counts[status] || 0
  function lock() {
    secret.current = ''
    setResults(undefined)
    pick(undefined)
    filter('Pending')
    page(0)
    notify('')
    fail('')
  }
  useEffect(() => {
    if (!results) return
    const timeout = window.setTimeout(lock, 10 * 60 * 1000)
    return () => clearTimeout(timeout)
  }, [results])
  async function load(next: Status, skip = 0, change?: () => Promise<string>) {
    if (busy) return
    const token = secret.current
    update(true)
    fail('')
    notify('')
    try {
      const note = change ? await change() : ''
      const data = await request('?status=' + next + '&offset=' + skip, token)
      if (secret.current !== token) return
      setResults(data)
      pick(undefined)
      filter(next)
      page(skip)
      notify(note)
    } catch (e) {
      if (secret.current !== token) return
      const msg = e instanceof Error ? e.message : 'Could not load the library.'
      if (!results || msg.startsWith('Invalid training key')) lock()
      fail(msg)
    } finally {
      update(false)
    }
  }
  if (!results)
    return (
      <section className="card library-login pad">
        <div className="line">
          <LockKeyhole className="good" />
          <h2>Authorized review</h2>
        </div>
        <p>
          Flagged live payments and unfamiliar activity are saved here for verification. Only confirmed
          fraud and legitimate examples can be used for future training.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            secret.current = String(new FormData(e.currentTarget).get('token')).trim()
            e.currentTarget.reset()
            load('Pending')
          }}
        >
          <label>
            Training key
            <input
              type="password"
              name="token"
              autoComplete="off"
              required
              maxLength={256}
              placeholder="Enter the private training key"
            />
          </label>
          <button className="primary" disabled={busy}>
            <ShieldCheck />
            Unlock library
          </button>
        </form>
        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
        <p>
          Use the key in{' '}
          <code>{import.meta.env.VITE_GATEWAY === 'true'
            ? '~/sentinelx/private/settings/training.key'
            : '%LOCALAPPDATA%\\SentinelX\\training.key'}</code>. The library locks when you
          leave this page or ten minutes after loading the list.
        </p>
      </section>
    )
  return (
    <section className="card pad case-library">
      <div className="line wrap">
        <h2>Live payment examples</h2>
        <button className="push" disabled={busy} onClick={() => load(status, offset)}>
          <RotateCw />
          Refresh
        </button>
        <button onClick={lock}>
          <LockKeyhole />
          Lock
        </button>
      </div>
      <p>
        Review independent evidence before approving a label. A decision here never changes a payment or
        starts training.
      </p>
      <div className="line wrap library-filter">
        {statuses.map((name) => (
          <button key={name} disabled={busy} aria-pressed={status === name} onClick={() => load(name)}>
            {name} · {fmt(results.counts[name] || 0)}
          </button>
        ))}
      </div>
      {error && (
        <p className="bad" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="good" role="status">
          {message}
        </p>
      )}
      <div className="library-body">
        <div>
          <form
            className="line wrap nominate"
            onSubmit={(e) => {
              e.preventDefault()
              const id = String(new FormData(e.currentTarget).get('id')).trim()
              load('Pending', 0, async () =>
                (await request('/' + encodeURIComponent(id) + '/save', secret.current, {})).saved
                  ? 'Payment saved for verification.'
                  : 'This payment is already in the library.',
              )
            }}
          >
            <input
              aria-label="Live payment ID"
              name="id"
              required
              maxLength={64}
              placeholder="Live payment ID"
            />
            <button disabled={busy}>Add for verification</button>
          </form>
          {results.cases.map((row) => (
            <button
              type="button"
              className="library-row"
              key={row.id}
              aria-pressed={picked?.id === row.id}
              onClick={() => pick(row)}
            >
              <div>
                {row.id}
                <small>{row.reason}</small>
              </div>
              <div>
                {money(row.amount)}
                <small>{pct(row.probability, 2)} risk</small>
              </div>
            </button>
          ))}
          {!results.cases.length && (
            <p>No cases in this group. CSV history and replay payments are excluded.</p>
          )}
          {(offset > 0 || count > 20) && (
            <div className="line">
              <button disabled={busy || !offset} onClick={() => load(status, offset - 20)}>
                Previous
              </button>
              <button disabled={busy || offset + 20 >= count} onClick={() => load(status, offset + 20)}>
                Next
              </button>
            </div>
          )}
        </div>
        <div className="verification">
          {picked ? (
            <form
              key={picked.id}
              onSubmit={(e) => {
                e.preventDefault()
                const values = Object.fromEntries(new FormData(e.currentTarget))
                load(status, 0, async () => {
                  await request('/' + encodeURIComponent(picked.id) + '/decision', secret.current, {
                    ...values,
                    revision: picked.revision,
                  })
                  return picked.id + ' · ' + values.decision + ' saved.'
                })
              }}
            >
              <div className="line wrap">
                <strong>{picked.id}</strong>
                <button type="button" className="link push" onClick={() => open(picked.id)}>
                  Inspect payment <ArrowUpRight />
                </button>
              </div>
              <p>
                {picked.ts.slice(0, 16)} IST · {picked.channel} · {picked.route}
              </p>
              {picked.reviewer && (
                <p>
                  Reviewed by {picked.reviewer} · {picked.evidence}
                </p>
              )}
              <label>
                Reviewer
                <input name="reviewer" required maxLength={80} />
              </label>
              {status === 'Pending' ? (
                <label>
                  Verified outcome
                  <select name="decision" required defaultValue="">
                    <option value="" disabled>
                      Select an outcome
                    </option>
                    <option value="Fraud">Confirmed fraud</option>
                    <option value="Legitimate">Confirmed legitimate</option>
                    <option value="Excluded">Exclude from training</option>
                  </select>
                </label>
              ) : (
                <input type="hidden" name="decision" value="Pending" />
              )}
              <label>
                Verification evidence
                <textarea
                  name="evidence"
                  required
                  maxLength={1200}
                  placeholder="Record how you verified this decision. Omit personal details."
                />
              </label>
              <button className="primary" disabled={busy}>
                {status === 'Pending' ? 'Save decision' : 'Reopen for verification'}
              </button>
            </form>
          ) : (
            <p>Select a payment to check its evidence and review its training eligibility.</p>
          )}
        </div>
      </div>
    </section>
  )
}
