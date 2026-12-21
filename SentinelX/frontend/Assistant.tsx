import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  Braces,
  ChartColumn,
  Check,
  Copy,
  Download,
  Fingerprint,
  LoaderCircle,
  MessageSquarePlus,
  ScanSearch,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api, date, save, Source, useData } from './api'
import './assistant.css'

type ChartSpec = {
  type: 'line' | 'bar' | 'pie'
  title: string
  unit: string
  points: { label: string; value: number }[]
}
export type Reply = {
  schema_version: string
  via: 'Gemini' | 'Local evidence'
  context: { source: Source; transaction_id?: string; start?: string; end?: string }
  answer: string
  evidence: Record<string, unknown>
  next_steps: string[]
  limitations: string[]
  chart?: ChartSpec
}
type Turn = { id: number; question: string; reply?: Reply; error?: string }
const prompts = [
  ['Review workload', 'How many payments are pending review?'],
  ['Model performance', 'How well did the model detect fraud in March?'],
  ['Compare channels', 'Which channel had the most alerts?'],
  ['Activity over time', 'How did daily payment volume change?'],
]
const casePrompts = [
  ['Risk drivers', 'Why did this transaction receive this risk score?'],
  ['Connections', 'What earlier payments are linked to this device and recipient?'],
  ['Spending history', 'How much does this customer usually spend?'],
  ['Compare risk drivers', 'Which factors raised or lowered the risk?'],
]
const sourceLabel = { history: 'CSV history', live: 'Kafka live', replay: 'March replay' }
const palette = ['#46cbbb', '#799ffd', '#b99af9', '#f9b762', '#fb8390', '#679cb6']
function Plot({ chart }: { chart: ChartSpec }) {
  const { type, points, unit } = chart
  const n = (v: number) =>
    new Intl.NumberFormat('en-IN', { maximumFractionDigits: unit === 'log odds' ? 4 : 2 }).format(v)
  const formatValue = (v: number) => (unit === 'INR' ? '₹' : '') + n(v) + (unit === '%' ? '%' : '')
  const tooltip = (
    <Tooltip
      cursor={{ fill: 'var(--hover)', stroke: 'var(--dim)' }}
      formatter={(v: number) => formatValue(v)}
      contentStyle={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 8,
        fontSize: 12,
      }}
      itemStyle={{ color: 'var(--text)' }}
    />
  )
  const axis = { tick: { fontSize: 11, fill: 'var(--muted)' }, axisLine: false, tickLine: false }
  const grid = <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 3" />
  const label = (s: string) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? date(s) : s)
  const wide = type === 'bar' && points.length <= 16
  const height = wide ? Math.max(147, points.length * 27 + 29) : 199
  const showValues = wide && unit !== 'log odds' && unit !== 'INR'
  return (
    <figure aria-label={chart.title} className="assistant-plot">
      <figcaption>
        {unit === 'log odds' ? 'What influenced the risk score' : chart.title}
        <small>{unit === 'log odds' ? 'SHAP · log odds' : unit}</small>
      </figcaption>
      <ResponsiveContainer width="100%" height={height}>
        {type === 'pie' ? (
          <PieChart>
            <Pie
              data={points}
              dataKey="value"
              nameKey="label"
              innerRadius="54%"
              outerRadius="92%"
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
            >
              {points.map((p, i) => (
                <Cell key={i} fill={palette[i % palette.length]} />
              ))}
            </Pie>
            {tooltip}
          </PieChart>
        ) : type === 'line' ? (
          <LineChart data={points} margin={{ left: 0, right: 21, top: 10, bottom: 0 }}>
            {grid}
            <XAxis {...axis} dataKey="label" minTickGap={18} tickFormatter={label} />
            <YAxis {...axis} width={59} allowDecimals={unit !== 'count'} tickFormatter={n} />
            {tooltip}
            <Line
              dataKey="value"
              name={unit}
              stroke="var(--green)"
              strokeWidth={2.4}
              dot={points.length <= 16}
              isAnimationActive={false}
            />
          </LineChart>
        ) : (
          <BarChart
            data={points}
            layout={wide ? 'vertical' : 'horizontal'}
            margin={{ top: 6, left: 3, right: showValues ? 56 : 24, bottom: 0 }}
          >
            {wide ? (
              <>
                <XAxis
                  {...axis}
                  minTickGap={22}
                  type="number"
                  allowDecimals={unit !== 'count'}
                  tickFormatter={n}
                />
                <YAxis
                  {...axis}
                  dataKey="label"
                  type="category"
                  width={unit === 'log odds' ? 126 : 100}
                  interval={0}
                  tickFormatter={(v: string) => (v.length > 19 ? v.slice(0, 17) + '…' : v)}
                />
              </>
            ) : (
              <>
                {grid}
                <XAxis {...axis} dataKey="label" minTickGap={16} tickFormatter={label} />
                <YAxis {...axis} allowDecimals={unit !== 'count'} tickFormatter={n} />
              </>
            )}
            {tooltip}
            <Bar dataKey="value" name={unit} radius={4} maxBarSize={21} isAnimationActive={false}>
              {showValues && (
                <LabelList
                  dataKey="value"
                  position="right"
                  offset={7}
                  formatter={formatValue}
                  fill="var(--soft)"
                  fontSize={11}
                />
              )}
              {points.map((p, i) => (
                <Cell
                  key={i}
                  fill={unit === 'log odds' && p.value > 0 ? 'var(--bad)' : 'var(--green)'}
                />
              ))}
            </Bar>
          </BarChart>
        )}
      </ResponsiveContainer>
      {type === 'pie' && (
        <div className="pie-list">
          {points.map((p, i) => (
            <span key={i}>
              <i style={{ background: palette[i % palette.length] }} />
              {p.label} · {formatValue(p.value)}
            </span>
          ))}
        </div>
      )}
    </figure>
  )
}

// Highlight JSON tokens as React text. Model output is never inserted as HTML.
function JsonView({ raw }: { raw: string }) {
  const tokens = raw.split(
    /("(?:\\.|[^"\\])*"\s*:?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/gi,
  )
  return (
    <pre className="assistant-json" tabIndex={0}>
      <code>
        {tokens.map((t, i) =>
          i % 2 ? (
            <span
              className={t.endsWith(':') ? 'json-key' : t.startsWith('"') ? 'json-str' : 'json-num'}
              key={i}
            >
              {t}
            </span>
          ) : (
            t
          ),
        )}
      </code>
    </pre>
  )
}

type Navigation = {
  go?: (page: number, reply?: Reply) => void
  open?: (id: string) => void
}

function Response({ reply, question, go, open }: Navigation & { reply: Reply; question: string }) {
  const { context, evidence, chart } = reply
  const hasData = Object.keys(evidence).length > 0
  const jsonOnly = hasData && /\b(json[ -]only|only json)\b/i.test(question)
  const [expanded, expand] = useState(
    /\bjson\b/i.test(question) && !/\b(no|without|skip|avoid|omit|not) (?:the )?json\b/i.test(question),
  )
  const [copy, setCopy] = useState('Copy JSON')
  const data = useRef<HTMLDivElement>(null)
  const raw = JSON.stringify(
    {
      ...context,
      data: evidence,
      ...(chart && { series: { title: chart.title, unit: chart.unit, points: chart.points } }),
    },
    null,
    2,
  )
  const period =
    context.start && context.end
      ? date(context.start) + ' – ' + date(context.end) + ' ' + context.end.slice(0, 4)
      : ''
  const target = context.transaction_id
  const destination =
    target && open
      ? { label: 'Open payment', action: () => open(target) }
      : !go
        ? null
        : 'precision' in evidence
          ? { label: 'Model insights', action: () => go(3) }
          : 'ks' in evidence
            ? { label: 'Open pipeline', action: () => go(4) }
            : /\b(review|reviews|pending|queue|backlog|cases)\b/i.test(question)
              ? { label: 'Review queue', action: () => go(2) }
              : { label: 'Transactions', action: () => go(1, reply) }
  async function copyJson() {
    try {
      await navigator.clipboard.writeText(raw)
      setCopy('Copied')
    } catch {
      setCopy('Select JSON below')
    }
    setTimeout(() => setCopy('Copy JSON'), 2200)
  }
  return (
    <div className="assistant-result">
      {!jsonOnly && (
        <>
          <div className="assistant-answer">
            <div className="answer-source line wrap">
              <Sparkles size={15} />
              {reply.via === 'Gemini' ? 'Gemini' : 'SentinelX'} · {sourceLabel[context.source]}
              {target && ' · ' + target}
              {period && ' · ' + period}
            </div>
            <p>{reply.answer}</p>
            {reply.next_steps.length > 0 && (
              <div className="answer-tips">
                {reply.next_steps.map((step, i) => (
                  <div key={i}>{step}</div>
                ))}
              </div>
            )}
          </div>
          {reply.limitations.length > 0 && (
            <div className="answer-note">{reply.limitations.join(' ')}</div>
          )}
        </>
      )}
      {(hasData || destination) && (
        <div ref={data} className="assistant-tools line wrap">
          {hasData &&
            (jsonOnly ? (
              <strong className="line">
                <Braces size={15} />
                JSON data
              </strong>
            ) : (
              <button
                type="button"
                className="plain data-toggle"
                aria-expanded={expanded}
                onClick={() => {
                  expand(!expanded)
                  if (!expanded)
                    requestAnimationFrame(() => data.current?.scrollIntoView({ block: 'nearest' }))
                }}
              >
                <Braces />
                {expanded ? 'Hide data' : 'View data (JSON)'}
                {expanded ? <ChevronUp /> : <ChevronDown />}
              </button>
            ))}
          {destination && !jsonOnly && (
            <button type="button" className="link push" onClick={destination.action}>
              {destination.label}
              <ArrowUpRight size={14} />
            </button>
          )}
          {hasData && (expanded || jsonOnly) && (
            <>
              <div className="line json-actions">
                <button type="button" className="plain" onClick={copyJson}>
                  {copy === 'Copied' ? <Check /> : <Copy />}
                  {copy}
                </button>
                <button
                  type="button"
                  className="plain"
                  aria-label="Download JSON"
                  onClick={() => save('sentinelx-' + (target || context.source) + '.json', raw)}
                >
                  <Download />
                  Download JSON
                </button>
              </div>
              <JsonView raw={raw} />
            </>
          )}
        </div>
      )}
      {chart && !jsonOnly && <Plot chart={chart} />}
    </div>
  )
}

export function Assistant({
  source,
  transaction,
  active = true,
  go,
  open,
}: Navigation & { source: Source; transaction?: string; active?: boolean }) {
  const sequence = useRef(0)
  const [draft, setDraft] = useState(''),
    [turns, setTurns] = useState<Turn[]>([]),
    [days, setDays] = useState(90)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const { data: status, error: statusError } = useData<{ configured: boolean; legacy?: boolean }>(
    'assistant/status',
  )
  const current = turns[turns.length - 1]
  const busy = !!current && !current.reply && !current.error
  const suggestions = transaction ? casePrompts : prompts
  useEffect(() => {
    const area = scroll.current
    if (area && area.lastElementChild)
      area.scrollTop = (area.lastElementChild as HTMLElement).offsetTop - 12
  }, [turns, active])
  if (!active) return null
  async function send(value: string) {
    const question = value.trim()
    if (!question || busy || !status) return
    const previous = turns.filter((turn) => turn.reply).at(-1)
    const prior = turns.slice(-19)
    const id = ++sequence.current
    setTurns([...prior, { id, question }])
    setDraft('')
    try {
      // A request for the data behind the previous answer should preserve that exact snapshot.
      const previousData =
        previous?.reply &&
        Object.keys(previous.reply.evidence).length > 0 &&
        /\bjson\b/i.test(question) &&
        !question
          .toLowerCase()
          .replace(
            /\b(please|and|can|you|could|would|only|in|json|show|me|give|send|download|as|format|this|that|it|the|data|numbers|those|details|for|exact|view|previous|answer|result|results|provide|output)\b|[\s.?!,]/g,
            '',
          )
      const reply = previousData
        ? previous!.reply!
        : status.legacy
          ? await (
              await import('./localAssistant')
            ).localAssistant(source, question, days, transaction, previous?.question)
          : await api<Reply>('assistant/chat', {
              message: question,
              key: transaction,
              source,
              days,
              previous_question: previous?.question,
            })
      setTurns([...prior, { id, question, reply }])
    } catch (e) {
      setTurns([
        ...prior,
        { id, question, error: e instanceof Error ? e.message : 'Unable to load evidence.' },
      ])
    }
    input.current?.focus({ preventScroll: true })
  }
  return (
    <section
      className={'assistant-panel' + (transaction ? ' embedded' : ' card')}
      aria-label="Assistant conversation"
    >
      <div className="assistant-top line wrap">
        <div className="line">
          <Sparkles size={17} className="good" />
          <strong>{transaction ? 'Payment assistant' : 'Ask SentinelX'}</strong>
        </div>
        <span className={'tag ' + (statusError ? 'warn' : 'good')}>
          <i />
          {statusError
            ? 'Unavailable'
            : !status
              ? 'Checking…'
              : status.configured
                ? 'Gemini configured'
                : 'Local evidence'}
        </span>
        {!transaction && (
          <select
            aria-label="Assistant period"
            className="mini"
            value={days}
            onChange={(e) => setDays(+e.target.value)}
            disabled={busy}
          >
            {[7, 14, 30, 90].map((n) => (
              <option value={n} key={n}>
                Last {n} days
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="plain push"
          disabled={busy || (!turns.length && !draft)}
          onClick={() => {
            setTurns([])
            setDraft('')
            input.current?.focus()
          }}
        >
          <MessageSquarePlus />
          New chat
        </button>
      </div>
      {turns.length === 0 ? (
        <div className="assistant-start">
          <div className="assistant-mark">
            <Sparkles />
          </div>
          <h2>{transaction ? 'Ask about ' + transaction : 'What would you like to investigate?'}</h2>
          <p>
            {transaction
              ? 'Check risk drivers, earlier payments and connected accounts.'
              : 'Choose a question below or type your own. Include a payment ID to investigate a specific transaction.'}
          </p>
          <div className="assistant-grid">
            {suggestions.map(([label, question], i) => {
              const Icon = [ScanSearch, Fingerprint, ChartColumn, ChartColumn][i]
              return (
                <button type="button" key={label} disabled={!status} onClick={() => send(question)}>
                  <span className="line">
                    <Icon />
                    {label}
                    <ArrowUpRight className="push" />
                  </span>
                  <span>{question}</span>
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="assistant-log" ref={scroll} aria-label="Conversation" role="log">
          {turns.map((turn) => (
            <div key={turn.id} className="assistant-turn">
              <div className="assistant-human">{turn.question}</div>
              {turn.reply ? (
                <Response reply={turn.reply} question={turn.question} go={go} open={open} />
              ) : turn.error ? (
                <div className="notice bad line wrap" role="alert">
                  {turn.error}
                  <button onClick={() => setDraft(turn.question)}>Edit question</button>
                </div>
              ) : (
                <div className="line muted">
                  <LoaderCircle className="spin" size={16} />
                  Checking the evidence…
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <form
        className="assistant-compose"
        onSubmit={(e) => {
          e.preventDefault()
          send(draft)
        }}
      >
        <div className="assistant-entry line">
          <textarea
            aria-label="Ask the assistant"
            rows={draft.includes('\n') || draft.length > 75 ? 3 : 1}
            placeholder={
              transaction
                ? 'Ask about this payment…'
                : turns.length
                  ? 'Ask a follow-up question…'
                  : 'Ask about payments, alerts or a transaction ID…'
            }
            value={draft}
            maxLength={1200}
            ref={input}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send(draft)
              }
            }}
          />
          <div className="line">
            {draft.length > 1000 && <small>{draft.length} / 1200</small>}
            <button
              className="primary"
              disabled={busy || !status || !draft.trim()}
              aria-label="Send question"
              title="Send question"
            >
              <ArrowUp />
            </button>
          </div>
        </div>
        <small>
          {status?.configured
            ? 'Gemini receives a redacted question and selected evidence. Omit private information.'
            : 'Enter to send · Shift + Enter for a new line'}
        </small>
      </form>
    </section>
  )
}
