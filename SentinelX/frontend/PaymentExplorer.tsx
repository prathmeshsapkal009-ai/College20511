import { useEffect, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { pct, type Payment, type Source, useData } from './api'

type Props = {
  source: Source
  label: string
  initial?: string
  revision: number
  action?: ReactNode
  children: (id: string) => ReactNode
}

export function PaymentExplorer({ source, label, initial, revision, action, children }: Props) {
  const [id, choose] = useState(initial || '')
  const { data, error } = useData<{ rows: Payment[] }>(
    'transactions?source=' + source + '&limit=10&sort=Risk',
    revision,
  )
  const active = id || data?.rows[0]?.id
  // Keep the current investigation open when a higher-risk payment arrives.
  useEffect(() => {
    if (!id && active) choose(active)
  }, [id, active])
  return (
    <>
      <form
        className="entity-search line wrap"
        onSubmit={(e) => {
          e.preventDefault()
          const value = String(new FormData(e.currentTarget).get('payment') || '').trim()
          if (value) {
            choose(value)
            e.currentTarget.reset()
          }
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
          aria-label={label + ' payment ID'}
          name="payment"
          placeholder="Enter payment ID"
          pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{0,63}"
          maxLength={64}
          required
        />
        <button className="primary">
          <Search />
          Find payment
        </button>
        {action}
      </form>
      {active ? (
        children(active)
      ) : (
        <p>{error || (data ? 'No payments in this source yet.' : 'Loading payments…')}</p>
      )}
    </>
  )
}
