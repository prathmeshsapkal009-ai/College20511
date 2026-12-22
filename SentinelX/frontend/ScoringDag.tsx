import { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BrainCircuit,
  Database,
  GitFork,
  History,
  ListChecks,
  Network,
  ScanSearch,
} from 'lucide-react'
import { fmt, Health, pct } from './api'
import './dag.css'

type Stage = Health['stream']['stages'][number]
type Position = { x: number; y: number }

// Derive layers from the same parent lists used by the scoring worker. This also
// supports older workers that publish dependencies without timings.
function layers(stages: Stage[]) {
  const done = new Set<string>()
  const result: Stage[][] = []
  if (new Set(stages.map((s) => s.name)).size !== stages.length) return []
  while (done.size < stages.length) {
    const ready = stages.filter((s) => !done.has(s.name) && s.parents.every((name) => done.has(name)))
    if (!ready.length) return []
    result.push(ready)
    ready.forEach((s) => done.add(s.name))
  }
  return result
}

function layout(levels: Stage[][], width: number) {
  const span = Math.max(...levels.map((l) => l.length))
  const vertical = width < levels.length * 140
  const gutter = vertical ? 12 : 20
  const w = vertical
    ? Math.min(188, (width - 16 - gutter * (span - 1)) / span)
    : Math.min(164, (width - 32 - 38 * (levels.length - 1)) / levels.length)
  const h = vertical ? 76 : 94
  const gap = vertical
    ? 34
    : Math.min(88, (width - 32 - levels.length * w) / Math.max(1, levels.length - 1))
  const height =
    (vertical ? levels.length * h + (levels.length - 1) * gap : span * h + (span - 1) * gutter) + 36
  const positions = new Map<string, Position>()
  levels.forEach((group, i) =>
    group.forEach((s, j) => {
      const depth = i - (levels.length - 1) / 2
      const offset = j - (group.length - 1) / 2
      positions.set(s.name, {
        x: width / 2 + (vertical ? offset * (w + gutter) : depth * (w + gap)),
        y: height / 2 + (vertical ? depth * (h + gap) : offset * (h + gutter)),
      })
    }),
  )
  const nodes = levels.flat()
  // Give each incoming and outgoing edge a distinct port at a fork or join.
  function port(names: string[], target: string) {
    return (
      (names.indexOf(target) - (names.length - 1) / 2) * Math.min(30, (vertical ? w : h) / names.length)
    )
  }
  function path(from: string, to: string) {
    const a = positions.get(from)!,
      b = positions.get(to)!
    const start = port(
      nodes.filter((n) => n.parents.includes(from)).map((n) => n.name),
      to,
    )
    const end = port(nodes.find((n) => n.name === to)!.parents, from)
    if (vertical) {
      const ax = a.x + start,
        bx = b.x + end,
        mid = (a.y + b.y) / 2
      return ['M', ax, a.y + h / 2, 'C', ax, mid, bx, mid, bx, b.y - h / 2 - 3].join(' ')
    }
    const ay = a.y + start,
      by = b.y + end,
      mid = (a.x + b.x) / 2
    return ['M', a.x + w / 2, ay, 'C', mid, ay, mid, by, b.x - w / 2 - 3, by].join(' ')
  }
  return { positions, path, height, w, h }
}

export function ScoringDag({ health }: { health: Health }) {
  const { stages } = health.stream
  const [selection, select] = useState('XGBoost')
  const [width, setWidth] = useState(0)
  const wrapper = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = wrapper.current
    if (!element) return
    const resize = () => setWidth(element.clientWidth)
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    return () => observer.disconnect()
  }, [])
  const levels = layers(stages)
  const selected = stages.find((s) => s.name === selection) || stages[0]
  const children = stages.filter((s) => s.parents.includes(selected?.name))
  const info: Record<string, [typeof Network, string]> = {
    Validate: [
      ListChecks,
      'Checks the payment fields and transaction ID. Identical deliveries stop here so the payment is scored only once.',
    ],
    History: [
      History,
      'Builds features from earlier payments in this stream. Payments that arrive out of order are rejected.',
    ],
    XGBoost: [
      BrainCircuit,
      'Estimates the chance of fraud from the payment and its history. The score feeds routing and the Tree SHAP explanation.',
    ],
    'Isolation Forest': [ScanSearch, 'Measures unusual behavior against legitimate January payments. A score above the validation cutoff triggers review.'],
    NetworkX: [Network, 'Checks seven days of prior links. A shared mobile handset or three other senders to an individual recipient triggers review.'],
    Route: [
      GitFork,
      'Sends scores from ' +
        pct(health.floor) +
        ' to below ' +
        pct(health.high) +
        ' for review. Scores of ' +
        pct(health.high) +
        ' or more are high risk. An anomaly or network trigger also opens a review.',
    ],
    'Tree SHAP': [
      ScanSearch,
      'Identifies which factors raised or lowered the score. The four strongest contributions accompany the scored event.',
    ],
    Persist: [
      Database,
      'Waits for both routing and the explanation, then saves the payment and queues Kafka events together. Only flagged payments generate review events.',
    ],
  }
  const graph = levels.length && width ? layout(levels, width) : null
  function links(label: string, names: string[], fallback: string) {
    return (
      <div className="dag-links line wrap">
        <small>{label}</small>
        {names.length ? (
          names.map((n) => (
            <button type="button" key={n} onClick={() => select(n)}>
              {n}
              <ArrowRight />
            </button>
          ))
        ) : (
          <span>{fallback}</span>
        )}
      </div>
    )
  }
  return (
    <>
      <div
        className="dag"
        ref={wrapper}
        role="group"
        aria-label="Scoring dependencies"
        style={{ height: graph?.height }}
      >
        {!levels.length && (
          <p role="alert">The scoring graph is unavailable. Check the stage dependencies.</p>
        )}
        {graph && (
          <>
            <svg width={width} height={graph.height} aria-hidden="true">
              <defs>
                {['normal', 'active'].map((kind) => (
                  <marker
                    key={kind}
                    id={'dag-' + kind}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto"
                  >
                    <path
                      d="M0 0 L10 5 L0 10 Z"
                      fill={kind === 'active' ? 'var(--green)' : 'var(--muted)'}
                    />
                  </marker>
                ))}
              </defs>
              {stages.flatMap((stage) =>
                stage.parents.map((parent) => {
                  const active = parent === selected.name || stage.name === selected.name
                  return (
                    <path
                      key={parent + '-' + stage.name}
                      data-edge={parent + '->' + stage.name}
                      d={graph.path(parent, stage.name)}
                      fill="none"
                      stroke={active ? 'var(--green)' : 'var(--muted)'}
                      strokeWidth={active ? 2 : 1.6}
                      markerEnd={'url(#dag-' + (active ? 'active' : 'normal') + ')'}
                    />
                  )
                }),
              )}
            </svg>
            {levels.flat().map((stage) => {
              const Icon = info[stage.name]?.[0] || Network
              const at = graph.positions.get(stage.name)!
              const failed = stage.last_result === 'failed'
              return (
                <button
                  type="button"
                  key={stage.name}
                  className="step"
                  aria-pressed={stage.name === selected.name}
                  style={{
                    left: at.x - graph.w / 2,
                    top: at.y - graph.h / 2,
                    width: graph.w,
                    height: graph.h,
                  }}
                  onClick={() => select(stage.name)}
                >
                  <span className="step-name">
                    <Icon />
                    {stage.name}
                  </span>
                  <small>{fmt(stage.count)} passed</small>
                  <small className={stage.failed ? 'bad' : undefined}>
                    {fmt(stage.failed)} failed{failed ? ' · last run' : ''}
                  </small>
                </button>
              )
            })}
          </>
        )}
      </div>
      {graph && (
        <div className="dag-details" aria-label="Stage details">
          <div className="line wrap">
            <strong>{selected.name}</strong>
            {selected.last_result && (
              <small
                className={
                  'tag ' +
                  (selected.last_result === 'failed'
                    ? 'bad'
                    : selected.last_result === 'ok'
                      ? 'good'
                      : '')
                }
              >
                {
                  {
                    ok: 'Last run passed',
                    waiting: 'Waiting for events',
                    failed: 'Last run failed',
                    skipped: 'Last run skipped',
                  }[selected.last_result]
                }
              </small>
            )}
            {selected.last_ms != null && <small>{selected.last_ms} ms</small>}
            {selected.skipped != null && <small>{fmt(selected.skipped)} skipped</small>}
          </div>
          <p>{info[selected.name]?.[1] || 'Select a dependency to explore this stage.'}</p>
          <div className="dag-neighbors line wrap">
            {links('Inputs', selected.parents, 'Kafka input')}
            {links(
              'Outputs',
              children.map((c) => c.name),
              'Kafka outbox',
            )}
          </div>
        </div>
      )}
    </>
  )
}
