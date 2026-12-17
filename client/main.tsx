import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownUp,
  ArrowUpRight,
  Boxes,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  LayoutDashboard,
  Package,
  Plus,
  ReceiptText,
  Wallet,
  X,
} from 'lucide-react'
import type { Listing, Report } from '../shared/model.ts'
import { api, date, money, pct, rangeLabel } from './format.ts'
import type { Detail, Range } from './format.ts'
import { AddOperation, Drilldown, Help, Period } from './dialogs.tsx'
import { Expenses, Trend } from './charts.tsx'
import { Groups, Inventory, Operations, Insights } from './tables.tsx'
import '@fontsource-variable/manrope'
import './style.css'

const pages = [
  { name: 'Обзор', title: 'Финансовый обзор', icon: LayoutDashboard },
  { name: 'Операции', title: 'Операции', icon: ArrowDownUp },
  { name: 'Остатки', title: 'Товарные остатки', icon: Boxes },
]
function KPIs({
  report: r,
  open,
  stock,
}: {
  report: Report
  open: (d: Detail) => void
  stock: () => void
}) {
  const t = r.totals
  const metrics = [
    {
      title: 'Прибыль',
      amount: t.profit,
      icon: ChartNoAxesCombined,
      caption: 'Маржинальность',
      value: pct(t.margin),
      note:
        money(t.revenue) +
        ' − ' +
        money(t.cost) +
        ' − ' +
        money(t.expenses) +
        ' = ' +
        money(t.profit) +
        '. Маржинальность ' +
        pct(t.margin),
    },
    {
      title: 'Выручка',
      amount: t.revenue,
      icon: Wallet,
      caption: 'Себестоимость',
      value: money(t.cost),
      note: 'Выручка ' + money(t.revenue) + ' · себестоимость FIFO ' + money(t.cost),
    },
    {
      title: 'Расходы',
      amount: t.expenses,
      icon: ReceiptText,
      caption: 'Доля от выручки',
      value: pct(t.expenseShare),
      note:
        'Комиссия ' +
        money(t.commission) +
        ' · логистика ' +
        money(t.logistics) +
        ' · реклама ' +
        money(t.ads),
    },
    {
      title: 'Стоимость остатков',
      amount: r.stockValue,
      icon: Package,
      caption: 'На ' + date(r.to),
      value: r.stockQty + ' шт.',
    },
  ]
  return (
    <section className="cards" aria-label="Показатели">
      {metrics.map(({ title, amount, icon: Icon, caption, value, note }, i) => (
        <button
          key={title}
          className={'panel metric metric' + i}
          onClick={() =>
            i === 3
              ? stock()
              : open({
                  title,
                  rows: r.sales,
                  note,
                  focus: i === 1 ? 'revenue' : i === 2 ? 'expenses' : 'profit',
                })
          }
        >
          {i === 0 && (
            <svg
              className="contours"
              viewBox="0 0 300 150"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {Array.from({ length: 18 }, (_, j) => (
                <path
                  key={j}
                  d={
                    'M ' +
                    (75 + j * 6) +
                    ' 165 C ' +
                    (205 + j * 3) +
                    ' 111 ' +
                    (126 + j * 9) +
                    ' ' +
                    (6 + j * 4) +
                    ' 316 ' +
                    (-12 + j * 5)
                  }
                />
              ))}
            </svg>
          )}
          <div className="metricHead">
            <i>
              <Icon size={18} />
            </i>
            {title}
            <ArrowUpRight size={16} />
          </div>
          <strong className={Math.abs(amount) > 999999999 ? 'long' : ''}>{money(amount)}</strong>
          <div className="caption">
            {caption} <b>{value}</b>
          </div>
        </button>
      ))}
    </section>
  )
}

function App() {
  const [page, setPage] = useState(0),
    [receipts, setReceipts] = useState(false)
  const [report, setReport] = useState<Report>(),
    [catalog, setCatalog] = useState<Listing[]>([])
  const [range, setRange] = useState<Range | null>(null),
    [revision, setRevision] = useState(0)
  const [modal, setModal] = useState<'period' | 'add' | 'help' | Detail | null>(null)
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(true)
  const [notice, setNotice] = useState<{ text: string; outside: boolean } | null>(null)
  useEffect(() => {
    let current = true
    setBusy(true)
    setError('')
    const query = range ? '?from=' + range.from + '&to=' + range.to : ''
    Promise.all([api<Report>('report' + query), api<Listing[]>('catalog')])
      .then(([data, items]) => {
        if (current) {
          setReport(data)
          setCatalog(items)
        }
      })
      .catch((e) => {
        if (current) setError(e.message)
      })
      .finally(() => {
        if (current) setBusy(false)
      })
    return () => {
      current = false
    }
  }, [range, revision])
  useEffect(() => {
    if (notice && !notice.outside) {
      const timeout = setTimeout(() => setNotice(null), 5000)
      return () => clearTimeout(timeout)
    }
  }, [notice])
  const close = () => setModal(null)
  const select = (next: Range | null) => {
    setRange(next)
    setNotice(null)
    close()
  }
  const navigate = (index: number) => {
    setPage(index)
    window.scrollTo(0, 0)
  }
  function saved(d: string, receipt: boolean) {
    close()
    const outside = !!range && (d < range.from || d > range.to)
    setNotice({
      text:
        (receipt ? 'Поступление добавлено' : 'Продажа добавлена') +
        (outside ? '. Дата вне периода.' : ''),
      outside,
    })
    setReceipts(receipt)
    setRevision((v) => v + 1)
  }
  return (
    <>
      <header className="bar">
        <div className="wrap">
          <button className="logo" onClick={() => navigate(0)}>
            <img src="/mark.svg" alt="" width="32" height="32" />
            EXPIM
          </button>
          <nav>
            {pages.map(({ name, icon: Icon }, i) => (
              <button
                key={name}
                onClick={() => navigate(i)}
                aria-current={page === i ? 'page' : undefined}
              >
                <Icon size={18} />
                {name}
              </button>
            ))}
          </nav>
          <button className="guide" aria-label="Как считаем" onClick={() => setModal('help')}>
            <CircleHelp size={18} />
            <span>Как считаем</span>
          </button>
        </div>
      </header>
      <main className="wrap" aria-busy={busy}>
        <div className="heading">
          <h1>{pages[page].title}</h1>
          {report && (
            <div className="controls">
              {range && (
                <button
                  className="icon reset"
                  title="Сбросить период"
                  aria-label="Сбросить период"
                  onClick={() => select(null)}
                >
                  <X />
                </button>
              )}
              <button
                className={'secondary ' + (range ? 'filtered' : '')}
                onClick={() => setModal('period')}
              >
                <CalendarDays />
                {rangeLabel(report.from, report.to)}
                <ChevronDown size={15} />
              </button>
              <button className="primary" onClick={() => setModal('add')}>
                <Plus />
                Добавить операцию
              </button>
            </div>
          )}
        </div>
        {error ? (
          <div className="panel empty" role="alert">
            {error}
            <button className="secondary" onClick={() => setRevision((n) => n + 1)}>
              Повторить
            </button>
          </div>
        ) : !report ? (
          <p className="empty">Загрузка отчёта…</p>
        ) : page === 0 ? (
          <>
            <KPIs report={report} open={setModal} stock={() => navigate(2)} />
            <div className="charts">
              <Trend report={report} />
              <Expenses report={report} open={setModal} />
            </div>
            <Insights report={report} open={setModal} stock={() => navigate(2)} />
            <Groups report={report} open={setModal} />
          </>
        ) : page === 1 ? (
          <Operations report={report} open={setModal} receipts={receipts} setReceipts={setReceipts} />
        ) : (
          <Inventory report={report} />
        )}
      </main>
      {notice && (
        <div className="toast" role="status">
          {notice.text}
          {notice.outside && (
            <button
              onClick={() => {
                select(null)
                navigate(1)
              }}
            >
              Показать операцию
            </button>
          )}
          <button aria-label="Скрыть уведомление" onClick={() => setNotice(null)}>
            <X size={17} />
          </button>
        </div>
      )}
      {modal === 'help' && <Help close={close} />}
      {modal === 'period' && report && <Period value={report} choose={select} close={close} />}
      {modal === 'add' && report && (
        <AddOperation catalog={catalog} initialDate={report.to} close={close} saved={saved} />
      )}
      {modal && typeof modal === 'object' && <Drilldown detail={modal} close={close} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
