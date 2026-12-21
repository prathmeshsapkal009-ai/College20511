import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  ArrowLeftRight,
  ClipboardList,
  Network,
  BrainCircuit,
  Database,
  PanelLeft,
  Search,
  Sun,
  Moon,
  Bell,
  Radio,
  Play,
  Pause,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Activity,
  X,
  CircleHelp,
  Sparkles,
  Share2,
  ShieldCheck,
  ChartBar,
  ArrowUpRight,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import { api, date, fmt, Health, ReviewNotice, Source, Summary, useData } from './api'
import { Overview, Records } from './Overview'
import { Investigation, ShapReport } from './Investigation'
import { EntityGraph } from './EntityGraph'
import { PaymentExplorer } from './PaymentExplorer'
import { TrainingCases } from './TrainingCases'
import { Assistant, type Reply } from './Assistant'
import { Monitoring, ModelInsights, DataTools, ToolLinks } from './Operations'
import './style.css'

const pages = [
  'Overview',
  'Transactions',
  'Review queue',
  'Model insights',
  'Pipeline DAG',
  'Data & replay',
  'Gemini assistant',
  'Entity graph',
  'Training cases',
  'SHAP explorer',
]
const routes = [
  '',
  '#transactions',
  '#reviews',
  '#model',
  '#pipeline',
  '#data',
  '#assistant',
  '#graph',
  '#training',
  '#shap',
]
function currentPage() {
  return Math.max(0, routes.indexOf(location.hash))
}
const icons = [
  LayoutDashboard,
  ArrowLeftRight,
  ClipboardList,
  BrainCircuit,
  Network,
  Database,
  Sparkles,
  Share2,
  ShieldCheck,
  ChartBar,
]
const sourceNames = { history: 'CSV history', live: 'Kafka live', replay: 'March replay' }
function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 42 46" fill="none" aria-hidden="true">
        <path d="M21 2 39 9v13c0 9-9 17-18 22C12 39 3 31 3 22V9Z" fill="currentColor" opacity=".12" />
        <path
          d="M4 22V10L21 3l17 7v11c0 10-8 17-17 22C14 39 9 34 6 29"
          stroke="currentColor"
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <path
          d="M1 24h12l5-9 6 15 4-9h6"
          stroke="currentColor"
          strokeWidth="3.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <strong>
        Sentinel<span>X</span>
      </strong>
    </div>
  )
}

function App() {
  const [page, select] = useState(currentPage),
    [visitedAssistant, visitAssistant] = useState(currentPage() === 6),
    [mobile, menu] = useState(false),
    [mini, collapse] = useState(false)
  const [light, theme] = useState(localStorage.getItem('sx-light') === 'on')
  const [source, setSource] = useState<Source>('history'),
    [days, period] = useState(30)
  const [route, setRoute] = useState('All'),
    [status, setStatus] = useState('All'),
    [query, search] = useState('')
  const [id, open] = useState(''),
    [health, update] = useState<Health>(),
    [offline, setOffline] = useState(false)
  const [error, warn] = useState(''),
    [revision, refresh] = useState(0),
    [notices, show] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const lastAlerts = useRef<Health['latest'] | null>(null)
  const [toast, notify] = useState<ReviewNotice | null>(null)
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(null), 8000)
    return () => clearTimeout(timer)
  }, [toast])
  const active = source !== 'history'
  const version = revision + (active ? health?.revision || 0 : 0) + Number(offline)
  const { data: s, error: loadError } = useData<Summary>(
    'dashboard/summary?source=' + source + '&days=' + days,
    version,
  )
  async function check() {
    try {
      const result = await api<Health>('health')
      if (lastAlerts.current) {
        const next = result.latest || {}
        for (const kind of ['live', 'replay'] as const) {
          const alert = next[kind]
          if (alert && alert.id !== lastAlerts.current[kind]?.id) {
            notify(alert)
            break
          }
        }
      }
      lastAlerts.current = result.latest || {}
      update(result)
      setOffline(false)
    } catch {
      setOffline(true)
    }
  }
  useEffect(() => {
    check()
    const timer = setInterval(check, 2000)
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        open('')
        menu(false)
        show(false)
      }
      if (
        e.key === '/' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)
      ) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', keyboard)
    const onHash = () => go(currentPage())
    window.addEventListener('hashchange', onHash)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', keyboard)
      window.removeEventListener('hashchange', onHash)
    }
  }, [])
  function filter(r: string, q: string, st: string) {
    setRoute(r)
    setStatus(st)
    search(q)
  }
  function go(n: number) {
    if (location.hash !== routes[n])
      history.pushState(null, '', location.pathname + location.search + routes[n])
    if (n === 6) visitAssistant(true)
    menu(false)
    show(false)
    open('')
    select(n)
    warn('')
    notify(null)
    filter('All', '', n === 2 ? 'Open' : 'All')
    window.scrollTo(0, 0)
  }
  function viewAnswer(page: number, reply?: Reply) {
    go(page)
    if (page !== 1 || !reply) return
    const { evidence, context } = reply
    const span =
      context.start && context.end && context.end === s?.end
        ? 1 + (Date.parse(context.end) - Date.parse(context.start)) / 86400000
        : 90
    period([7, 14, 30, 90].find((d) => d >= span) ?? 90)
    const flagged = ['alerts', 'alert rate'].includes(String(evidence.metric)) || 'flagged' in evidence
    const highRisk = evidence.metric === 'high risk' || 'high' in evidence
    filter(
      highRisk ? 'High risk' : 'All',
      typeof evidence.channel === 'string' ? evidence.channel : '',
      flagged ? 'Flagged' : 'All',
    )
  }
  function changeSource(value: Source) {
    setSource(value)
    go(page)
  }
  async function play(rate: number) {
    const playing = !health?.stream.playing
    try {
      await api('replay', { playing, rate })
      if (playing) {
        setSource('replay')
        go(0)
      }
      await check()
    } catch (e) {
      warn(String(e))
    }
  }
  const stream = health?.stream
  const pending = s?.totals.pending || 0
  const group = page < 3 ? 'Workspace' : page >= 7 ? 'Investigation' : 'Intelligence'
  const ready = stream?.ready && !offline
  return (
    <div
      className={
        'app' + (light ? ' light' : '') + (mini ? ' mini-nav' : '') + (mobile ? ' visible' : '')
      }
    >
      {mobile && <div className="shade" onClick={() => menu(false)} />}
      <aside>
        <Logo />
        {pages.map((label, i) => {
          const Icon = icons[i]
          return (
            <div key={label}>
              {(i === 0 || i === 3 || i === 7) && (
                <div className="group">
                  {i === 0 ? 'Workspace' : i === 7 ? 'Investigation' : 'Intelligence'}
                </div>
              )}
              <button
                title={label}
                aria-current={i === page ? 'page' : undefined}
                aria-label={label}
                className={'nav ' + (i === page ? 'selected' : '')}
                onClick={() => go(i)}
              >
                <Icon size={18} />
                <span>{label}</span>
                {i === 2 && pending > 0 && <b className="push">{fmt(pending)}</b>}
              </button>
            </div>
          )
        })}
        <div className="foot">
          <button className="broker" onClick={() => go(4)} title="Open pipeline">
            <Radio size={17} className={ready ? 'good' : 'warn'} />
            <div>
              Kafka stream
              <small>{ready ? (stream?.playing ? 'Replaying' : 'Connected') : 'Disconnected'}</small>
            </div>
            <i className={'push dot ' + (ready ? 'good' : 'warn')} />
          </button>
          <div className="profile">
            <b>LA</b>
            <div>
              Local analyst<small>The Outliers</small>
            </div>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <button
            className="plain"
            aria-label="Toggle sidebar"
            onClick={() => (window.innerWidth < 930 ? menu(!mobile) : collapse(!mini))}
          >
            <PanelLeft size={18} />
          </button>
          <div className="crumb">
            {group}
            <ChevronRight size={14} />
            <span>{pages[page]}</span>
          </div>
          <div className="search push">
            <Search size={16} />
            <input
              ref={input}
              value={query}
              aria-label="Search transactions"
              placeholder="Search transactions…"
              onChange={(e) => {
                if (page !== 1 && page !== 2) {
                  go(1)
                  period(90)
                }
                search(e.target.value)
              }}
            />
            {query ? (
              <button className="plain" aria-label="Clear" onClick={() => search('')}>
                <X size={14} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          {page !== 6 && (
            <button
              type="button"
              className="ask-shortcut"
              title="Ask assistant"
              aria-label="Ask assistant"
              onClick={() => go(6)}
            >
              <Sparkles size={16} />
              <span>Ask assistant</span>
            </button>
          )}
          <label className="source">
            <Database size={15} />
            <select
              aria-label="Source"
              value={source}
              onChange={(e) => changeSource(e.target.value as Source)}
            >
              {Object.entries(sourceNames).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <button
            className="plain"
            aria-label="Toggle theme"
            onClick={() => {
              theme(!light)
              localStorage.setItem('sx-light', !light ? 'on' : 'off')
            }}
          >
            {light ? <Moon /> : <Sun />}
          </button>
          <button className="plain bell" aria-label="Notifications" onClick={() => show(!notices)}>
            <Bell />
            {pending > 0 && <i />}
          </button>
          {notices && (
            <section className="card notifications">
              <h3>Notifications</h3>
              <button onClick={() => go(2)}>
                {fmt(pending)} open cases in {sourceNames[source]} <ChevronRight />
              </button>
              {Object.values(health?.latest || {}).map(
                (a) =>
                  a && (
                    <button
                      key={a.source}
                      onClick={() => {
                        changeSource(a.source)
                        open(a.id)
                      }}
                    >
                      {sourceNames[a.source]} · {a.id} <ChevronRight />
                    </button>
                  ),
              )}
              <button onClick={() => go(4)}>
                Kafka {ready ? 'connected' : 'offline'} <ChevronRight />
              </button>
              {!!s?.drift.ks && s.drift.ks > 0.15 && (
                <button onClick={() => go(4)}>
                  Review amount drift <ChevronRight />
                </button>
              )}
            </section>
          )}
        </header>
        <div className="workspace">
          <div className="heading line wrap">
            <div>
              <h1>{page === 0 ? 'Fraud overview' : pages[page]}</h1>
              <div className="subtitle">
                {page < 3
                  ? page === 2
                    ? 'All open and completed investigations across this source'
                    : (s?.start
                        ? date(s.start) + ' – ' + date(s.end) + ' ' + s.end.slice(0, 4) + '  ·  '
                        : '') + sourceNames[source]
                  : [
                      'Detection quality and scoring policy',
                      'Follow each payment through the scoring stages',
                      'Input data and isolated test runs',
                      'Investigation chat · ' + sourceNames[source],
                      'Explore shared identifiers · ' + sourceNames[source],
                      'Authorized access · Kafka live only',
                      'Understand a payment score · ' + sourceNames[source],
                    ][page - 3]}
                {page < 2 && (
                  <>
                    <i /> XGBoost {health ? '· ' + health.model.slice(0, 6) : ''}
                  </>
                )}
              </div>
            </div>
            <span className="push" />
            {(page === 0 || page === 3 || page === 4) && <ToolLinks />}
            {page < 2 && (
              <label className="range">
                <CalendarDays size={16} />
                <select aria-label="Period" value={days} onChange={(e) => period(+e.target.value)}>
                  {[7, 14, 30, 90].map((v) => (
                    <option key={v} value={v}>
                      Last {v} days
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} />
              </label>
            )}
            {page < 2 && (
              <button
                className="primary"
                onClick={() => (ready ? play(stream?.rate || 5) : go(4))}
                disabled={ready && stream?.cursor === stream?.total && !stream?.playing}
              >
                {ready ? (
                  stream?.playing ? (
                    <>
                      <Pause />
                      Pause replay
                    </>
                  ) : (
                    <>
                      <Play />
                      Replay stream
                    </>
                  )
                ) : (
                  <>
                    <Activity />
                    Pipeline DAG
                  </>
                )}
              </button>
            )}
            {page === 4 && (
              <button className="primary" onClick={() => go(7)}>
                <Share2 />
                Entity graph
              </button>
            )}
            {page === 2 && (
              <button onClick={() => go(3)}>
                <CircleHelp />
                Routing rules
              </button>
            )}
          </div>
          {(offline || error || loadError) && (
            <div role="alert" className="notice bad">
              {offline ? 'API unavailable. Start the local backend on port 8000.' : error || loadError}
            </div>
          )}
          {active && page < 3 && (
            <div className="line notice wrap">
              <Radio size={16} />
              {source === 'live'
                ? 'Live Kafka input · sentinelx.transactions'
                : 'Isolated March replay · ' +
                  fmt(stream?.cursor || 0) +
                  ' of ' +
                  fmt(stream?.total || 17209) +
                  ' submitted'}
              <button className="link push" onClick={() => changeSource('history')}>
                Back to history
              </button>
            </div>
          )}
          {s && health ? (
            <>
              {page === 0 && (
                <Overview
                  s={s}
                  open={open}
                  filter={(r, q = '', st = 'All') => {
                    go(1)
                    filter(r, q, st)
                  }}
                />
              )}
              {(page === 1 || page === 2) && (
                <Records
                  key={[page, query, source, status, route, days].join('|')}
                  queue={page === 2}
                  source={source}
                  route={route}
                  query={query}
                  status={status}
                  days={page === 2 ? 0 : days}
                  revision={version}
                  filter={filter}
                  open={open}
                />
              )}
              {page === 3 && <ModelInsights h={health} />}
              {page === 4 && (
                <Monitoring h={health} s={{ ...s, drift: health.drift?.[source] || s.drift }} />
              )}
              {page === 5 && <DataTools h={health} play={play} />}
              {(page === 7 || page === 9) && (
                <PaymentExplorer
                  key={page + source}
                  source={source}
                  revision={version}
                  label={page === 7 ? 'Graph' : 'SHAP'}
                  initial={page === 7 ? s.alerts[0]?.id : undefined}
                  action={
                    page === 7 && (
                      <button type="button" className="push" onClick={() => go(4)}>
                        Scoring DAG <ArrowUpRight />
                      </button>
                    )
                  }
                >
                  {(payment) =>
                    page === 7 ? (
                      <EntityGraph source={source} id={payment} open={open} />
                    ) : (
                      <ShapReport source={source} id={payment} open={open} />
                    )
                  }
                </PaymentExplorer>
              )}
            </>
          ) : (
            page !== 6 && page !== 8 && !offline && !loadError && <p>Loading workspace…</p>
          )}
          {page === 8 && (
            <TrainingCases
              open={(key) => {
                if (source !== 'live') changeSource('live')
                open(key)
              }}
            />
          )}
          {visitedAssistant && (
            <Assistant key={source} source={source} active={page === 6} go={viewAnswer} open={open} />
          )}
        </div>
      </main>
      {toast && !id && (
        <div className="toast card" role="status">
          <button
            className="plain"
            onClick={() => {
              changeSource(toast.source)
              open(toast.id)
            }}
          >
            <Bell className={toast.route === 'Review' ? 'warn' : 'bad'} />
            <div>
              {toast.route} · {toast.id}
              <small>{sourceNames[toast.source]} · Open investigation</small>
            </div>
          </button>
          <button className="plain" aria-label="Dismiss" onClick={() => notify(null)}>
            <X />
          </button>
        </div>
      )}
      {id && (
        <Investigation
          key={source + id}
          id={id}
          source={source}
          initialTab={0}
          close={() => open('')}
          changed={() => refresh((v) => v + 1)}
        />
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
