import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { catalog, InputError, openLedger, record, report } from './ledger.ts'

const port = Number(process.env.PORT ?? 3000)
const origin = 'http://127.0.0.1:' + port
const root = resolve('dist')
if (!existsSync(resolve(root, 'index.html'))) throw Error('Сначала выполните npm run build')
mkdirSync('data', { recursive: true })
const db = openLedger(process.env.EXPIM_DB ?? 'data/expim.sqlite')
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
  )
  function json(status: number, body: unknown) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(body))
  }
  try {
    if (req.headers.host !== '127.0.0.1:' + port && req.headers.host !== 'localhost:' + port)
      throw new InputError('Недопустимый адрес.', 403)
    const { pathname, searchParams } = new URL(req.url ?? '/', origin)
    if (req.method === 'GET') {
      if (pathname === '/api/catalog') return json(200, catalog(db))
      if (pathname === '/api/report')
        return json(200, report(db, searchParams.get('from'), searchParams.get('to')))
      const name = pathname === '/' ? 'index.html' : pathname.slice(1)
      if (
        (name === 'index.html' || name === 'mark.svg' || /^assets\/[\w.-]+$/.test(name)) &&
        mime[extname(name)]
      ) {
        const path = resolve(root, name)
        if (existsSync(path)) {
          res.setHeader('Content-Type', mime[extname(name)])
          res.end(readFileSync(path))
          return
        }
      }
    }
    if (req.method === 'POST' && (pathname === '/api/receipts' || pathname === '/api/sales')) {
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
        throw new InputError('Недопустимый источник.', 403)
      if (req.headers['content-type']?.split(';')[0] !== 'application/json')
        throw new InputError('Ожидается JSON.', 415)
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 16384) throw new InputError('Слишком большой запрос.', 413)
      }
      let data: unknown
      try {
        data = JSON.parse(raw)
      } catch {
        throw new InputError('Ошибка в JSON.')
      }
      const key = req.headers['idempotency-key']
      const result = record(
        db,
        pathname === '/api/sales' ? 'sales' : 'receipts',
        data,
        typeof key === 'string' ? key : '',
      )
      return json(result.replayed ? 200 : 201, result)
    }
    json(404, { error: 'Страница не найдена.' })
  } catch (error) {
    if (error instanceof InputError) json(error.status, { error: error.message })
    else {
      console.error(error)
      json(500, { error: 'Не удалось выполнить операцию. Проверьте сервер.' })
    }
  }
})
server.listen(port, '127.0.0.1', () => console.log('EXPIM · ' + origin))
