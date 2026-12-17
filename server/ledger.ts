import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { categories } from '../shared/model.ts'
import type {
  Allocation,
  Group,
  Listing,
  Product,
  Receipt,
  Report,
  Sale,
  Summary,
} from '../shared/model.ts'

const sql = (name: string) => readFileSync(new URL('../sql/' + name + '.sql', import.meta.url), 'utf8')
const reportSQL = sql('report')
const verifySQL = sql('verify_fifo')
function verifyLedger(db: DatabaseSync) {
  if (db.prepare('PRAGMA foreign_key_check').get())
    throw new InputError('Нарушены связи между операциями. Отчёт заблокирован до сверки данных.', 500)
  const issue = db.prepare(verifySQL).get()
  if (issue)
    throw new InputError(
      'Нарушено списание FIFO для продажи №' +
        issue.id +
        '. Отчёт заблокирован. Проверьте партии и количества.',
      500,
    )
}
export class InputError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

function transaction<T>(db: DatabaseSync, work: () => T) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function openLedger(path = ':memory:') {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;')
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='products'").get()) {
    transaction(db, () => {
      db.exec(sql('schema'))
      db.exec(sql('seed'))
      for (const { id } of db.prepare('SELECT id FROM products').all()) rebuild(db, Number(id))
    })
  }
  db.exec(sql('requests'))
  return db
}

// Продажи всех карточек товара используют общую очередь. Перестройка атомарна.
function rebuild(db: DatabaseSync, productId: number) {
  db.prepare(
    `DELETE FROM allocations WHERE sale_id IN
    (SELECT s.id FROM sales s JOIN listings l ON l.id=s.listing_id WHERE l.product_id=?)`,
  ).run(productId)
  const events = db
    .prepare(
      `SELECT received_on AS date,0 AS sale,id,qty FROM receipts WHERE product_id=?
    UNION ALL SELECT s.sold_on,1,s.id,s.qty FROM sales s JOIN listings l ON l.id=s.listing_id
    WHERE l.product_id=? ORDER BY date,sale,id`,
    )
    .all(productId, productId)
  const insert = db.prepare('INSERT INTO allocations(sale_id,receipt_id,qty) VALUES(?,?,?)')
  const queue: { id: number; left: number }[] = []
  let head = 0
  for (const e of events) {
    if (!e.sale) {
      queue.push({ id: Number(e.id), left: Number(e.qty) })
      continue
    }
    let need = Number(e.qty)
    while (need > 0) {
      const lot = queue[head]
      if (!lot)
        throw new InputError(
          'Недостаточно товара на ' +
            String(e.date).split('-').reverse().join('.') +
            '. Не хватает ' +
            need +
            ' шт. Проверьте поступления и последующие продажи.',
          409,
        )
      const take = Math.min(lot.left, need)
      insert.run(e.id, lot.id, take)
      need -= take
      lot.left -= take
      if (!lot.left) head++
    }
  }
}

function dateOf(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{3}-\d\d-\d\d$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new InputError('Укажите существующую дату в формате ГГГГ-ММ-ДД.')
  return value
}
function integer(value: unknown, label: string, min = 0) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min)
    throw new InputError('Проверьте поле «' + label + '». Требуется целое число от ' + min + '.')
  return value
}

export function record(db: DatabaseSync, kind: 'sales' | 'receipts', input: unknown, key: string) {
  if (typeof key !== 'string' || !/^[a-zA-Z0-9._:-]{1,128}$/.test(key))
    throw new InputError('Нужен корректный заголовок Idempotency-Key.')
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new InputError('Неверные данные операции.')
  const body = input as Record<string, unknown>
  const date = dateOf(body.date)
  const qty = integer(body.qty, 'Количество', 1)
  const price = integer(body.price, 'Цена в копейках')
  const fees = kind === 'sales' ? categories.map((key) => integer(body[key], key)) : []
  const target =
    kind === 'sales' ? integer(body.listingId, 'Карточка', 1) : integer(body.productId, 'Товар', 1)
  const payload = JSON.stringify([kind, target, date, qty, price, ...fees])
  const amount = qty * price + fees.reduce((a, b) => a + b, 0)
  return transaction(db, () => {
    const previous = db
      .prepare(
        'SELECT payload, COALESCE(sale_id,receipt_id) AS id FROM operation_requests WHERE request_key=?',
      )
      .get(key)
    if (previous) {
      if (previous.payload !== payload)
        throw new InputError('Этот ключ уже использован для другой операции.', 409)
      return { id: Number(previous.id), replayed: true }
    }
    verifyLedger(db)
    // Ограничиваем суммарный оборот, чтобы любой разрез оставался точным в JS.
    const used = db
      .prepare(
        `SELECT
      (SELECT COALESCE(SUM(qty*unit_cost_kopecks),0) FROM receipts) +
      (SELECT COALESCE(SUM(qty*unit_price_kopecks),0) FROM sales) +
      (SELECT COALESCE(SUM(amount_kopecks),0) FROM expenses) AS amount,
      (SELECT COALESCE(SUM(qty),0) FROM receipts) AS units`,
      )
      .get()!
    if (
      !Number.isSafeInteger(Number(used.amount) + amount) ||
      (kind === 'receipts' && !Number.isSafeInteger(Number(used.units) + qty))
    )
      throw new InputError('Слишком большое количество или сумма.')
    let id: number, productId: number
    if (kind === 'receipts') {
      productId = target
      if (!db.prepare('SELECT 1 FROM products WHERE id=?').get(productId))
        throw new InputError('Товар не найден.')
      id = Number(
        db
          .prepare('INSERT INTO receipts(product_id,received_on,qty,unit_cost_kopecks) VALUES(?,?,?,?)')
          .run(productId, date, qty, price).lastInsertRowid,
      )
    } else {
      const listingId = target
      const listing = db.prepare('SELECT product_id FROM listings WHERE id=?').get(listingId)
      if (!listing) throw new InputError('Карточка не найдена.')
      productId = Number(listing.product_id)
      id = Number(
        db
          .prepare('INSERT INTO sales(listing_id,sold_on,qty,unit_price_kopecks) VALUES(?,?,?,?)')
          .run(listingId, date, qty, price).lastInsertRowid,
      )
      const insert = db.prepare('INSERT INTO expenses VALUES(?,?,?)')
      categories.forEach((key, i) => insert.run(id, key, fees[i]))
    }
    rebuild(db, productId)
    verifyLedger(db)
    db.prepare(
      'INSERT INTO operation_requests(request_key,payload,sale_id,receipt_id) VALUES(?,?,?,?)',
    ).run(key, payload, kind === 'sales' ? id : null, kind === 'receipts' ? id : null)
    return { id, replayed: false }
  })
}

export function catalog(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT l.id,p.id AS productId,p.name AS product,p.sku,m.code AS market
    FROM listings l JOIN products p ON p.id=l.product_id JOIN marketplaces m ON m.id=l.marketplace_id
    ORDER BY l.id`,
    )
    .all() as Listing[]
}

function summarize(rows: Sale[]): Summary {
  const totals: Summary = {
    qty: 0,
    revenue: 0,
    cost: 0,
    profit: 0,
    expenses: 0,
    commission: 0,
    logistics: 0,
    ads: 0,
    margin: null,
    expenseShare: null,
  }
  for (const row of rows)
    for (const key of ['qty', 'revenue', 'cost', 'profit', 'expenses', ...categories] as const)
      totals[key] += row[key]
  totals.margin = totals.revenue ? (totals.profit / totals.revenue) * 100 : null
  totals.expenseShare = totals.revenue ? (totals.expenses / totals.revenue) * 100 : null
  return totals
}

export function report(db: DatabaseSync, start?: string | null, end?: string | null): Report {
  // Сверка и выборки видят один и тот же снимок SQLite.
  db.exec('BEGIN')
  try {
    verifyLedger(db)
    const result = readReport(db, start, end)
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function readReport(db: DatabaseSync, start?: string | null, end?: string | null): Report {
  const bounds = db
    .prepare(
      `SELECT MIN(d) AS first,MAX(d) AS last FROM
    (SELECT received_on AS d FROM receipts UNION ALL SELECT sold_on FROM sales)`,
    )
    .get()!
  const from = dateOf(start ?? bounds.first),
    to = dateOf(end ?? bounds.last)
  if (from > to) throw new InputError('Начало периода позже его окончания.')
  const allocations = db
    .prepare(
      `SELECT a.sale_id AS saleId,a.receipt_id AS receiptId,
    r.received_on AS date,a.qty,r.unit_cost_kopecks AS price
    FROM allocations a JOIN receipts r ON r.id=a.receipt_id JOIN sales s ON s.id=a.sale_id
    WHERE s.sold_on BETWEEN ? AND ? ORDER BY r.received_on,r.id`,
    )
    .all(from, to) as Allocation[]
  const bySale = Map.groupBy(allocations, (a) => a.saleId)
  const sales = db
    .prepare(reportSQL)
    .all({ $from: from, $to: to })
    .map((row) => ({
      ...row,
      allocations: bySale.get(Number(row.id)) ?? [],
    })) as Sale[]
  const lots = db
    .prepare(
      `SELECT r.id,r.product_id AS productId,p.name AS product,p.sku,r.received_on AS date,
    r.qty,r.unit_cost_kopecks AS price,r.qty-COALESCE(used.qty,0) AS remaining
    FROM receipts r JOIN products p ON r.product_id=p.id
    LEFT JOIN (SELECT a.receipt_id, SUM(a.qty) AS qty FROM allocations a
      JOIN sales s ON s.id=a.sale_id WHERE s.sold_on<=? GROUP BY a.receipt_id) used ON used.receipt_id=r.id
    WHERE r.received_on<=? ORDER BY r.received_on DESC,r.id DESC`,
    )
    .all(to, to) as Receipt[]
  const stock = lots.filter((r) => r.remaining > 0)
  const items = db
    .prepare('SELECT id AS productId, name AS product, sku FROM products ORDER BY id')
    .all() as Product[]
  const inventory = items.map((p) => ({ ...p, qty: 0, value: 0, received: 0 }))
  const byId = new Map(inventory.map((item) => [item.productId, item]))
  for (const lot of lots) {
    const item = byId.get(lot.productId)!
    item.qty += lot.remaining
    item.value += lot.remaining * lot.price
    item.received += lot.qty
  }
  const products: Group[] = [],
    pairs: Group[] = []
  for (const [productId, rows] of Map.groupBy(sales, (row) => row.productId)) {
    const identity = { name: rows[0].product, productId, sku: rows[0].sku }
    products.push({ ...identity, ...summarize(rows) })
    for (const [market, part] of Map.groupBy(rows, (row) => row.market)) {
      pairs.push({ ...identity, market, ...summarize(part) })
    }
  }
  const markets = Array.from(
    Map.groupBy(sales, (row) => row.market),
    ([market, rows]) => ({ name: market, market, ...summarize(rows) }),
  )
  return {
    from,
    to,
    totals: summarize(sales),
    products,
    markets,
    pairs,
    inventory,
    sales,
    receipts: lots.filter((r) => r.date >= from),
    stock,
    stockValue: stock.reduce((v, r) => v + r.remaining * r.price, 0),
    stockQty: stock.reduce((v, r) => v + r.remaining, 0),
  }
}
