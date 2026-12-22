import { useEffect, useState } from 'react'

export type Source = 'history' | 'live' | 'replay'
export type Payment = {
  id: string
  ts: string
  customer: string
  account: string
  recipient: string
  device: string
  amount: number
  channel: string
  category: string
  probability: number
  route: 'High risk' | 'Review' | 'Routine'
  status: string
  model: string
}
export type Day = {
  day: string
  total: number
  amount: number
  high: number
  review: number
  flagged: number
  pending: number
}
export type ReviewNotice = { id: string; source: Source; route: string }
export type Health = {
  database?: 'PostgreSQL' | 'SQLite'
  latest: Partial<Record<Source, ReviewNotice>>
  drift: Record<Source, Summary['drift']>
  model: string
  revision: number
  floor: number
  high: number
  stream: {
    enabled: boolean
    ready: boolean
    playing: boolean
    cursor: number
    rate: number
    total: number
    latency: number | null
    stages: {
      name: string
      parents: string[]
      count: number
      failed: number
      skipped?: number
      last_ms?: number | null
      last_result?: 'ok' | 'waiting' | 'failed' | 'skipped'
    }[]
  }
}
export type Summary = {
  start: string
  end: string
  channels: { channel: string; total: number; flagged: number }[]
  totals: { total: number; pending: number; first: string; last: string }
  alerts: Payment[]
  daily: Day[]
  hourly: Day[]
  previous: Day[]
  revision: number
  drift: {
    reference: number
    current: number
    mean_reference: number
    mean: number | null
    ks: number | null
    p: number | null
  }
}
export type Evidence = Payment & {
  signals?: { triggers: string[]; anomaly_score: number; anomaly_threshold: number;
    network: { phone_users: number; other_senders: number; common_customers: number } } | null
  payment: { device_type: string; home_city: string; transaction_city: string; payment_type: string }
  explanation: {
    base: number
    factors: { feature: string; value: number; impact: number }[]
    probability: number
  } | null
  notes: { owner: string; outcome: string; remarks: string; at: string }[]
}
export type Link = {
  kind: string
  name: string
  rows: Payment[]
  customers: number
  total: number
  flagged: number
}

export const endpoint = import.meta.env.VITE_API_URL || ''
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(
    endpoint + '/api/' + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  )
  if (path === 'assistant/status' && res.status === 404) {
    return { configured: false, legacy: true } as T
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const detail = err.detail
    throw Error(
      typeof detail === 'string'
        ? detail
        : detail?.[0]?.loc?.join(' · ') +
            ' ' +
            (detail?.[0]?.msg || 'Check your input or API connection.'),
    )
  }
  return res.json()
}
export function useData<T>(path: string, version = 0) {
  const [result, set] = useState<{ key: string; data?: T; error?: string }>({ key: '' })
  useEffect(() => {
    let active = true
    api<T>(path)
      .then((data) => {
        if (active) set({ key: path, data })
      })
      .catch((err) => {
        if (active) set({ key: path, error: err.message })
      })
    return () => {
      active = false
    }
  }, [path, version])
  return result.key === path ? result : { key: path }
}
export const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
export const pct = (n: number, d = 1) => (100 * n).toFixed(d) + '%'
export const money = (n: number) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const compact = (n: number) =>
  n >= 1e7 ? '₹' + (n / 1e7).toFixed(2) + ' Cr' : n >= 1e5 ? '₹' + (n / 1e5).toFixed(2) + ' L' : money(n)
export const date = (ts: string) =>
  ts
    ? new Date(ts.substring(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
      })
    : '—'
export const save = (name: string, str: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([str]))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
