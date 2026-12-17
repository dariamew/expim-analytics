export const categories = ['commission', 'logistics', 'ads'] as const
export type Fees = Record<(typeof categories)[number], number>
export type Product = { productId: number; product: string; sku: string }
export type Listing = Product & { id: number; market: string }
export type ReceiptInput = { date: string; productId: number; qty: number; price: number }
export type SaleInput = Omit<ReceiptInput, 'productId'> & Fees & { listingId: number }
export type Receipt = ReceiptInput & Product & { id: number; remaining: number }
export type Allocation = { saleId: number; receiptId: number; date: string; qty: number; price: number }
export type Amounts = Fees & {
  qty: number
  revenue: number
  cost: number
  expenses: number
  profit: number
}
export type Sale = Amounts &
  Omit<Listing, 'id'> & {
    id: number
    date: string
    price: number
    allocations: Allocation[]
  }
export type Summary = Amounts & { margin: number | null; expenseShare: number | null }
export type Group = Summary & { name: string; productId?: number; sku?: string; market?: string }
export type StockItem = Product & { qty: number; value: number; received: number }
export type Report = {
  from: string
  to: string
  totals: Summary
  products: Group[]
  markets: Group[]
  pairs: Group[]
  inventory: StockItem[]
  sales: Sale[]
  receipts: Receipt[]
  stock: Receipt[]
  stockValue: number
  stockQty: number
}
