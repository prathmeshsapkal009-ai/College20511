import { useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  ChartNoAxesCombined,
  ChartBar,
  Flame,
  UploadCloud,
  Download,
  Radio,
  ChevronRight,
  Database,
  FlaskConical,
  Play,
  Pause,
} from 'lucide-react'
import { ScoringDag } from './ScoringDag'
import Papa from 'papaparse'
import { api, fmt, Health, money, pct, save, Summary, useData } from './api'

const gateway = import.meta.env.VITE_GATEWAY === 'true'

export function ToolLinks() {
  return (
    <nav className="tools" aria-label="Analysis tools">
      <a
        className="button"
        href={gateway ? '/grafana/d/sentinelx' : 'http://127.0.0.1:3000/d/sentinelx'}
        target="_blank"
        rel="noopener noreferrer"
        title="Open the SentinelX dashboard in a new tab"
      >
        <ChartNoAxesCombined /> Grafana <ArrowUpRight />
      </a>
      <a className="button" href="#shap" title="Explain a payment score">
        <ChartBar /> SHAP
      </a>
      <a
        className="button"
        href={gateway ? '/prometheus/alerts' : 'http://127.0.0.1:9090/alerts'}
        target="_blank"
        rel="noopener noreferrer"
        title="Open Prometheus alerts in a new tab"
      >
        <Flame /> Prometheus <ArrowUpRight />
      </a>
    </nav>
  )
}

type Metrics = {
  tp: number
  tn: number
  fp: number
  fn: number
  precision: number
  recall: number
  f1: number
}
type Model = {
  name: string
  version: string
  training?: { device: string; rounds: number; depth: number; updater: string }
  importance: Record<string, number>
  split: Record<string, number>
  high: number
  floor: number
  hybrid?: { test: Metrics; training_rows: number }
  validation?: { average_precision: number }
  test: { average_precision: number; roc_auc: number; brier: number; high: Metrics; combined: Metrics }
}
export function ModelInsights({ h }: { h: Health }) {
  const { data: m, error } = useData<Model>('models/metrics')
  if (!m) return <p>{error || 'Loading performance…'}</p>
  const test = m.test
  return (
    <>
      <section className="card pad">
        <div className="line wrap">
          <h2>XGBoost</h2>
          <span className="code">{m.version}</span>
          {m.training && (
            <span className="tag good" title={m.training.device + ' · ' + m.training.updater}>
              {m.training.device.startsWith('cuda') ? 'CUDA' : 'CPU'} training · {m.training.rounds}{' '}
              trees
            </span>
          )}
          <small className="push">March 2025 test set</small>
        </div>
        <div className="numbers">
          {[
            ['Test payments', fmt(m.split.test)],
            ['Average precision', pct(test.average_precision)],
            ['ROC AUC', test.roc_auc.toFixed(3)],
            ['Brier score', test.brier.toFixed(4)],
          ].map(([name, value]) => (
            <div key={name}>
              <small>{name}</small>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <p>
          Trained on {fmt(m.split.training)} January payments. February was split into{' '}
          {fmt(m.split.calibration)} payments for probability calibration and {fmt(m.split.validation)}{' '}
          for model and threshold selection.{' '}
          {m.validation && <>Validation average precision was {pct(m.validation.average_precision)}.</>}
        </p>
      </section>
      <section className="card table">
        <div className="line title">
          <h2>Detection trade-off</h2>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  'Queue',
                  'Accuracy',
                  'Precision',
                  'Recall',
                  'F1',
                  'Caught',
                  'False alerts',
                  'Missed',
                  'Correctly cleared',
                ].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[test.high, test.combined, ...(m.hybrid ? [m.hybrid.test] : [])].map((r, i) => (
                <tr key={i}>
                  <td>
                    {i === 2 ? 'All detectors combined' : (i ? 'XGBoost review ≥ ' : 'High risk ≥ ') + pct(i ? m.floor : m.high)}
                  </td>
                  <td>{pct((r.tp + r.tn) / (r.tp + r.fp + r.tn + r.fn), 2)}</td>
                  <td>{pct(r.precision)}</td>
                  <td>{pct(r.recall)}</td>
                  <td>{r.f1.toFixed(3)}</td>
                  {[r.tp, r.fp, r.fn, r.tn].map((n, j) => (
                    <td key={j}>{fmt(n)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="title">
          The lower review band caught {test.combined.tp - test.high.tp} additional fraud cases and added{' '}
          {fmt(test.combined.fp - test.high.fp)} false alerts. Fraud made up{' '}
          {pct((test.high.tp + test.high.fn) / m.split.test, 2)} of the test set. Read accuracy
          alongside recall and false alerts.
        </p>
      </section>
      <div className="two">
        <section className="card pad">
          <h2>Global feature importance</h2>
          <p>Relative split gain across the model</p>
          {Object.entries(m.importance)
            .slice(0, 8)
            .map(([name, v]) => (
              <div key={name} className="gain">
                <span>{name}</span>
                <div>
                  <i style={{ width: pct(v / Math.max(...Object.values(m.importance))) }} />
                </div>
                {pct(v)}
              </div>
            ))}
        </section>
        <section className="card pad">
          <h2>Active routing rules</h2>
          <div className="rule">
            <b className="good">Routine</b>
            <span>Below {pct(h.floor)} with clear anomaly and network checks</span>
          </div>
          <div className="rule">
            <b className="warn">Human review</b>
            <span>
              {pct(h.floor)} to below {pct(h.high)}, or a lower score flagged by Isolation Forest or NetworkX
            </span>
          </div>
          <div className="rule">
            <b className="bad">High risk</b>
            <span>{pct(h.high)} and above</span>
          </div>
          <p>
            Both flagged routes create cases. A model score is an estimate. Reviewers check the evidence
            before recording an outcome.
          </p>
          <p>Open a payment to see its Tree SHAP contributions, connections and review history.</p>
        </section>
      </div>
    </>
  )
}

export function Monitoring({ h, s }: { h: Health; s: Summary }) {
  const stream = h.stream,
    d = s.drift
  return (
    <>
      <section className="card pad">
        <div className="line wrap">
          <h2>Directed acyclic graph</h2>
          <span className={'tag ' + (stream.ready ? 'good' : 'warn')}>
            <i />
            Kafka {stream.ready ? 'connected' : 'offline'}
          </span>
          {h.database && (
            <span className="tag good">
              <Database size={14} />
              {h.database}
            </span>
          )}
          <small className="push">This API session · all streams</small>
        </div>
        <p>Choose a stage to see its inputs and outputs. Arrows show which steps must finish first.</p>
        <ScoringDag health={h} />
        <div className="line wrap">
          <small className="push">
            Last score · {stream.latency === null ? 'No stream events' : stream.latency + ' ms'}
          </small>
        </div>
      </section>
      <div className="two">
        <section className="card pad">
          <div className="line">
            <Activity />
            <h2>Amount drift</h2>
          </div>
          <p>February reference against the latest {fmt(d.current)} payments in this source.</p>
          <div className="rule">
            Reference mean <b>{money(d.mean_reference)}</b>
          </div>
          <div className="rule">
            Recent mean <b>{d.mean === null ? '—' : money(d.mean)}</b>
          </div>
          <div className="rule">
            KS distance <b>{d.ks === null ? 'Waiting for 30 events' : d.ks.toFixed(4)}</b>
          </div>
          <div className="rule">
            p-value <b>{d.p === null ? '—' : d.p.toPrecision(3)}</b>
          </div>
          <p>
            {d.ks === null
              ? 'Collect more data to compare distributions.'
              : d.ks > 0.15
                ? 'Review the amount distribution.'
                : 'Below the 0.15 drift threshold.'}{' '}
            A change in spending alone cannot establish fraud.
          </p>
        </section>
        <section className="card pad">
          <div className="line">
            <Radio />
            <h2>Kafka topics</h2>
          </div>
          <p>Incoming and outgoing event routes</p>
          {['transactions', 'replay', 'scored', 'review', 'rejected'].map((k, i) => (
            <div className="rule" key={k}>
              <span className="code">sentinelx.{k}</span>
              <small>
                {['Live input', 'March replay', 'Predictions', 'Review events', 'Invalid events'][i]}
              </small>
            </div>
          ))}
        </section>
      </div>
    </>
  )
}

type DatasetProps = { h: Health; play: (rate: number) => void }
export function DataTools({ h, play }: DatasetProps) {
  const stream = h.stream
  const { data: dataset, error } = useData<{
    total: number
    fraud: number
    customers: number
    first: string | null
    last: string | null
  }>('dataset')
  const [rate, setRate] = useState(stream.rate),
    [scenario, set] = useState('Shared phone'),
    [count, size] = useState(200),
    [amount, increase] = useState(60)
  const [result, done] = useState<any>(null),
    [csv, file] = useState<any[] | null>(null),
    [message, notify] = useState(''),
    [simulationError, fail] = useState('')
  async function upload(f: File) {
    if (!f) return
    file(null)
    if (f.size > 50 * 1024 * 1024) return notify('Choose a CSV under 50 MB.')
    notify('Validating and scoring payments…')
    Papa.parse(f, {
      header: true,
      skipEmptyLines: 'greedy',
      worker: true,
      complete: async (r) => {
        if (r.errors.length || r.data.length > 50000 || !r.data.length)
          return notify('Check the CSV format. Use 1–50,000 rows.')
        try {
          const rows = await api<any[]>('predict/batch', r.data)
          file(rows)
          notify(
            f.name +
              ' · ' +
              fmt(rows.length) +
              ' payments · ' +
              fmt(rows.filter((x) => x.route !== 'Routine').length) +
              ' flagged',
          )
        } catch (e) {
          notify(String(e))
        }
      },
      error: (e) => notify(e.message),
    })
  }
  async function run() {
    fail('')
    try {
      done(
        await api(
          'simulator/run?' +
            new URLSearchParams({ scenario, count: String(count), increase: String(amount) }),
          {},
        ),
      )
    } catch (e) {
      fail(String(e))
    }
  }
  return (
    <>
      <section className="card pad">
        <div className="line">
          <Database />
          <h2>Fraud_detection.csv</h2>
          {dataset && <span className="tag good push">Scored</span>}
        </div>
        {error && <p role="alert">Dataset summary unavailable</p>}
        <div className="numbers">
          {[
            ['Transactions', dataset ? fmt(dataset.total) : '—'],
            ['Fraud labels', dataset?.total ? fmt(dataset.fraud) + ' · ' + pct(dataset.fraud / dataset.total) : '—'],
            ['Customers', dataset ? fmt(dataset.customers) : '—'],
            ['Date range', dataset?.first && dataset.last ? dataset.first.slice(0, 10) + ' – ' + dataset.last.slice(0, 10) : '—'],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <p>
          INR · Indian Standard Time. Earlier payments supply device, recipient and
          spending history. Labels are reserved for model development and evaluation.
        </p>
      </section>
      <div className="two">
        <section className="card pad">
          <div className="line">
            <Radio />
            <h2>Kafka replay</h2>
          </div>
          <p>
            Replay March in order using January and February as history. The replay has its own review
            queue.
          </p>
          <progress max={stream.total} value={stream.cursor} />
          <p>
            {fmt(stream.cursor)} of {fmt(stream.total)} submitted
          </p>
          <div className="line wrap">
            <select
              aria-label="Replay speed"
              value={rate}
              onChange={(e) => setRate(+e.target.value)}
              disabled={stream.playing}
            >
              {[1, 5, 10, 20].map((v) => (
                <option key={v} value={v}>
                  {v} / sec
                </option>
              ))}
            </select>
            <button
              className="primary"
              disabled={!stream.ready || stream.cursor === stream.total}
              onClick={() => play(rate)}
            >
              {stream.playing ? <Pause /> : <Play />}
              {stream.playing ? 'Pause' : 'Replay stream'}
            </button>
          </div>
          {!stream.ready && <p className="warn">Start Kafka with docker compose up -d</p>}
        </section>
        <section className="card pad">
          <div className="line">
            <UploadCloud />
            <h2>Score a CSV</h2>
          </div>
          <p>
            Use the same fields as Fraud_detection.csv. This independent preview creates no cases.
            Results are available as a CSV.
          </p>
          <input
            type="file"
            accept=".csv"
            onChange={(e) => {
              if (e.target.files?.[0]) upload(e.target.files[0])
            }}
          />
          <p role="status">{message}</p>
          {csv && (
            <button onClick={() => save('scores.csv', Papa.unparse(csv, { escapeFormulae: true }))}>
              <Download />
              Download scores
            </button>
          )}
        </section>
      </div>
      <section className="card pad">
        <div className="line">
          <FlaskConical />
          <h2>Scenario simulator</h2>
        </div>
        <p>
          Compare the latest historical batch with{' '}
          {scenario === 'Seasonal'
            ? 'a seasonal increase in spending.'
            : 'every fifth payment using a shared phone.'}{' '}
          Both scenarios start with empty history and stay outside the queue.
        </p>
        <div className="line wrap">
          <select
            aria-label="Scenario"
            value={scenario}
            onChange={(e) => {
              set(e.target.value)
              done(null)
            }}
          >
            <option>Shared phone</option>
            <option>Seasonal</option>
          </select>
          <select
            aria-label="Batch size"
            value={count}
            onChange={(e) => {
              size(+e.target.value)
              done(null)
            }}
          >
            {[100, 200, 500, 1000].map((v) => (
              <option key={v} value={v}>
                {v} payments
              </option>
            ))}
          </select>
          {scenario === 'Seasonal' && (
            <>
              <input
                type="range"
                min={10}
                max={300}
                value={amount}
                aria-label="Increase"
                onChange={(e) => {
                  increase(+e.target.value)
                  done(null)
                }}
              />
              +{amount}%
            </>
          )}
          <button onClick={run}>
            Compare <ChevronRight />
          </button>
        </div>
        {simulationError && <p>{simulationError}</p>}
        {result && (
          <div className="notice">
            {result.baseline.flagged} original alerts → {result.simulated.flagged} simulated alerts ·{' '}
            {money(result.baseline.amount)} → {money(result.simulated.amount)}
          </div>
        )}
      </section>
    </>
  )
}
