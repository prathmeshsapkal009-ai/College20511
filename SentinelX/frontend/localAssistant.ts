// Compatibility with the first streaming API, which exposes only read-only analytics here.
// Loaded on demand only when the new /assistant/status endpoint is missing.
import { api, date, Evidence, fmt, Link, money, pct, Source, Summary } from './api'
import type { Reply } from './Assistant'

type Pair = [string, number]
export async function localAssistant(
  source: Source,
  question: string,
  days: number,
  transaction?: string,
  previous?: string,
): Promise<Reply> {
  const input = question.toLowerCase().replace(/\s+/g, ' ')
  const explicit = /\b(charts?|graphs?|plots?|visuali[sz](?:e|ations?)|diagrams?|donut)\b/.test(input)
  const followUp =
    /\b(that|it|these|those|same|instead|above)\b/.test(input) ||
    (explicit &&
      !/\b(payments?|transactions?|fraud\w*|alerts?|cases?|reviews?|risk|volume|shap|drift|amounts?|spending|customers?|tx\d+)\b/.test(
        input,
      ))
  const text = (previous && followUp ? previous.toLowerCase() + ' ' + input : input).replace(
    /\bby month\b/g,
    'monthly',
  )
  const hideGraph =
    /\b(no|without|never|avoid|skip|not|don['’]?t|omit|explain|describe|interpret|from the)\b.{0,42}\b(graphs?|charts?|plots?|visuals?|visuali[sz]\w*)\b|\b(json|text|data|numbers)[ -]only|only (json|text)|(?:graphs?|charts?) (?:are |is )?(?:not|available|optional|unnecessary)|\b(?:what|which) (?:graphs?|charts?)\b/.test(
      input,
    )
  const auto =
    (Boolean(transaction || /\btx\d{5,20}\b/.test(text)) && /spend|usual/.test(text)) ||
    /\b(channels?|trends?|over time|daily|monthly|by month|per day|each day|by day|history|prior payments|previous payments|usually|connections?|linked|recipients?|drivers?|factors?|shap|contributions?|model performance|how well did the model|precision|recall|drift|legitimate|genuine|routes?|risk (level|distribution|mix|breakdown))\b/.test(
      text,
    )
  const reply: Reply = {
    schema_version: 'sentinelx.cdm.v1',
    via: 'Local evidence',
    context: { source },
    answer: '',
    evidence: {},
    next_steps: [],
    limitations: [],
  }
  function series(title: string, unit: string, values: Pair[], defaultType: 'bar' | 'line' = 'bar') {
    if (!values.length) return
    if (hideGraph || (!explicit && (!auto || values.length < 2))) {
      if (/\b(by|breakdown|daily|channels?|trends?|monthly|over time|routes?)\b/.test(text))
        reply.evidence.breakdown = Object.fromEntries(values)
      return
    }
    const type =
      /\b(pie|donut)\b/.test(input) && !['%', 'log odds'].includes(unit) && values.some((x) => x[1] > 0)
        ? 'pie'
        : /\bbar\b/.test(input)
          ? 'bar'
          : /\bline\b/.test(input)
            ? 'line'
            : defaultType
    reply.chart = {
      title,
      type,
      unit,
      points: values.map(([label, value]) => ({ label, value: +value.toFixed(5) })),
    }
  }
  const id = text
    .match(/\btx\d{5,20}\b/gi)
    ?.at(-1)
    ?.toUpperCase()
  if (id && transaction && id !== transaction.toUpperCase())
    throw Error('Open the requested transaction first.')
  const key = transaction || id
  if (/drift/.test(text)) {
    const d = await api<Summary['drift']>('drift?source=' + source)
    reply.answer =
      d.ks === null
        ? 'At least 30 payments are required.'
        : 'Recent payments averaged ' +
          money(d.mean!) +
          ', compared with ' +
          money(d.mean_reference) +
          ' in February. ' +
          (d.ks > 0.15
            ? 'The change in payment amounts is large enough to review.'
            : 'The change in payment amounts is below the review threshold.')
    reply.evidence = d
    if (d.mean !== null && d.ks !== null)
      series('Mean payment amount', 'INR', [
        ['February', d.mean_reference],
        ['Recent', d.mean],
      ])
  } else if (
    /precision|recall|model performance|how well did the model|f1|accuracy|false (?:positives?|negatives?)/.test(
      text,
    )
  ) {
    const { combined: s } = (await api('models/metrics')).test
    reply.context = { source: 'history', start: '2025-03-01', end: '2025-03-31' }
    reply.answer =
      'In the March test, the model caught ' +
      fmt(s.tp) +
      ' of ' +
      fmt(s.tp + s.fn) +
      ' fraudulent payments (' +
      pct(s.recall) +
      ') and missed ' +
      fmt(s.fn) +
      '. Of all the payments it flagged, ' +
      pct(s.precision) +
      ' were fraudulent. That left ' +
      fmt(s.fp) +
      ' false alerts.'
    reply.evidence = {
      detected: s.tp,
      missed: s.fn,
      false_alerts: s.fp,
      precision: s.precision,
      recall: s.recall,
      f1: s.f1,
    }
    reply.limitations.push('These results use the original March test settings.')
    series('March test results', 'count', [
      ['Caught', s.tp],
      ['Missed', s.fn],
      ['False alerts', s.fp],
    ])
  } else if (key) {
    const t = await api<Evidence>('transactions/' + encodeURIComponent(key) + '?source=' + source)
    reply.context.transaction_id = t.id
    const action = {
      'High risk': 'marked as high risk',
      Review: 'sent for review',
      Routine: 'marked as routine',
    }[t.route]
    reply.answer =
      'This ' +
      money(t.amount) +
      ' ' +
      t.channel +
      ' payment was ' +
      action +
      '. The model estimated a ' +
      pct(t.probability, 2) +
      ' chance of fraud.'
    reply.evidence = {
      amount_inr: t.amount,
      route: t.route,
      probability: t.probability,
      channel: t.channel,
    }
    reply.next_steps = ['Check customer authorization and the device used.']
    if (
      /connect|links?|linked|history|spend|over time|prior payments|previous|merchant|recipient/.test(
        text,
      )
    ) {
      const links = await api<Link[]>(
        'investigate/' + encodeURIComponent(key) + '/graph?source=' + source,
      )
      if (/history|spend|over time|prior payments|previous/.test(text)) {
        const sample = links[0].rows
        reply.evidence.earlier_payments = links[0].total
        reply.evidence.recent_mean_inr = sample.length
          ? +(sample.reduce((a, r) => a + r.amount, 0) / sample.length).toFixed(2)
          : null
        if (sample.length)
          reply.answer =
            'This customer spent ' +
            money(Number(reply.evidence.recent_mean_inr)) +
            ' on average over their last ' +
            sample.length +
            ' payments. The current payment is ' +
            money(t.amount) +
            '.'
        else reply.limitations.push('There are no earlier payments for this customer in this source.')
        series(
          'Recent customer spending',
          'INR',
          [...sample.reverse(), t].map((r) => [r.ts.slice(0, 16), r.amount]),
          'line',
        )
      } else {
        reply.answer =
          'This device was used for ' +
          fmt(links[2].total) +
          ' earlier payments across ' +
          fmt(links[2].customers) +
          ' customers. The recipient received ' +
          fmt(links[3].total) +
          ' earlier payments, of which ' +
          fmt(links[3].flagged) +
          ' were flagged.'
        reply.limitations.push('The same payment can appear in more than one group.')
        reply.evidence.links = links.map(({ kind, total, customers, flagged }) => ({
          kind,
          total,
          customers,
          flagged,
        }))
        series(
          'Earlier payments by connection',
          'count',
          links.map((l) => [l.kind, l.total]),
        )
      }
    } else {
      const factors = t.explanation?.factors.slice(0, 6) || []
      reply.evidence.drivers = factors
      if (factors.length) {
        const top = factors[0]
        const labels: Record<string, [string, string]> = {
          'Shared phone': ['No sign of a shared phone', 'A shared phone'],
          'Repeat within 10 min': [
            'No repeat payment within ten minutes',
            'A repeat payment within ten minutes',
          ],
          'New device': ['Use of a familiar device', 'Use of a new device'],
          'New recipient': [
            'A previous payment to the same recipient',
            'A first payment to this recipient',
          ],
        }
        const reason = labels[top.feature]?.[top.value] || 'The “' + top.feature + '” factor'
        reply.answer += ' ' + reason + (top.impact > 0 ? ' raised' : ' lowered') + ' the score the most.'
      } else reply.limitations.push('The scoring model for this payment is archived.')
      series(
        'Tree SHAP · strongest effects',
        'log odds',
        factors.map((f) => [f.feature, f.impact]),
      )
    }
    reply.limitations.push('A model score alone cannot establish fraud.')
  } else if (/this (transaction|payment)|shap|drivers/.test(text)) {
    reply.answer = 'Open a payment or include its transaction ID.'
  } else if (
    /alert|fraud|volume|payment|transaction|review|channel|pending|risk|amount|spend|flagged|summary|overview|suspicious|cases|queue|backlog|routes|trends?|\bupi\b/.test(
      text,
    )
  ) {
    const requested = +(text.match(/(?:last|past) (\d+) days?/)?.[1] || days)
    const month = ['january', 'february', 'march'].findIndex((m) => text.includes(m))
    const s = await api<Summary>(
      'dashboard/summary?source=' +
        source +
        '&days=' +
        (month < 0 ? Math.max(1, Math.min(365, requested)) : 90),
    )
    const rows = s.daily.filter((r) => month < 0 || +r.day.slice(5, 7) === month + 1)
    if (!rows.length) {
      reply.answer = 'No matching payments in this period.'
      return reply
    }
    reply.context.start = rows[0].day
    reply.context.end = rows[rows.length - 1].day
    const sum = (name: 'total' | 'amount' | 'high' | 'review' | 'pending' | 'flagged') =>
      rows.reduce((n, r) => n + r[name], 0)
    const alerts = /alert|flagged|suspicious/.test(text)
    const channel = /\bupi\b/.test(text)
      ? 'UPI App'
      : ['Card POS', 'Card Online', 'Mobile Banking', 'Net Banking'].find((name) =>
          text.includes(name.toLowerCase()),
        )
    const selected = s.channels.find((c) => c.channel === channel)
    if (
      channel &&
      (month >= 0 ||
        /daily|over time|monthly|by day|trends?|amount|pending|review|high[ -]risk|backlog|spend/.test(
          text,
        ))
    ) {
      reply.answer =
        'For one channel I can show payment, alert and fraud counts for the period selected above. Choose a period and ask again without a month or daily breakdown.'
      return reply
    }
    if (channel && !selected) {
      reply.answer = 'There were no ' + channel + ' payments in this period.'
      return reply
    }
    const total = selected?.total ?? sum('total')
    const byChannel = !selected && /channel/.test(text)
    const rate = /\b(rate|percent\w*|ratio)\b/.test(text)
    function compare(name: string, unit: string, values: Pair[], time = false) {
      const groups = new Map<string, number>()
      if (time && text.includes('monthly')) {
        for (const [label, value] of values) {
          const month = label.slice(0, 7)
          groups.set(month, (groups.get(month) || 0) + value)
        }
        values = [...groups]
        name = name.replace('by day', 'by month')
      }
      if (!time) values.sort((a, b) => b[1] - a[1])
      if (!values.length) return
      const [key, number] = values.reduce((best, p) => (p[1] > best[1] ? p : best))
      const count = unit === 'INR' ? money(number) : unit === '%' ? number.toFixed(2) + '%' : fmt(number)
      if (values.length > 1 && !time)
        reply.answer =
          key +
          ' had the ' +
          (unit === '%' ? 'highest ' : 'most ') +
          name.split(' by ')[0].toLowerCase() +
          ' (' +
          count +
          '). ' +
          reply.answer
      else if (values.length > 1 && (explicit || auto))
        reply.answer += ' The peak was ' + count + ' on ' + (key.length === 10 ? date(key) : key) + '.'
      series(name, unit, values, time ? 'line' : 'bar')
    }
    if (/fraud/.test(text) && !alerts && !/pending|queue|backlog/.test(text)) {
      if (source !== 'history') {
        reply.answer = 'This stream has no verified fraud labels. Ask about predicted alerts.'
        return reply
      }
      const data: Record<string, Record<string, number>> = await fetch('/label-counts.json').then((r) =>
        r.json(),
      )
      const channels: Record<string, number> = {}
      const daily: Pair[] = rows.map((row) => {
        const counts = data[row.day]
        if (!counts) throw Error('Label counts unavailable for this date.')
        for (const [name, value] of Object.entries(counts))
          channels[name] = (channels[name] || 0) + value
        const n = Object.values(counts).reduce((a, n) => a + n, 0)
        return [row.day, n]
      })
      const n = channel ? channels[channel] || 0 : daily.reduce((a, r) => a + r[1], 0)
      reply.answer =
        'The dataset marks ' +
        fmt(n) +
        ' of ' +
        fmt(total) +
        ' payments as fraud (' +
        pct(n / total, 2) +
        ').'
      reply.evidence = {
        payments: total,
        fraud_labels: n,
        legitimate: total - n,
        fraud_rate_pct: +((100 * n) / total).toFixed(5),
      }
      if (channel) {
        reply.answer =
          'For ' +
          channel +
          ', ' +
          fmt(n) +
          ' of ' +
          fmt(total) +
          ' payments were labeled as fraud (' +
          pct(n / total, 2) +
          ').'
        reply.evidence.channel = channel
        series('Payment labels for ' + channel, 'count', [
          ['Fraud', n],
          ['Legitimate', total - n],
        ])
        return reply
      }
      if (/legit|genuine|normal|non.?fraud|pie/.test(text) && !byChannel) {
        reply.answer =
          'The dataset marks ' + fmt(n) + ' payments as fraud and ' + fmt(total - n) + ' as legitimate.'
        series('Payment labels', 'count', [
          ['Fraud', n],
          ['Legitimate', total - n],
        ])
      } else if (byChannel && rate && month !== -1) {
        reply.limitations.push(
          'Channel percentages are available for the selected date range. Choose a range above and omit the month.',
        )
      } else if (byChannel)
        compare(
          rate ? 'Fraud rate by channel' : 'Fraud labels by channel',
          rate ? '%' : 'count',
          rate
            ? s.channels.map((c) => [c.channel, (100 * (channels[c.channel] || 0)) / c.total])
            : Object.entries(channels),
        )
      else if (rate && text.includes('monthly'))
        reply.limitations.push('Ask for daily fraud rates or monthly fraud counts.')
      else
        compare(
          rate ? 'Fraud rate by day' : 'Fraud labels by day',
          rate ? '%' : 'count',
          rate ? daily.map(([d, v], i) => [d, (100 * v) / rows[i].total]) : daily,
          true,
        )
    } else {
      const field = /pending|queue|backlog/.test(text)
        ? 'pending'
        : /high[ -]risk/.test(text)
          ? 'high'
          : alerts
            ? 'flagged'
            : /review/.test(text)
              ? 'review'
              : /amount|spend|average payment|average transaction|avg payment/.test(text)
                ? 'amount'
                : 'total'
      if (selected) {
        reply.evidence = {
          channel,
          payments: total,
          predicted_alerts: selected.flagged,
          alert_rate_pct: +((100 * selected.flagged) / total).toFixed(5),
        }
        reply.answer =
          'There were ' +
          fmt(total) +
          ' ' +
          channel +
          ' payments. The model flagged ' +
          fmt(selected.flagged) +
          ' of them (' +
          pct(selected.flagged / total, 2) +
          ').'
        series('Predictions for ' + channel, 'count', [
          ['Flagged', selected.flagged],
          ['Routine', total - selected.flagged],
        ])
        return reply
      }
      const name = {
        pending: 'Open cases',
        high: 'High risk',
        flagged: 'Alerts',
        review: 'Review band',
        amount: 'Payment value',
        total: 'Payments',
      }[field]
      const n = fmt(sum(field)),
        base = fmt(total)
      reply.answer = {
        pending:
          n + ' payments are still waiting for review out of ' + base + ' payments in this period.',
        high: 'The model marked ' + n + ' of ' + base + ' payments as high risk.',
        flagged:
          'The model flagged ' +
          n +
          ' of ' +
          base +
          ' payments (' +
          pct(sum('flagged') / total, 2) +
          ').',
        review: 'The model sent ' + n + ' of ' + base + ' payments for review.',
        amount: 'The ' + base + ' payments totaled ' + money(sum('amount')) + '.',
        total: 'There were ' + base + ' payments in this period.',
      }[field]
      if (field === 'total' && /summar|overview/.test(text))
        reply.answer +=
          ' The model flagged ' +
          fmt(sum('flagged')) +
          ' of them. There are ' +
          fmt(sum('pending')) +
          ' open cases.'
      reply.evidence = {
        payments: total,
        ...(field === 'total'
          ? { predicted_alerts: sum('flagged'), high_risk: sum('high'), pending: sum('pending') }
          : { [field === 'amount' ? 'amount_inr' : field]: Number(sum(field).toFixed(2)) }),
      }
      if (field === 'flagged') reply.evidence.alert_rate_pct = +((100 * sum(field)) / total).toFixed(5)
      if (field === 'amount' && /average|mean|avg/.test(text)) {
        const average = sum(field) / total
        reply.answer = 'The average payment was ' + money(average) + ' across ' + base + ' payments.'
        reply.evidence = { payments: total, average_amount_inr: +average.toFixed(2) }
        if (byChannel || text.includes('monthly'))
          reply.limitations.push(
            'Only the overall average is available for this grouping. Try asking for daily averages.',
          )
        else
          compare(
            'Average payment by day',
            'INR',
            rows.map((r) => [r.day, r.amount / r.total]),
            true,
          )
        return reply
      }
      if (byChannel && month === -1 && (field === 'total' || field === 'flagged')) {
        const percentage = field === 'flagged' && rate
        compare(
          percentage ? 'Alert rate by channel' : name + ' by channel',
          percentage ? '%' : 'count',
          s.channels.map((c) => [c.channel, percentage ? (100 * c.flagged) / c.total : c[field]]),
        )
      } else if (byChannel)
        reply.limitations.push(
          'Only the overall total is available here for this question. Try comparing alert counts by channel across the selected period.',
        )
      else if (/risk (level|distribution|mix|breakdown)|routes|pie/.test(text))
        series('Payment routes', 'count', [
          ['Routine', total - sum('flagged')],
          ['Review', sum('review')],
          ['High risk', sum('high')],
        ])
      else if (field === 'flagged' && rate && text.includes('monthly'))
        reply.limitations.push('Ask for daily alert rates or monthly alert counts.')
      else if (field === 'flagged' && rate)
        compare(
          'Alert rate by day',
          '%',
          rows.map((r) => [r.day, (100 * r.flagged) / r.total]),
          true,
        )
      else
        compare(
          name + ' by day',
          field === 'amount' ? 'INR' : 'count',
          rows.map((r) => [r.day, r[field]]),
          true,
        )
      if (['flagged', 'review', 'high'].includes(field))
        reply.limitations.push('Alerts are model predictions. They do not confirm fraud.')
    }
  } else {
    reply.answer =
      'Ask about payment volume, alerts, fraud labels, model performance, drift or a transaction ID.'
  }
  return reply
}
