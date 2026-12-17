import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, Box, CalendarDays, Check, ChevronDown, X } from 'lucide-react'
import { categories } from '../shared/model.ts'
import type { Listing, ReceiptInput, SaleInput } from '../shared/model.ts'
import { api, date, feeNames, marketName, metricNames, money, parseMoney, pct } from './format.ts'
import type { Detail, Range } from './format.ts'

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <header>
          <h2 id="modal-heading">{title}</h2>
          <button className="icon" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Period({
  value,
  choose,
  close,
}: {
  value: Range
  choose: (r: Range | null) => void
  close: () => void
}) {
  const [from, setFrom] = useState(value.from),
    [to, setTo] = useState(value.to)
  return (
    <Modal title="Период отчёта" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (from <= to) choose({ from, to })
        }}
      >
        <div className="fields">
          <label>
            С
            <input
              type="date"
              required
              min="1000-01-01"
              max="9999-12-31"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            По включительно
            <input
              type="date"
              required
              min="1000-01-01"
              max="9999-12-31"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        {from > to && <p role="alert">Начало периода позже его окончания.</p>}
        <p className="muted">Продажи и расходы за выбранный период, остатки на конец последнего дня.</p>
        <footer>
          <button type="button" className="secondary" onClick={() => choose(null)}>
            Весь период
          </button>
          <button className="primary" disabled={!from || !to || from > to}>
            Применить <ArrowRight />
          </button>
        </footer>
      </form>
    </Modal>
  )
}

export function AddOperation({
  catalog,
  initialDate,
  close,
  saved,
}: {
  catalog: Listing[]
  initialDate: string
  close: () => void
  saved: (date: string, receipt: boolean) => void
}) {
  const [receipt, setReceipt] = useState(true),
    [product, setProduct] = useState(catalog[0].productId)
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const products = Array.from(new Map(catalog.map((l) => [l.productId, l.product + ' · арт. ' + l.sku])))
  const attempt = useRef<{ payload: string; key: string } | null>(null)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      const base = {
        date: String(form.get('date')),
        qty: Number(form.get('qty')),
        price: parseMoney(form.get('price')),
      }
      const data: ReceiptInput | SaleInput = receipt
        ? { ...base, productId: product }
        : {
            ...base,
            listingId: Number(form.get('listing')),
            commission: parseMoney(form.get('commission')),
            logistics: parseMoney(form.get('logistics')),
            ads: parseMoney(form.get('ads')),
          }
      // При потере ответа повтор той же формы использует прежний ключ.
      const payload = JSON.stringify(data)
      if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() }
      await api(receipt ? 'receipts' : 'sales', data, attempt.current.key)
      saved(base.date, receipt)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Добавить операцию"
      close={() => {
        if (!busy) close()
      }}
    >
      <form onSubmit={submit}>
        <div className="switch wide">
          {['Поступление', 'Продажа'].map((label, i) => (
            <button
              type="button"
              key={label}
              disabled={busy}
              aria-pressed={receipt === !i}
              onClick={() => {
                setReceipt(!i)
                setError('')
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="fields">
          <label>
            Дата
            <input
              name="date"
              required
              type="date"
              min="1000-01-01"
              max="9999-12-31"
              defaultValue={initialDate}
            />
          </label>
          <label>
            Товар
            <select value={product} onChange={(e) => setProduct(Number(e.target.value))}>
              {products.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {!receipt && (
            <label className="span">
              Площадка
              <select name="listing" key={product}>
                {catalog
                  .filter((l) => l.productId === product)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {marketName(l.market)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Количество, шт.
            <input name="qty" type="number" step="1" min="1" defaultValue="1" required />
          </label>
          <label>
            {receipt ? 'Цена закупки' : 'Цена продажи'}, ₽/шт.
            <input name="price" inputMode="decimal" placeholder="0,00" required />
          </label>
        </div>
        {!receipt && (
          <>
            <h3>Расходы на всю продажу</h3>
            <div className="fields fees">
              {categories.map((k) => (
                <label key={k}>
                  {feeNames[k]}, ₽
                  <input name={k} key={k} inputMode="decimal" required defaultValue="0" />
                </label>
              ))}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" className="secondary" onClick={close} disabled={busy}>
            Отмена
          </button>
          <button className="primary" disabled={busy}>
            <Check />
            {busy ? 'Сохранение…' : 'Сохранить'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}

export function Drilldown({ detail, close }: { detail: Detail; close: () => void }) {
  const { rows, title, note, focus } = detail
  return (
    <Modal title={title} close={close}>
      {note && <p className="muted">{note}</p>}
      {!rows.length && <p className="empty">Нет подходящих операций за этот период.</p>}
      {rows.map((s) => (
        <details key={s.id} open={rows.length === 1 || undefined}>
          <summary>
            <Box />
            <div>
              <strong>
                {s.product} · арт. {s.sku} · {marketName(s.market)}
              </strong>
              <small>
                №{s.id} · {date(s.date)} · {s.qty} шт.
              </small>
            </div>
            <div className="right">
              <strong>{money(focus ? s[focus] : s.profit)}</strong>
              <small>{metricNames[focus ?? 'profit']}</small>
            </div>
            <ChevronDown />
          </summary>
          <div className="calculation">
            <p>
              Выручка · {s.qty} × {money(s.price)} <b>{money(s.revenue)}</b>
            </p>
            <p>
              Себестоимость FIFO <b>{money(s.cost)}</b>
            </p>
            {s.allocations.map((a) => (
              <p className="sub" key={a.receiptId}>
                Партия №{a.receiptId} от {date(a.date)} · {a.qty} × {money(a.price)}
                <span>{money(a.qty * a.price)}</span>
              </p>
            ))}
            <p>
              Расходы <b>{money(s.expenses)}</b>
            </p>
            {categories.map((k) => (
              <p className="sub" key={k}>
                {feeNames[k]} <span>{money(s[k])}</span>
              </p>
            ))}
            <p className="total">
              Прибыль <b>{money(s.profit)}</b>
            </p>
            <p>
              Маржинальность <b>{pct(s.revenue ? (s.profit / s.revenue) * 100 : null)}</b>
            </p>
          </div>
        </details>
      ))}
    </Modal>
  )
}

export function Help({ close }: { close: () => void }) {
  return (
    <Modal title="Как считаем показатели" close={close}>
      <div className="help">
        <h3>Выручка и прибыль</h3>
        <p>
          Выручка равна сумме продаж. Вычитаем из неё себестоимость проданных товаров и расходы на
          комиссию, логистику и рекламу. Получаем прибыль до налогов и общехозяйственных расходов.
        </p>
        <h3>Себестоимость FIFO</h3>
        <p>
          Сначала списываем самые ранние партии товара. Склад общий для Ozon и Wildberries. В один день
          поступления учитываются раньше продаж.
        </p>
        <h3>Маржинальность</h3>
        <p>Делим прибыль на выручку и умножаем на 100 %. При нулевой выручке показываем прочерк.</p>
        <h3>Доля расходов</h3>
        <p>
          Комиссия, логистика и реклама в процентах от выручки строки. Для нулевой выручки доля не
          определена.
        </p>
        <h3>Остатки</h3>
        <p>
          На конец выбранного периода суммируем стоимость непроданных единиц по закупочной цене их
          партий. Учитываем и поступления до начала периода.
        </p>
        <p className="muted">
          <CalendarDays size={16} /> Даты включают оба граничных дня. Нажмите на показатель или строку
          таблицы для детализации.
        </p>
      </div>
    </Modal>
  )
}
