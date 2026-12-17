import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { categories } from '../shared/model.ts'
import type { Report } from '../shared/model.ts'
import { date, feeNames, money, pct } from './format.ts'
import type { Detail } from './format.ts'

const series = [
  { key: 'revenue', label: 'Выручка', color: '#089782' },
  { key: 'profit', label: 'Прибыль', color: '#7764db' },
  { key: 'purchases', label: 'Закупки', color: '#97a8bd' },
] as const
const day = 86400000
function timeline(r: Report, cumulative: boolean) {
  const start = Date.parse(r.from)
  const days = (Date.parse(r.to) - start) / day + 1
  const size = Math.ceil(days / 10)
  const iso = (offset: number) => new Date(start + offset * day).toISOString().slice(0, 10)
  const points = Array.from({ length: Math.ceil(days / size) }, (_, i) => ({
    from: iso(i * size),
    to: iso(Math.min(days - 1, (i + 1) * size - 1)),
    profit: 0,
    revenue: 0,
    purchases: 0,
  }))
  const bucket = (d: string) => points[Math.floor((Date.parse(d) - start) / day / size)]
  for (const s of r.sales) {
    const p = bucket(s.date)
    p.profit += s.profit
    p.revenue += s.revenue
  }
  for (const lot of r.receipts) bucket(lot.date).purchases += lot.qty * lot.price
  if (cumulative)
    for (let i = 1; i < points.length; i++) {
      for (const { key } of series) points[i][key] += points[i - 1][key]
    }
  return points
}

export function Trend({ report }: { report: Report }) {
  const [sum, setSum] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [hidden, setHidden] = useState<string[]>([])
  const points = timeline(report, sum)
  const visible = series.filter((s) => !hidden.includes(s.key))
  const values = points.flatMap((p) => visible.map((s) => p[s.key]))
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values)
  const raw = (high - low || 40000) / 4
  const base = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(
    1,
    ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * base >= raw) ?? 10) * base,
  )
  const min = Math.floor(low / step) * step
  const max = Math.ceil(high / step) * step || (!min ? 4 * step : 0)
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => max - step * i)
  const x = (i: number) => (points.length === 1 ? 50 : (i * 100) / (points.length - 1))
  const y = (v: number) => ((max - v) * 100) / (max - min)
  const active = hover === null ? null : points[hover]
  return (
    <section className="panel trend">
      <div className="panelHead">
        <h2>Динамика показателей, ₽</h2>
        <label className="selectSmall">
          <select
            aria-label="Вид графика"
            value={sum ? 'sum' : 'daily'}
            onChange={(e) => setSum(e.target.value === 'sum')}
          >
            <option value="daily">
              {points[0].from === points[0].to ? 'По дням' : 'По интервалам'}
            </option>
            <option value="sum">Накопительно</option>
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <div className="legend">
        {series.map((s) => (
          <button
            key={s.key}
            aria-pressed={!hidden.includes(s.key)}
            onClick={() =>
              setHidden(
                hidden.includes(s.key)
                  ? hidden.filter((k) => k !== s.key)
                  : visible.length > 1
                    ? [...hidden, s.key]
                    : hidden,
              )
            }
          >
            <i style={{ background: s.color }} />
            {s.label}
          </button>
        ))}
      </div>
      <div className="plot" onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <div key={v} className="gridline" style={{ top: y(v) + '%' }}>
            <span>
              {Math.abs(v) >= 1e8
                ? new Intl.NumberFormat('ru-RU', { notation: 'compact' }).format(v / 100)
                : money(v).slice(0, -2)}
            </span>
          </div>
        ))}
        <svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
          {visible.map(({ key, color }) => {
            const coords = points.map((p, i) => [6 * x(i), 2 * y(p[key])])
            let line = 'M' + coords[0].join(' ')
            for (let i = 1; i < coords.length; i++) {
              const [a, b] = coords[i - 1],
                [c, d] = coords[i]
              const dx = (c - a) * 0.38
              line += ' C ' + [a + dx, b, c - dx, d, c, d].join(' ')
            }
            return (
              <g key={key}>
                <defs>
                  <linearGradient id={key} x1="0" x2="0" y1="0" y2="1">
                    <stop stopColor={color} stopOpacity=".16" />
                    <stop offset="1" stopColor={color} stopOpacity=".01" />
                  </linearGradient>
                </defs>
                {key !== 'purchases' && points.length > 1 && (
                  <path
                    d={line + ' L 600 ' + 2 * y(0) + ' L 0 ' + 2 * y(0) + ' Z'}
                    fill={'url(#' + key + ')'}
                  />
                )}
                <path
                  d={line}
                  fill="none"
                  stroke={color}
                  strokeWidth={key === 'purchases' ? 1.8 : 2.6}
                  strokeDasharray={key === 'purchases' ? '5 5' : undefined}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            )
          })}
        </svg>
        {points.map((p, i) => (
          <div key={p.from}>
            {visible.map((s) => (
              <i
                key={s.key}
                className="point"
                style={{ borderColor: s.color, left: x(i) + '%', top: y(p[s.key]) + '%' }}
              />
            ))}
            <button
              className="hit"
              style={{ left: x(i) + '%', width: Math.min(100, 100 / (points.length - 1)) + '%' }}
              aria-label={
                date(p.from) + ' ' + visible.map((s) => s.label + ' ' + money(p[s.key])).join(', ')
              }
              onMouseEnter={() => setHover(i)}
              onClick={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            />
            <span
              className={'tick ' + (i % 2 === 1 && points.length > 6 ? 'alternate' : '')}
              style={{ left: x(i) + '%' }}
            >
              {report.from.slice(0, 4) === report.to.slice(0, 4)
                ? date(p.from).slice(0, 5)
                : date(p.from).slice(3)}
            </span>
          </div>
        ))}
        {active && hover !== null && (
          <div
            className="tip"
            style={{ left: 'clamp(0px, calc(' + x(hover) + '% - 94px), 100% - 188px)' }}
          >
            <b>
              {date(active.from)}
              {active.to !== active.from && ' – ' + date(active.to)}
            </b>
            {visible.map((s) => (
              <div key={s.key}>
                {s.label}
                <b>{money(active[s.key])}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

const segments = { commission: '#0a9983', logistics: '#f3b45b', ads: '#8571df' }
export function Expenses({ report: r, open }: { report: Report; open: (d: Detail) => void }) {
  const t = r.totals,
    total = t.expenses
  const [selected, setSelected] = useState<keyof typeof segments | null>(null)
  const sorted = [...categories].sort((a, b) => t[b] - t[a])
  let start = 0
  return (
    <section className="panel breakdown">
      <div className="panelHead">
        <h2>Структура расходов</h2>
      </div>
      <div className="breakBody">
        <button
          className="ring"
          onClick={() =>
            open({
              title: 'Расходы по продажам',
              focus: 'expenses',
              rows: r.sales,
              note: money(total) + ' за период',
            })
          }
        >
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {!total && <circle cx="60" cy="60" r="52" stroke="#edf0f3" fill="none" strokeWidth="13" />}
            {total > 0 &&
              sorted.map((k) => {
                const length = (t[k] / total) * 100
                const offset = start
                start += length
                return (
                  <circle
                    key={k}
                    cx="60"
                    cy="60"
                    r="52"
                    pathLength="100"
                    fill="none"
                    stroke={segments[k]}
                    strokeWidth={selected === k ? 15 : 13}
                    transform="rotate(-90 60 60)"
                    strokeDasharray={Math.max(0, length - (length === 100 ? 0 : 0.65)) + ' 100'}
                    strokeDashoffset={-offset}
                    opacity={selected && selected !== k ? 0.5 : 1}
                  />
                )
              })}
          </svg>
          <span>
            {selected ? feeNames[selected] : 'Всего'}
            <b>{money(selected ? t[selected] : total)}</b>
          </span>
        </button>
        <div className="expenseList">
          {sorted.map((k) => (
            <button
              key={k}
              onMouseEnter={() => setSelected(k)}
              onMouseLeave={() => setSelected(null)}
              onClick={() =>
                open({
                  title: feeNames[k],
                  focus: k,
                  rows: r.sales.filter((s) => s[k] > 0),
                  note: money(t[k]) + ' за период',
                })
              }
            >
              <i style={{ background: segments[k] }} />
              {feeNames[k]}
              <b>{money(t[k])}</b>
              <span>{pct(total ? Math.round((t[k] / total) * 1000) / 10 : null)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
