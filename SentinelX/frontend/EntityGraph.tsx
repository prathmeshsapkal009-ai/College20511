import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowUpRight, Minus, Plus, Scan, Search } from 'lucide-react'
import { fmt, money, pct, type Payment, type Source, useData } from './api'
import './entities.css'

const colors = {
  account: '#38bdf8',
  device: '#ad94ff',
  recipient: '#ffc131',
  customer: '#29d3bd',
  flagged: '#f43f60',
  routine: '#11b98b',
}
type Kind = 'account' | 'customer' | 'device' | 'recipient'
type Node = {
  id: string
  name: string
  level: number
  kind: Kind | 'payment'
  payment?: Payment
  total: number
  flagged: number
  customers: number
}
type Graph = {
  nodes: Node[]
  edges: { from: string; to: string }[]
  total: number
  flagged: number
  shown: number
  customers: number
}
type Point = { x: number; y: number }
type Props = { source: Source; id: string; open: (id: string) => void }
const kinds: Kind[] = ['account', 'device', 'recipient', 'customer']
const label = (k: string) => k[0].toUpperCase() + k.slice(1)
function color(n: Node) {
  return n.kind === 'payment'
    ? colors[n.payment?.route === 'Routine' ? 'routine' : 'flagged']
    : colors[n.kind]
}

// Assign the sample to non-overlapping slots near its connected entities.
function arrange(graph: Graph) {
  const positions: Record<string, Point> = {
    root: { x: 380, y: 232 },
    account: { x: 245, y: 281 },
    customer: { x: 259, y: 159 },
    device: { x: 491, y: 148 },
    recipient: { x: 517, y: 287 },
  }
  const slots = [
    [70, 135],
    [151, 79],
    [252, 55],
    [369, 88],
    [492, 44],
    [595, 92],
    [685, 149],
    [118, 218],
    [641, 226],
    [65, 305],
    [155, 363],
    [263, 403],
    [376, 352],
    [489, 409],
    [605, 363],
    [693, 300],
    [382, 432],
    [378, 26],
  ].map(([x, y]) => ({ x, y }))
  for (const n of graph.nodes.filter((n) => n.level > 1)) {
    const parents = graph.edges.filter((e) => e.to === n.id).map((e) => positions[e.from])
    const cost = (p: Point) => parents.reduce((v, a) => v + Math.hypot(p.x - a.x, p.y - a.y), 0)
    slots.sort((a, b) => cost(a) - cost(b))
    positions[n.id] = slots.shift() || { x: 380, y: 230 }
  }
  return positions
}
const initial = { x: 0, y: 0, k: 1 }
function Canvas({
  graph,
  selected,
  select,
}: {
  graph: Graph
  selected: string
  select: (id: string) => void
}) {
  const canvas = useRef<SVGSVGElement>(null)
  const [points, move] = useState(() => arrange(graph))
  const [view, setView] = useState(initial)
  const drag = useRef<{ node?: string; start: Point; origin: Point; pointer: number } | null>(null)
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const neighbors = new Set([selected])
  for (const edge of graph.edges) {
    if (edge.from === selected) neighbors.add(edge.to)
    if (edge.to === selected) neighbors.add(edge.from)
  }
  function local(x: number, y: number) {
    const matrix = canvas.current!.getScreenCTM()!
    return new DOMPoint(x, y).matrixTransform(matrix.inverse())
  }
  function zoom(factor: number, at = { x: 380, y: 239 }) {
    setView((v) => {
      const k = Math.max(0.55, Math.min(4, v.k * factor))
      return { k, x: at.x - ((at.x - v.x) * k) / v.k, y: at.y - ((at.y - v.y) * k) / v.k }
    })
  }
  useEffect(() => {
    const svg = canvas.current!
    function wheel(e: WheelEvent) {
      e.preventDefault()
      zoom(e.deltaY < 0 ? 1.14 : 1 / 1.14, local(e.clientX, e.clientY))
    }
    svg.addEventListener('wheel', wheel, { passive: false })
    return () => svg.removeEventListener('wheel', wheel)
  }, [])
  function begin(e: ReactPointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button !== 0) return
    const node = (e.target as Element).closest('[data-node]')?.getAttribute('data-node') || undefined
    if (node) select(node)
    drag.current = {
      node,
      start: local(e.clientX, e.clientY),
      origin: node ? points[node] : view,
      pointer: e.pointerId,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function motion(e: ReactPointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const cursor = local(e.clientX, e.clientY)
    const dx = cursor.x - d.start.x,
      dy = cursor.y - d.start.y
    if (d.node)
      move((prev) => ({
        ...prev,
        [d.node!]: { x: d.origin.x + dx / view.k, y: d.origin.y + dy / view.k },
      }))
    else setView((v) => ({ ...v, x: d.origin.x + dx, y: d.origin.y + dy }))
  }
  return (
    <div className="network-canvas">
      <div className="network-tools">
        <button aria-label="Zoom in" onClick={() => zoom(1.25)}>
          <Plus />
        </button>
        <button aria-label="Zoom out" onClick={() => zoom(0.8)}>
          <Minus />
        </button>
        <button
          aria-label="Reset graph"
          title="Reset graph"
          onClick={() => {
            move(arrange(graph))
            setView(initial)
            select('root')
          }}
        >
          <Scan />
        </button>
      </div>
      <svg
        className="network-svg"
        ref={canvas}
        role="group"
        aria-label="Connected payment network"
        viewBox="0 0 760 480"
        onPointerDown={begin}
        onPointerMove={motion}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={() => (drag.current = null)}
      >
        <g transform={'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')'}>
          {[...graph.edges]
            .sort(
              (a, b) =>
                Number([a.from, a.to].includes(selected)) - Number([b.from, b.to].includes(selected)),
            )
            .map((edge) => {
              const a = points[edge.from],
                b = points[edge.to]
              const bright = edge.from === selected || edge.to === selected
              const entity = byId.get(byId.get(edge.from)!.kind === 'payment' ? edge.to : edge.from)!
              return (
                <line
                  key={edge.from + '-' + edge.to}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={color(entity)}
                  strokeWidth={bright ? 3.8 : 1.6}
                  opacity={bright ? 1 : 0.24}
                />
              )
            })}
          {[...graph.nodes]
            .sort((a, b) => Number(a.id === selected) - Number(b.id === selected))
            .map((n) => {
              const active = n.id === selected,
                near = neighbors.has(n.id),
                p = points[n.id]
              const title = n.kind === 'payment' ? n.name.replace(/^TX/, '#') : n.name
              return (
                <g
                  key={n.id}
                  role="button"
                  aria-label={label(n.kind) + ' ' + n.name}
                  aria-pressed={active}
                  transform={'translate(' + p.x + ' ' + p.y + ')'}
                  data-node={n.id}
                  tabIndex={0}
                  className={'network-node' + (near ? ' focus-node' : '')}
                  onClick={() => select(n.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      select(n.id)
                    }
                  }}
                >
                  <title>
                    {n.name} ·{' '}
                    {n.payment ? n.payment.route + ' · ' + money(n.payment.amount) : label(n.kind)}
                  </title>
                  <circle r="24" fill="transparent" />
                  {n.kind === 'payment' ? (
                    <circle
                      r={active ? 20 : 16}
                      fill={color(n)}
                      stroke={active ? 'white' : '#080e20'}
                      strokeWidth={active ? 4 : 1.5}
                    />
                  ) : (
                    <rect
                      x="-13"
                      y="-13"
                      width="26"
                      height="26"
                      rx="5"
                      fill={color(n)}
                      stroke={active ? 'white' : '#080e20'}
                      strokeWidth={active ? 3 : 1.5}
                    />
                  )}
                  <text y={active ? 40 : 33} textAnchor="middle">
                    {title.length > 14 ? title.slice(0, 6) + '…' + title.slice(-5) : title}
                  </text>
                </g>
              )
            })}
        </g>
      </svg>
      <div className="network-legend">
        {(['flagged', 'routine', ...kinds] as const).map((k) => (
          <span key={k}>
            <i
              style={{
                background: colors[k],
                borderRadius: k === 'flagged' || k === 'routine' ? '50%' : 3,
              }}
            />
            {label(k)}
          </span>
        ))}
      </div>
      <div className="network-help">Drag to move · Scroll to zoom · Select a node to inspect</div>
    </div>
  )
}

function Explorer({ graph, open }: { graph: Graph; open: (id: string) => void }) {
  const [selected, select] = useState('root')
  const n = graph.nodes.find((n) => n.id === selected)!
  const root = graph.nodes[0]
  const payment = n.payment
  const links = new Set(
    graph.edges.flatMap((e) => (e.from === selected ? [e.to] : e.to === selected ? [e.from] : [])),
  )
  const related = graph.nodes.filter((node) => node.level === 2 && links.has(node.id))
  return (
    <section className="entity-shell">
      <div className="entity-heading">
        <div>
          <h2>
            Connected Entity Graph <span>(NetworkX)</span>
          </h2>
          <p>
            {root.name} · Showing {graph.shown} of {fmt(graph.total)} linked earlier payments
          </p>
        </div>
        <b className={graph.flagged ? 'has-alerts' : ''}>
          {fmt(graph.flagged)} linked {graph.flagged === 1 ? 'alert' : 'alerts'}
        </b>
      </div>
      <div className="entity-body">
        <Canvas graph={graph} selected={selected} select={select} />
        <section className="node-details" aria-label="Node forensics">
          <span className="node-eyebrow">Node forensics</span>
          <h3>{n.name}</h3>
          {payment ? (
            <>
              <div className="node-summary">
                <strong>{money(payment.amount)}</strong>
                <span>
                  {pct(payment.probability, 2)} risk · {payment.route}
                </span>
              </div>
              <dl>
                {kinds.map((kind) => {
                  const match = graph.nodes.find(
                    (node) => node.kind === kind && node.name === payment[kind],
                  )
                  return (
                    <div key={kind}>
                      <dt>{label(kind)}</dt>
                      <dd>
                        {match ? (
                          <button onClick={() => select(match.id)}>
                            {payment[kind]}
                            <ArrowUpRight />
                          </button>
                        ) : (
                          payment[kind]
                        )}
                      </dd>
                    </div>
                  )
                })}
                <div>
                  <dt>{n.level === 0 ? 'Network exposure' : 'Shared with ' + root.name}</dt>
                  <dd>
                    {n.level === 0
                      ? fmt(graph.flagged) + ' flagged · ' + fmt(graph.customers) + ' earlier customers'
                      : kinds
                          .filter((k) => payment[k] === root.payment![k])
                          .map(label)
                          .join(', ')}
                  </dd>
                </div>
              </dl>
              <button className="inspect-payment" onClick={() => open(payment.id)}>
                Inspect payment
                <ArrowUpRight />
              </button>
            </>
          ) : (
            <>
              <dl>
                <div>
                  <dt>Entity type</dt>
                  <dd>{label(n.kind)}</dd>
                </div>
                <div>
                  <dt>{n.level === 1 ? 'Earlier payments' : 'Payments in this sample'}</dt>
                  <dd>
                    {fmt(n.total)} total · {fmt(n.flagged)} flagged
                  </dd>
                </div>
                <div>
                  <dt>Distinct customers</dt>
                  <dd>{fmt(n.customers)}</dd>
                </div>
              </dl>
              <strong>Visible payments</strong>
              <div className="node-payments">
                {related.map((tx) => (
                  <button key={tx.id} onClick={() => select(tx.id)}>
                    {tx.name}
                    <b>{pct(tx.payment!.probability)} risk</b>
                  </button>
                ))}
                {!related.length && <p>No earlier payments on this link.</p>}
              </div>
              <button className="inspect-payment" onClick={() => select('root')}>
                Back to {root.name}
              </button>
            </>
          )}
        </section>
      </div>
      <p className="graph-note">
        Shared identifiers can be legitimate. A linked alert is a model prediction and requires review.
      </p>
    </section>
  )
}
export function EntityGraph({ id, source, open }: Props) {
  const { data, error } = useData<Graph>(
    'investigate/' + encodeURIComponent(id) + '/entities?source=' + source,
  )
  if (!data) return <p role="status">{error || 'Loading payment connections…'}</p>
  return <Explorer key={source + id} graph={data} open={open} />
}

export function GraphPage({
  source,
  open,
  go,
  initial,
}: {
  source: Source
  initial?: string
  open: Props['open']
  go: () => void
}) {
  const [id, choose] = useState(initial || '')
  const { data, error } = useData<{ rows: Payment[] }>(
    'transactions?source=' + source + '&limit=10&sort=Risk',
  )
  const active = id || initial || data?.rows[0]?.id
  return (
    <>
      <form
        className="entity-search line wrap"
        onSubmit={(e) => {
          e.preventDefault()
          const value = String(new FormData(e.currentTarget).get('payment') || '').trim()
          if (value) choose(value)
        }}
      >
        <select
          aria-label="Choose a payment"
          value={active || ''}
          onChange={(e) => choose(e.target.value)}
        >
          {active && !data?.rows.some((t) => t.id === active) && (
            <option value={active}>{active}</option>
          )}
          {data?.rows.map((t) => (
            <option value={t.id} key={t.id}>
              {t.id} · {pct(t.probability)} risk
            </option>
          ))}
        </select>
        <input
          aria-label="Graph payment ID"
          name="payment"
          placeholder="Enter payment ID"
          maxLength={64}
          required
        />
        <button className="primary">
          <Search />
          Find payment
        </button>
        <button type="button" className="push" onClick={go}>
          Scoring DAG <ArrowUpRight />
        </button>
      </form>
      {active ? (
        <EntityGraph source={source} id={active} open={open} />
      ) : (
        <p>{error || (data ? 'No payments in this source yet.' : 'Loading payments…')}</p>
      )}
    </>
  )
}
