import { useState } from 'react'
import { X, ArrowLeft, Download, Check, ChevronRight } from 'lucide-react'
import { Assistant } from './Assistant'
import { api, Evidence, money, pct, save, Source, useData } from './api'
import { Risk } from './Overview'
import { EntityGraph } from './EntityGraph'

function Drivers({ t }: { t: Evidence }) {
  const [expand, set] = useState(false)
  const x = t.explanation
  if (!x) return <p>Archived model required for this explanation.</p>
  const items = x.factors.filter((f) => Math.abs(f.impact) > 0.00001)
  const scale = Math.max(...items.map((f) => Math.abs(f.impact)), 0.001)
  return (
    <>
      {t.signals && (
        <section aria-label="Detection evidence">
          <h2>{t.signals.triggers.length ? 'Review triggered by ' + t.signals.triggers.join(' + ') : 'Routine payment'}</h2>
          <p>Isolation Forest score {t.signals.anomaly_score.toFixed(3)} · Review threshold {t.signals.anomaly_threshold.toFixed(3)}.
            {' '}Seven-day network checks found {t.signals.network.phone_users} other customers linked through a
            mobile handset and {t.signals.network.other_senders} through an individual recipient.</p>
        </section>
      )}
      <div className="facts">
        {[
          ['Customer', t.customer],
          ['Recipient', t.recipient],
          ['Account', t.account],
          ['Channel', t.channel],
          ['Device', t.payment.device_type + ' · ' + t.device],
          ['Location', t.payment.transaction_city + ' · Home in ' + t.payment.home_city],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            {v}
          </div>
        ))}
      </div>
      <div className="line">
        <h2>Tree SHAP</h2>
        <button className="link push" onClick={() => set(!expand)}>
          {expand ? 'Show less' : 'All drivers'}
        </button>
      </div>
      <p>Contributions in log odds. Red raises risk, green lowers it.</p>
      {(expand ? items : items.slice(0, 6)).map((f) => (
        <div className="driver" key={f.feature} title={'Feature value ' + Number(f.value.toFixed(3))}>
          <span>{f.feature}</span>
          <div>
            <i
              style={{
                width: (Math.abs(f.impact) * 50) / scale + '%',
                background: f.impact > 0 ? 'var(--bad)' : 'var(--green)',
                [f.impact > 0 ? 'left' : 'right']: '50%',
              }}
            />
          </div>
          <b className={f.impact > 0 ? 'bad' : 'good'}>
            {f.impact > 0 ? '+' : ''}
            {f.impact.toFixed(3)}
          </b>
        </div>
      ))}
      <p>
        Base log odds {x.base.toFixed(3)} · Estimated probability {pct(x.probability, 2)}
      </p>
    </>
  )
}

export function ShapReport({
  id,
  source,
  open,
}: {
  id: string
  source: Source
  open: (id: string) => void
}) {
  const { data: t, error } = useData<Evidence>(
    'transactions/' + encodeURIComponent(id) + '?source=' + source,
  )
  if (!t) return <p role="status">{error || 'Calculating contributions…'}</p>
  return (
    <section className="card pad shap-report">
      <div className="line wrap">
        <h2 className="code">{t.id}</h2>
        <Risk route={t.route} />
        <strong>{pct(t.probability, 2)} risk</strong>
        <button className="push" onClick={() => open(t.id)}>
          Investigate <ChevronRight />
        </button>
      </div>
      <p>
        {money(t.amount)} · {t.category} · {t.ts.slice(0, 10)} {t.ts.slice(11, 19)} IST · Model {t.model}
      </p>
      <Drivers key={t.id} t={t} />
    </section>
  )
}

type Props = { id: string; source: Source; close: () => void; changed: () => void; initialTab: number }
export function Investigation({ id, source, close, changed, initialTab }: Props) {
  const [trail, setTrail] = useState([id]),
    [tab, select] = useState(initialTab),
    [version, reload] = useState(0)
  const [message, notify] = useState(''),
    [saving, busy] = useState(false)
  const key = trail[trail.length - 1]
  const { data: t, error } = useData<Evidence>('transactions/' + key + '?source=' + source, version)
  function navigate(ids: string[]) {
    setTrail(ids)
    notify('')
    select(0)
  }
  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Transaction investigation"
        className={'drawer' + (tab === 1 ? ' connections-open' : '')}
      >
        <div className="line drawerhead">
          {trail.length > 1 && (
            <button aria-label="Back" onClick={() => navigate(trail.slice(0, -1))}>
              <ArrowLeft />
            </button>
          )}
          <h2>Investigation</h2>
          <button
            className="push plain"
            title="Export case"
            disabled={!t}
            onClick={() => save(key + '.json', JSON.stringify(t, null, 2))}
          >
            <Download />
          </button>
          <button className="plain" aria-label="Close investigation" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {t ? (
          <div className="body">
            {tab !== 1 && (
              <>
                <div className="line">
                  <span className="code">{key}</span>
                  <Risk route={t.route} />
                  <small className="push">{t.status}</small>
                </div>
                <div className="line">
                  <h1>{money(t.amount)}</h1>
                  <h2 className="push">{pct(t.probability, 2)} risk</h2>
                </div>
                <small>
                  {t.ts.slice(0, 10)} · {t.ts.slice(11, 19)} IST · {t.category}
                </small>
              </>
            )}
            <div className="tabs">
              {['Evidence', 'Connections', 'Review', 'Ask assistant'].map((v, i) => (
                <button
                  key={v}
                  aria-pressed={i === tab}
                  onClick={() => select(i)}
                  className={i === tab ? 'active' : ''}
                >
                  {v}
                </button>
              ))}
            </div>
            {tab === 0 && <Drivers t={t} />}
            <Assistant key={key} source={source} transaction={key} active={tab === 3} />
            {tab === 1 && (
              <EntityGraph
                id={key}
                source={source}
                open={(next) => (next === key ? select(0) : navigate([...trail, next]))}
              />
            )}
            {tab === 2 && (
              <>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const form = e.currentTarget
                    busy(true)
                    try {
                      await api(
                        'feedback/' + key + '?source=' + source,
                        Object.fromEntries(new FormData(form)),
                      )
                      notify('Review saved.')
                      form.reset()
                      reload((v) => v + 1)
                      changed()
                    } catch (e) {
                      notify(String(e))
                    } finally {
                      busy(false)
                    }
                  }}
                >
                  <label>
                    Reviewer
                    <input
                      name="owner"
                      required
                      defaultValue={t.notes[0]?.owner || 'Local analyst'}
                      maxLength={80}
                    />
                  </label>
                  <label>
                    Decision
                    <select name="outcome">
                      <option value="Investigating">Keep under review</option>
                      <option value="Legitimate">Likely legitimate · close case</option>
                      <option value="Suspicious">Suspicious · close case</option>
                    </select>
                  </label>
                  <label>
                    Evidence and notes
                    <textarea
                      name="remarks"
                      maxLength={2000}
                      required
                      placeholder="What did you verify?"
                    />
                  </label>
                  <p>Reviews stay separate from training labels. No payment action is taken.</p>
                  <button className="primary" disabled={saving}>
                    <Check />
                    Save review
                  </button>
                </form>
                {message && <p role="status">{message}</p>}
                <h3>Review history</h3>
                {!t.notes.length && <p>No reviews yet.</p>}
                {t.notes.map((note) => (
                  <div className="notice" key={note.at}>
                    <strong>{note.outcome}</strong> · {note.owner}
                    <p>{note.remarks}</p>
                    <small>{new Date(note.at).toLocaleString()}</small>
                  </div>
                ))}
              </>
            )}
            {tab !== 2 && (
              <button className="primary review-action" onClick={() => select(2)}>
                Review payment <ChevronRight />
              </button>
            )}
          </div>
        ) : (
          <p className="body">{error || 'Loading evidence…'}</p>
        )}
      </section>
    </div>
  )
}
