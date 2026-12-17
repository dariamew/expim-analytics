import { useState } from 'react'
import {
  TrendingUp,
  ChartPie,
  Boxes,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Box,
  ChevronRight,
  PackageOpen,
} from 'lucide-react'
import type { Group, Report } from '../shared/model.ts'
import { date, marketName, money, pct } from './format.ts'
import type { Detail } from './format.ts'

type Props = { report: Report; open: (d: Detail) => void }
function Product({ name, sku }: { name: string; sku: string }) {
  return (
    <span className="product">
      <i className={sku === 'A' ? 'mint' : 'lavender'}>
        <Box size={17} />
      </i>
      <span>
        {name}
        <small className="sku">Арт. {sku}</small>
      </span>
    </span>
  )
}
function Market({ name }: { name: string }) {
  return <span className={'market ' + (name === 'WB' ? 'wb' : 'ozon')}>{marketName(name)}</span>
}
function Empty() {
  return (
    <div className="empty">
      <PackageOpen />
      Нет данных за выбранный период
    </div>
  )
}
const cols = [
  ['qty', 'Продано, шт.'],
  ['revenue', 'Выручка'],
  ['cost', 'Себестоимость'],
  ['expenses', 'Расходы'],
  ['expenseShare', 'Доля расходов'],
  ['profit', 'Прибыль'],
  ['margin', 'Маржа, %'],
] as const

function describe(g: Group) {
  return [g.sku ? g.name + ' · арт. ' + g.sku : '', g.market ? marketName(g.market) : '']
    .filter(Boolean)
    .join(' · ')
}
function detail(r: Report, g: Group): Detail {
  return {
    title: describe(g),
    rows: r.sales.filter(
      (s) =>
        (g.productId === undefined || s.productId === g.productId) &&
        (!g.market || s.market === g.market),
    ),
    note:
      'Прибыль ' +
      money(g.profit) +
      ' при выручке ' +
      money(g.revenue) +
      '. Маржинальность ' +
      pct(g.margin) +
      '. Расходы ' +
      money(g.expenses) +
      ' (' +
      pct(g.expenseShare) +
      ' от выручки).',
  }
}

export function Insights({ report: r, open, stock }: Props & { stock: () => void }) {
  const best = r.products.filter((g) => g.margin !== null).sort((a, b) => b.margin! - a.margin!)[0]
  const costly = r.markets
    .filter((g) => g.expenseShare !== null)
    .sort((a, b) => b.expenseShare! - a.expenseShare!)[0]
  const largest = [...r.inventory].sort((a, b) => b.value - a.value)[0]
  if (!best && !costly && !r.stockValue) return null
  return (
    <section className="panel insights" aria-label="Выводы по отчёту">
      {best && (
        <button onClick={() => open(detail(r, best))}>
          <TrendingUp />
          <span>
            <small>Максимальная маржинальность</small>
            {describe(best)} <b>{pct(best.margin)}</b>
          </span>
          <ChevronRight />
        </button>
      )}
      {costly && (
        <button onClick={() => open({ ...detail(r, costly), focus: 'expenses' })}>
          <ChartPie />
          <span>
            <small>Наибольшая доля расходов</small>
            {marketName(costly.name)} <b>{pct(costly.expenseShare)}</b>
          </span>
          <ChevronRight />
        </button>
      )}
      {r.stockValue > 0 && (
        <button onClick={stock}>
          <Boxes />
          <span>
            <small>Наибольшая доля в стоимости запасов</small>
            {largest.product} · арт. {largest.sku} <b>{pct((largest.value / r.stockValue) * 100)}</b>
          </span>
          <ChevronRight />
        </button>
      )}
    </section>
  )
}

function GroupTitle({ g }: { g: Group }) {
  return (
    <span className="groupTitle">
      {g.sku && <Product name={g.name} sku={g.sku} />}
      {g.market && <Market name={g.market} />}
    </span>
  )
}
const modes = { products: 'По товарам', markets: 'По площадкам', pairs: 'Товар × площадка' }
export function Groups({ report: r, open }: Props) {
  const [mode, setMode] = useState<keyof typeof modes>('products')
  const [sort, setSort] = useState<keyof Group>('profit')
  const [direction, setDirection] = useState(-1)
  const rows = [...r[mode]].sort((a, b) => {
    if (a[sort] === null || b[sort] === null) return Number(a[sort] === null) - Number(b[sort] === null)
    return direction * (Number(a[sort]) - Number(b[sort]))
  })
  const SortIcon = direction === 1 ? ArrowUp : ArrowDown
  const select = (g: Group) => open(detail(r, g))
  const margins = rows.flatMap((g) => (g.margin === null ? [] : [g.margin]))
  const low = Math.min(...margins),
    high = Math.max(...margins)
  function rank(g: Group) {
    if (low === high || g.margin === null) return ''
    return g.margin === high ? 'bestMargin' : g.margin === low ? 'lowMargin' : ''
  }
  return (
    <section className="panel dataPanel groups">
      <div className="panelHead">
        <h2>Эффективность</h2>
        <div className="switch">
          {(Object.keys(modes) as (keyof typeof modes)[]).map((key) => (
            <button key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
              {modes[key]}
            </button>
          ))}
        </div>
      </div>
      {!rows.length ? (
        <Empty />
      ) : (
        <>
          <div className="groupCards">
            <label>
              Сначала
              <select
                value={sort + ':' + direction}
                onChange={(e) => {
                  const [key, dir] = e.target.value.split(':')
                  setSort(key as keyof Group)
                  setDirection(Number(dir))
                }}
              >
                {cols.map(([key, label]) => (
                  <option key={key} value={key + ':-1'}>
                    {label} ↓
                  </option>
                ))}
                {cols.map(([key, label]) => (
                  <option key={key} value={key + ':1'}>
                    {label} ↑
                  </option>
                ))}
              </select>
            </label>
            {rows.map((g) => (
              <button key={JSON.stringify([g.productId, g.market])} onClick={() => select(g)}>
                <GroupTitle g={g} />
                <ChevronRight size={17} />
                {cols.map(([key, label]) => (
                  <span key={key} className={key === 'margin' ? rank(g) : ''}>
                    {label}
                    <b className={key === 'profit' ? (g.profit < 0 ? 'negative' : 'positive') : ''}>
                      {key === 'margin' || key === 'expenseShare'
                        ? pct(g[key])
                        : key === 'qty'
                          ? g.qty
                          : money(g[key])}
                    </b>
                  </span>
                ))}
              </button>
            ))}
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>
                    {mode === 'products'
                      ? 'Товар'
                      : mode === 'markets'
                        ? 'Площадка'
                        : 'Товар и площадка'}
                  </th>
                  {cols.map(([key, label]) => (
                    <th
                      key={key}
                      aria-sort={sort === key ? (direction === 1 ? 'ascending' : 'descending') : 'none'}
                    >
                      <button
                        onClick={() => {
                          setSort(key)
                          setDirection(sort === key ? -direction : -1)
                        }}
                      >
                        {label}
                        {sort === key ? <SortIcon size={14} /> : <ArrowUpDown size={12} />}
                      </button>
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((g) => (
                  <tr
                    key={JSON.stringify([g.productId, g.market])}
                    className="clickRow"
                    onClick={() => select(g)}
                  >
                    <td>
                      <button>
                        <GroupTitle g={g} />
                      </button>
                    </td>
                    <td>{g.qty}</td>
                    <td>{money(g.revenue)}</td>
                    <td>{money(g.cost)}</td>
                    <td>{money(g.expenses)}</td>
                    <td>{pct(g.expenseShare)}</td>
                    <td className={g.profit < 0 ? 'negative' : 'positive'}>{money(g.profit)}</td>
                    <td>
                      <span className={'badge ' + rank(g) + (g.profit < 0 ? ' loss' : '')}>
                        {pct(g.margin)}
                      </span>
                    </td>
                    <td>
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}

export function Operations({
  report: r,
  open,
  receipts,
  setReceipts,
}: Props & { receipts: boolean; setReceipts: (b: boolean) => void }) {
  return (
    <section className="panel dataPanel">
      <div className="panelHead">
        <div className="switch">
          <button aria-pressed={!receipts} onClick={() => setReceipts(false)}>
            Продажи
          </button>
          <button aria-pressed={receipts} onClick={() => setReceipts(true)}>
            Поступления
          </button>
        </div>
        <small>Записей за период · {receipts ? r.receipts.length : r.sales.length}</small>
      </div>
      {receipts ? (
        !r.receipts.length ? (
          <Empty />
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Товар</th>
                  <th>Партия</th>
                  <th>Дата прихода</th>
                  <th>Количество</th>
                  <th>Цена закупки</th>
                  <th>Сумма закупки</th>
                  <th>Осталось на {date(r.to)}</th>
                </tr>
              </thead>
              <tbody>
                {r.receipts.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Product name={l.product} sku={l.sku} />
                    </td>
                    <td>№{l.id}</td>
                    <td>{date(l.date)}</td>
                    <td>{l.qty} шт.</td>
                    <td>{money(l.price)}</td>
                    <td>{money(l.price * l.qty)}</td>
                    <td>{l.remaining} шт.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : !r.sales.length ? (
        <Empty />
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Товар</th>
                <th>Дата продажи</th>
                <th>Площадка</th>
                <th>Кол-во</th>
                <th>Цена</th>
                <th>Выручка</th>
                <th>FIFO</th>
                <th>Расходы</th>
                <th>Прибыль</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.sales.map((s) => (
                <tr
                  key={s.id}
                  className="clickRow"
                  onClick={() => open({ title: 'Продажа №' + s.id, rows: [s] })}
                >
                  <td>
                    <button>
                      <Product name={s.product} sku={s.sku} />
                    </button>
                  </td>
                  <td>{date(s.date)}</td>
                  <td>
                    <Market name={s.market} />
                  </td>
                  <td>{s.qty}</td>
                  <td>{money(s.price)}</td>
                  <td>{money(s.revenue)}</td>
                  <td>{money(s.cost)}</td>
                  <td>{money(s.expenses)}</td>
                  <td className={s.profit < 0 ? 'negative' : 'positive'}>{money(s.profit)}</td>
                  <td>
                    <ChevronRight size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function Inventory({ report: r }: { report: Report }) {
  const [hideEmpty, setHideEmpty] = useState(false)
  const products = r.inventory.filter((p) => !hideEmpty || p.qty > 0)
  return (
    <section className="panel dataPanel">
      <div className="panelHead">
        <h2>Остатки на {date(r.to)}</h2>
        <label className="hideEmpty">
          <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} />
          Скрыть нулевые
        </label>
        <strong>
          {r.stockQty} шт. · {money(r.stockValue)}
        </strong>
      </div>
      {!products.length ? (
        <Empty />
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Товар и партия</th>
                <th>Дата прихода</th>
                <th>Поступило</th>
                <th>Списано</th>
                <th>Осталось</th>
                <th>Цена закупки</th>
                <th>Стоимость остатка</th>
              </tr>
            </thead>
            {products.map((product) => {
              const lots = r.stock.filter((l) => l.productId === product.productId)
              return (
                <tbody key={product.productId}>
                  <tr className="groupRow">
                    <td>
                      <Product name={product.product} sku={product.sku} />
                    </td>
                    <td>
                      {!product.qty && (
                        <span className="badge emptyBadge">
                          {product.received ? 'Закончился' : 'Нет поступлений'}
                        </span>
                      )}
                    </td>
                    <td>{product.received} шт.</td>
                    <td>{product.received - product.qty} шт.</td>
                    <td>{product.qty} шт.</td>
                    <td />
                    <td>{money(product.value)}</td>
                  </tr>
                  {lots.map((l) => (
                    <tr key={l.id}>
                      <td>Партия №{l.id}</td>
                      <td>{date(l.date)}</td>
                      <td>{l.qty} шт.</td>
                      <td>{l.qty - l.remaining} шт.</td>
                      <td>{l.remaining} шт.</td>
                      <td>{money(l.price)}</td>
                      <td>{money(l.remaining * l.price)}</td>
                    </tr>
                  ))}
                </tbody>
              )
            })}
          </table>
        </div>
      )}
    </section>
  )
}
