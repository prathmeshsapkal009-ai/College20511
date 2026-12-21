import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  ArrowLeftRight,
  Wallet,
  ShieldAlert,
  ClipboardList,
  ChevronRight,
  Smartphone,
  CreditCard,
  Globe,
  Landmark,
  MonitorSmartphone,
  Inbox,
  Download,
} from 'lucide-react'
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import Papa from 'papaparse'
import { api, compact, date, Day, fmt, money, Payment, pct, save, Source, Summary, useData } from './api'

type Open = (id: string) => void
const palette = ['#4bdac6', '#7598ff', '#b294ff', '#f7bb66', '#fc7887']
const icons: Record<string, typeof Smartphone> = {
  'UPI App': Smartphone,
  'Card POS': CreditCard,
  'Mobile Banking': MonitorSmartphone,
  'Net Banking': Landmark,
  'Card Online': Globe,
}
export const badge = (r: string) => (r === 'High risk' ? 'bad' : r === 'Review' ? 'warn' : 'good')
export const Risk = ({ route }: { route: string }) => (
  <span className={'tag ' + badge(route)}>
    <i />
    {route}
  </span>
)
export const Empty = ({ text }: { text: string }) => (
  <div className="empty">
    <Inbox size={25} />
    {text}
  </div>
)

function Spark({ data }: { data: number[] }) {
  if (data.length < 2) return null
  const min = Math.min(...data),
    max = Math.max(...data)
  const points = data
    .map((v, i) =>
      [(i * 98) / (data.length - 1) + 1, 32 - (27 * (v - min)) / (max - min || 1)].join(','),
    )
    .join(' ')
  return (
    <svg className="spark" viewBox="0 0 100 36" aria-hidden="true">
      <polygon points={'1,36 ' + points + ' 99,36'} fill="currentColor" opacity=".08" />
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}
function Metrics({ s, onFilter }: { s: Summary; onFilter: (v: string) => void }) {
  const cards = [
    ['Transactions', 'total', ArrowLeftRight, '#669fff', 'All'],
    ['Total value', 'amount', Wallet, '#37d1be', 'All'],
    ['High risk', 'high', ShieldAlert, '#ff7386', 'High risk'],
    ['For review', 'review', ClipboardList, '#f6b95f', 'Review'],
  ] as const
  return (
    <div className="metrics">
      {cards.map(([label, k, Icon, color, route]) => {
        const total = (days: Day[]) => days.reduce((a, d) => a + d[k], 0)
        const value = total(s.daily),
          before = total(s.previous)
        const change = value / (before || 1) - 1
        const compare = s.previous.length === s.daily.length && before > 0
        const Arrow = change >= 0 ? ArrowUpRight : ArrowDownRight
        return (
          <button
            key={k}
            className="card metric"
            onClick={() => onFilter(route)}
            title={k === 'amount' ? money(value) : 'View transactions'}
          >
            <span className="line">
              <span className="icon" style={{ color, background: color + '19' }}>
                <Icon size={16} />
              </span>
              {label}
            </span>
            <strong>{k === 'amount' ? compact(value) : fmt(value)}</strong>
            <span style={{ color }}>
              <Spark data={s.daily.map((d) => d[k])} />
            </span>
            <small>
              {compare ? (
                <>
                  <b className={change >= 0 === (k === 'amount' || k === 'total') ? 'good' : 'bad'}>
                    <Arrow size={13} />
                    {pct(Math.abs(change))}
                  </b>{' '}
                  vs prior {s.previous.length} days
                </>
              ) : s.daily.length ? (
                fmt(s.daily.length) + ' active days'
              ) : (
                'Waiting for events'
              )}
            </small>
          </button>
        )
      })}
    </div>
  )
}

function Activity({ s }: { s: Summary }) {
  const [tab, select] = useState('Alerts')
  const data = s.hourly?.length ? s.hourly : s.daily
  const tick = (v: string) => (v.length > 10 ? v.slice(11) : date(v))
  const fields: Record<string, string[]> = {
    Alerts: ['review', 'high'],
    Volume: ['total'],
    Value: ['amount'],
  }
  const series: Record<string, [string, string]> = {
    high: ['High risk', '#fa7689'],
    review: ['For review', '#47d6c4'],
    total: ['Transactions', '#719fff'],
    amount: ['Total value', '#47d6c4'],
  }
  return (
    <section className="card chart">
      <div className="line">
        <h2>Transaction activity</h2>
        <div className="tabs push">
          {Object.keys(fields).map((k) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => select(k)}>
              {k}
            </button>
          ))}
        </div>
      </div>
      <div className="legend">
        {fields[tab].map((k) => (
          <span key={k}>
            <i style={{ background: series[k][1] }} />
            {series[k][0]}
          </span>
        ))}
      </div>
      {data.length ? (
        <ResponsiveContainer width="100%" height={193}>
          <AreaChart data={data} margin={{ left: -16, right: 26, top: 12, bottom: 0 }}>
            <defs>
              {fields[tab].map((k) => (
                <linearGradient key={k} id={k} x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor={series[k][1]} stopOpacity=".25" />
                  <stop offset="100%" stopColor={series[k][1]} stopOpacity=".008" />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
            <XAxis
              dataKey="day"
              tickFormatter={tick}
              minTickGap={24}
              axisLine={false}
              tickLine={false}
              tickMargin={10}
            />
            <YAxis
              axisLine={false}
              allowDecimals={false}
              tickLine={false}
              tickMargin={9}
              tickFormatter={(x) => (tab === 'Value' ? (x / 1e5).toFixed(1) + 'L' : String(x))}
            />
            <Tooltip
              labelFormatter={(v) => date(String(v)) + ' ' + String(v).slice(11)}
              formatter={(v: number) => (tab === 'Value' ? money(v) : fmt(v))}
              cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
              contentStyle={{
                background: 'var(--surface)',
                border: '1px solid var(--line)',
                borderRadius: 10,
                fontSize: 12,
              }}
            />
            {fields[tab].map((k) => (
              <Area
                type="monotone"
                key={k}
                name={series[k][0]}
                dataKey={k}
                isAnimationActive={false}
                stroke={series[k][1]}
                strokeWidth={2.3}
                fill={'url(#' + k + ')'}
                dot={data.length < 2}
                activeDot={{ r: 4 }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <Empty text="No activity in this stream yet" />
      )}
    </section>
  )
}

function Channels({ s, filter }: { s: Summary; filter: (q: string) => void }) {
  const [all, set] = useState(false)
  const field = all ? 'total' : 'flagged'
  const sum = s.channels.reduce((a, c) => a + c[field], 0)
  return (
    <section className="card chart">
      <div className="line">
        <h2>{all ? 'Payments' : 'Alerts'} by channel</h2>
        <select
          aria-label="Channel metric"
          className="push mini"
          value={field}
          onChange={(e) => set(e.target.value === 'total')}
        >
          <option value="flagged">Alerts</option>
          <option value="total">Volume</option>
        </select>
      </div>
      {sum ? (
        <div className="channels">
          <div className="donut">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={s.channels}
                  dataKey={field}
                  nameKey="channel"
                  paddingAngle={2.6}
                  startAngle={90}
                  endAngle={-270}
                  innerRadius="74%"
                  outerRadius="96%"
                  stroke="none"
                  cornerRadius={4}
                  isAnimationActive={false}
                >
                  {s.channels.map((c, i) => (
                    <Cell key={c.channel} fill={palette[i % 5]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div>
              <strong>{fmt(sum)}</strong>
              <small>{all ? 'Payments' : 'Alerts'}</small>
            </div>
          </div>
          <div className="channel-list">
            {s.channels.map((c, i) => (
              <button
                key={c.channel}
                onClick={() => filter(c.channel)}
                title={fmt(c[field]) + ' · View channel'}
              >
                <i style={{ background: palette[i % 5] }} />
                {c.channel}
                <b className="push">{pct(c[field] / sum)}</b>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <Empty text={all ? 'No transactions yet' : 'No alerts yet'} />
      )}
    </section>
  )
}

export function Rows({
  rows,
  open,
  showStatus = false,
}: {
  rows: Payment[]
  open: Open
  showStatus?: boolean
}) {
  if (!rows.length) return <Empty text="No matching transactions" />
  return (
    <div className="scroll">
      <table className="payments">
        <thead>
          <tr>
            <th>Transaction ID</th>
            <th>Customer</th>
            <th>Channel</th>
            <th>Amount</th>
            <th>Risk score</th>
            <th>Route</th>
            {showStatus && <th>Case</th>}
            <th>Time · IST</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const Icon = icons[t.channel] || CreditCard
            return (
              <tr key={t.id} onClick={() => open(t.id)}>
                <td>
                  <button className="id">{t.id}</button>
                </td>
                <td>{t.customer}</td>
                <td>
                  <span className="line">
                    <Icon size={15} />
                    {t.channel}
                  </span>
                </td>
                <td className="amount">{money(t.amount)}</td>
                <td>
                  <span className={'score ' + badge(t.route)}>
                    <span>
                      <i style={{ width: pct(t.probability) }} />
                    </span>
                    {pct(t.probability)}
                  </span>
                </td>
                <td>
                  <Risk route={t.route} />
                </td>
                {showStatus && <td className="case">{t.status}</td>}
                <td className="time">
                  {date(t.ts)} · {t.ts.slice(11, 16)}
                </td>
                <td>
                  <ChevronRight size={15} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

type OverviewProps = {
  s: Summary
  open: Open
  filter: (route: string, q?: string, status?: string) => void
}
export function Overview({ s, open, filter }: OverviewProps) {
  return (
    <>
      <Metrics s={s} onFilter={filter} />
      <div className="split">
        <Activity s={s} />
        <Channels s={s} filter={(q) => filter('All', q)} />
      </div>
      <section className="card table">
        <div className="line title">
          <h2>Recent alerts</h2>
          <button className="link push" onClick={() => filter('All', '', 'Flagged')}>
            View all alerts <ArrowRight size={15} />
          </button>
        </div>
        <Rows rows={s.alerts} open={open} />
      </section>
    </>
  )
}

type ListProps = {
  source: Source
  query: string
  route: string
  status: string
  days: number
  revision: number
  filter: (route: string, query: string, status: string) => void
  open: Open
  queue: boolean
}
export function Records({
  source,
  query,
  route,
  status,
  days,
  revision,
  filter,
  open,
  queue,
}: ListProps) {
  const [sort, sortBy] = useState('Newest'),
    [page, move] = useState(0)
  const [busy, setBusy] = useState(false),
    [error, fail] = useState('')
  const path =
    'transactions?' + new URLSearchParams({ source, q: query, route, status, days: String(days), sort })
  const { data, error: loadError } = useData<{ rows: Payment[]; total: number }>(
    path + '&offset=' + page * 14,
    revision,
  )
  async function download() {
    setBusy(true)
    try {
      const rows: Payment[] = []
      for (let i = 0; i < (data?.total || 0); i += 500)
        rows.push(...(await api(path + '&limit=500&offset=' + i)).rows)
      save('sentinelx-' + source + '.csv', Papa.unparse(rows, { escapeFormulae: true }))
    } catch (e) {
      fail(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card table">
      <div className="line title wrap">
        <h2>
          {queue ? 'Cases' : 'Payments'} <small>{data ? fmt(data.total) : '…'}</small>
        </h2>
        <div className="push" />
        <select
          aria-label="Risk filter"
          value={route}
          onChange={(e) => filter(e.target.value, query, status)}
        >
          {['All', 'High risk', 'Review', 'Routine'].map((r) => (
            <option value={r} key={r}>
              {r === 'All' ? 'All routes' : r}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => filter(route, query, e.target.value)}
        >
          {(queue ? ['Open', 'Closed'] : ['All', 'Flagged', 'Open', 'Closed']).map((r) => (
            <option key={r} value={r}>
              {r === 'All' ? 'Any status' : r}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => {
            sortBy(e.target.value)
            move(0)
          }}
        >
          {['Newest', 'Risk', 'Amount'].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <button disabled={busy || !data?.total} onClick={download}>
          <Download />
          {busy ? 'Saving…' : 'Export'}
        </button>
      </div>
      {(loadError || error) && <p className="bad">{loadError || error}</p>}
      {data && (
        <>
          <Rows rows={data.rows} open={open} showStatus />
          <div className="line title">
            <small>{fmt(data.total)} results</small>
            <button className="push" disabled={!page} onClick={() => move(page - 1)}>
              Previous
            </button>
            {page + 1} / {Math.max(1, Math.ceil(data.total / 14))}
            <button disabled={(page + 1) * 14 >= data.total} onClick={() => move(page + 1)}>
              Next
            </button>
          </div>
        </>
      )}
    </section>
  )
}
