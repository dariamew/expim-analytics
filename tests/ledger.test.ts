import test from 'node:test'
import assert from 'node:assert/strict'
import { openLedger, report, record, InputError } from '../server/ledger.ts'

test('Две партии в первой продаже, единая очередь FIFO у Ozon и WB', (t) => {
  const db = openLedger()
  t.after(() => db.close())
  const { sales, stock, stockQty, stockValue } = report(db)
  assert.deepEqual(
    sales.map((s) => [s.market, s.cost, s.allocations.map((a) => [a.receiptId, a.qty])]),
    [
      ['Ozon', 120000, [[3, 2]]],
      ['WB', 100000, [[2, 1]]],
      [
        'Ozon',
        180000,
        [
          [1, 1],
          [2, 1],
        ],
      ],
    ],
  )
  assert.deepEqual(
    stock.map((r) => [r.productId, r.remaining, r.price]),
    [
      [2, 3, 60000],
      [1, 1, 100000],
    ],
  )
  assert.equal(stockQty, 4)
  assert.equal(stockValue, 280000)
  assert.equal(stockValue + sales.reduce((a, s) => a + s.cost, 0), 680000)
  // Разные нарушения должны блокировать весь отчёт, включая последующие срезы склада.
  for (const corruption of [
    'DELETE FROM allocations WHERE sale_id=1',
    'DELETE FROM allocations WHERE sale_id=1 AND receipt_id=2',
    'UPDATE allocations SET qty=2 WHERE sale_id=1 AND receipt_id=1',
    'UPDATE allocations SET receipt_id=3 WHERE sale_id=2',
    "UPDATE receipts SET received_on='2026-12-10' WHERE id=2",
    'UPDATE allocations SET receipt_id=2,qty=2 WHERE sale_id=1 AND receipt_id=2; DELETE FROM allocations WHERE sale_id=1 AND receipt_id=1',
  ]) {
    const damaged = openLedger()
    try {
      damaged.exec(corruption)
      assert.throws(() => report(damaged, '2026-12-07', '2026-12-07'), /FIFO/)
    } finally {
      damaged.close()
    }
  }
})

test('Отчётный SQL не умножает расходы и учитывает партии за пределами периода', (t) => {
  const db = openLedger()
  t.after(() => db.close())
  const { totals, products, markets } = report(db)
  assert.deepEqual(totals, {
    qty: 5,
    revenue: 690000,
    cost: 400000,
    profit: 161000,
    expenses: 129000,
    commission: 69000,
    logistics: 27000,
    ads: 33000,
    margin: (161000 / 690000) * 100,
    expenseShare: (129000 / 690000) * 100,
  })
  assert.deepEqual(Object.fromEntries(products.map((p) => [p.name, p.profit])), {
    'Товар А': 85000,
    'Товар Б': 76000,
  })
  assert.deepEqual(Object.fromEntries(markets.map((p) => [p.name, [p.profit, p.expenses]])), {
    Ozon: [141000, 99000],
    WB: [20000, 30000],
  })
  const part = report(db, '2026-12-06', '2026-12-07')
  assert.deepEqual(
    [part.totals.revenue, part.totals.cost, part.totals.expenses, part.totals.profit, part.stockValue],
    [390000, 220000, 74000, 96000, 280000],
  )
  const empty = report(db, '2026-12-04', '2026-12-04')
  assert.equal(empty.stockValue, 680000)
  assert.equal(empty.totals.margin, null)
  assert.equal(empty.totals.expenseShare, null)
  assert.equal(markets.find((m) => m.market === 'WB')?.expenseShare, 20)
  db.exec("UPDATE products SET name='Одинаковое название'")
  const same = report(db)
  assert.deepEqual(same.products.map((p) => [p.productId, p.sku, p.profit]).sort(), [
    [1, 'A', 85000],
    [2, 'B', 76000],
  ])
  assert.equal(same.pairs.length, 3)
  assert.equal(same.pairs.find((p) => p.productId === 1 && p.market === 'Ozon')?.profit, 65000)
  assert.deepEqual(
    same.inventory.map((p) => [p.productId, p.value]),
    [
      [1, 100000],
      [2, 180000],
    ],
  )
  assert.equal(report(db, '2026-12-05', '2026-12-05').stockValue, 500000)
})

test('Пересчёт задним числом и атомарный отказ при дефиците в любой день', (t) => {
  const db = openLedger()
  t.after(() => db.close())
  const receipt = { date: '2026-12-02', qty: 1, price: 90000, productId: 1 }
  const first = record(db, 'receipts', receipt, 'batch-1')
  assert.deepEqual(record(db, 'receipts', receipt, 'batch-1'), { id: first.id, replayed: true })
  assert.throws(() => record(db, 'receipts', { ...receipt, qty: 3 }, 'batch-1'), /ключ/)
  assert.throws(() => record(db, 'receipts', receipt, ''), /Idempotency-Key/)
  const before = report(db)
  assert.deepEqual(
    [before.sales.at(-1)?.cost, before.totals.profit, before.stockValue],
    [170000, 171000, 380000],
  )
  const sale = {
    listingId: 1,
    date: '2026-12-01',
    qty: 2,
    price: 150000,
    commission: 100,
    ads: 100,
    logistics: 0,
  }
  assert.throws(
    () => record(db, 'sales', sale, 'sale-1'),
    (e: unknown) => e instanceof InputError && e.status === 409,
  )
  assert.deepEqual(report(db), before)
  assert.throws(
    () => record(db, 'sales', { ...sale, qty: 3, date: '2026-12-03' }, 'sale-1'),
    /06.12.2026/,
  )
  assert.deepEqual(report(db), before)
  assert.throws(() => record(db, 'sales', { ...sale, date: '2026-02-29' }, 'sale-1'), InputError)
  const sold = record(db, 'sales', { ...sale, qty: 1 }, 'sale-1')
  assert.deepEqual(record(db, 'sales', { ...sale, qty: 1 }, 'sale-1'), { id: sold.id, replayed: true })
  assert.throws(() => record(db, 'sales', sale, 'batch-1'), /ключ/)
  assert.equal(report(db).stockQty, before.stockQty - 1)
  record(db, 'sales', { ...sale, date: '2026-12-08', qty: 1 }, 'sale-2')
  assert.equal(report(db).inventory.find((item) => item.productId === 1)?.qty, 0)
  assert.equal(record(db, 'receipts', receipt, 'batch-2').replayed, false)
})
