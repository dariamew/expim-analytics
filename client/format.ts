import type { Sale } from '../shared/model.ts'

const rub = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
export const money = (v: number) => rub.format(v / 100) + ' ₽'
export const pct = (v: number | null) => (v == null ? '—' : rub.format(v) + ' %')
export const date = (v: string) => v.split('-').reverse().join('.')
export const marketName = (s: string) => (s === 'WB' ? 'Wildberries' : s)
export const feeNames = { commission: 'Комиссия', logistics: 'Логистика', ads: 'Реклама' }
export const rangeLabel = (from: string, to: string) => {
  const fmt = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return fmt.formatRange(new Date(from), new Date(to)).replace(/\s*г\.$/, '')
}
export type Range = { from: string; to: string }
export const metricNames = { ...feeNames, revenue: 'Выручка', expenses: 'Расходы', profit: 'Прибыль' }
export type Detail = { title: string; rows: Sale[]; note?: string; focus?: keyof typeof metricNames }
export async function api<T>(url: string, body?: unknown, requestKey?: string): Promise<T> {
  const response = await fetch(
    '/api/' + url,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestKey ?? '' },
          body: JSON.stringify(body),
        },
  )
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Ошибка сервера')
  return data
}
export function parseMoney(v: FormDataEntryValue | null) {
  const clean = String(v).trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(clean))
    throw Error('Введите неотрицательную сумму с точностью до копейки.')
  const [whole, fraction = ''] = clean.split('.')
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(result)) throw Error('Сумма слишком велика.')
  return result
}
