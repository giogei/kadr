import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { createReadStream, mkdirSync, readdirSync, rmSync, statSync, statfsSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

const MiB = 1024 ** 2,
  day = 86400000
const dir = path.resolve(process.env.DATA_DIR || 'data')
const assets = path.join(import.meta.dirname, 'public')
// The authenticated Cloud preview displays the application in a cross-site iframe.
const embeddedPreview = process.argv.includes('--preview') && process.env.NODE_ENV !== 'production'
const quota = Number(process.env.STORAGE_GB || 10) * 1024 ** 3
if (!Number.isFinite(quota) || quota <= 0) throw Error('Invalid STORAGE_GB')
process.umask(0o077)
mkdirSync(dir, { recursive: true })
const db = new DatabaseSync(path.join(dir, 'index.sqlite'))
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS albums(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, password TEXT, ticket TEXT,
    days INTEGER NOT NULL, expires INTEGER NOT NULL, ready INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS media(
    album TEXT REFERENCES albums(id) ON DELETE CASCADE,
    idx INTEGER, name TEXT NOT NULL, size INTEGER NOT NULL, type TEXT,
    offset INTEGER DEFAULT 0, PRIMARY KEY(album,idx)
  );
`)
const get = (sql, ...args) => db.prepare(sql).get(...args)
const run = (sql, ...args) => db.prepare(sql).run(...args)
const files = (id) =>
  db.prepare('SELECT idx,name,size,type,offset FROM media WHERE album=? ORDER BY idx').all(id)
const disk = (id, idx) => path.join(dir, id, String(idx))
const token = () => randomBytes(24).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const derive = promisify(scrypt)
const busy = new Set()
function check(ok, status = 400, message = 'Проверьте параметры запроса') {
  if (!ok) throw Object.assign(Error(message), { status })
}
function cleanup() {
  for (const { id } of db.prepare('SELECT id FROM albums WHERE expires<=?').all(Date.now())) {
    if (busy.has(id)) continue
    try {
      rmSync(path.join(dir, id), { recursive: true, force: true })
      run('DELETE FROM albums WHERE id=?', id)
    } catch {
      console.error('Cleanup failed, will retry')
    }
  }
}
cleanup()
setInterval(cleanup, 60000).unref()

// Limit expensive actions. TRUST_PROXY=1 requires a reverse proxy that replaces X-Real-IP.
const limits = new Map()
function limit(req, action, allowed) {
  const ip = (process.env.TRUST_PROXY === '1' && req.headers['x-real-ip']) || req.socket.remoteAddress
  const key = action + ip
  let entry = limits.get(key)
  if (!entry || entry.until < Date.now()) {
    entry = { count: 0, until: Date.now() + 600000 }
    limits.set(key, entry)
  }
  check(++entry.count <= allowed, 429, 'Слишком много попыток. Попробуйте через 10 минут.')
}
setInterval(() => {
  for (const [k, v] of limits) if (v.until < Date.now()) limits.delete(k)
}, 600000).unref()
let hashing = 0
async function hashPassword(value, id) {
  check(
    typeof value === 'string' && value.length >= 6 && value.length <= 128,
    400,
    'Пароль должен содержать от 6 до 128 символов',
  )
  check(hashing < 4, 503, 'Сервер занят. Попробуйте ещё раз.')
  hashing++
  try {
    return await derive(value, id, 32)
  } finally {
    hashing--
  }
}
async function body(req, max = 16384) {
  const size = Number(req.headers['content-length'])
  check(Number.isSafeInteger(size) && size > 0 && size <= max, 413, 'Недопустимый размер запроса')
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const buffer = Buffer.concat(chunks)
  check(buffer.length === size)
  if (max !== 16384) return buffer
  try {
    return JSON.parse(buffer) ?? {}
  } catch {
    check(false)
  }
}
function json(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(value))
}
function detect(b) {
  const starts = (s, at = 0) => b.subarray(at, at + s.length).toString('latin1') === s
  if (starts('\xff\xd8\xff')) return 'image/jpeg'
  if (starts('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (starts('GIF89a') || starts('GIF87a')) return 'image/gif'
  if (starts('RIFF') && starts('WEBP', 8)) return 'image/webp'
  if (starts('\x1a\x45\xdf\xa3') && b.subarray(0, 512).includes('webm')) return 'video/webm'
  if (starts('ftyp', 4)) {
    const brand = b.subarray(8, 12).toString('latin1')
    if (/^(avif|avis)$/.test(brand)) return 'image/avif'
    if (/^(heic|heix|hevc|mif1|msf1)$/.test(brand)) return 'image/heic'
    if (brand === 'qt  ') return 'video/quicktime'
    if (/^(iso.|mp4.|M4V |avc1|dash|MSNV|3gp.)$/.test(brand)) return 'video/mp4'
  }
  check(false, 415, 'Формат файла не поддерживается или файл повреждён')
}
async function create(req, res) {
  limit(req, 'new', 40)
  const { items, days, password } = await body(req)
  check([1, 3, 7, 30].includes(days) && Array.isArray(items) && items.length > 0 && items.length <= 20)
  let total = 0
  for (const item of items) {
    check(item && typeof item.name === 'string' && item.name.length > 0 && item.name.length <= 255)
    check(
      Number.isSafeInteger(item.size) && item.size > 0 && item.size <= 500 * MiB,
      413,
      'Максимум 500 МБ на файл',
    )
    total += item.size
  }
  const id = token(),
    owner = token()
  const hash = password ? (await hashPassword(password, id)).toString('hex') : null
  check(
    get('SELECT coalesce(sum(size),0) AS used FROM media').used + total <= quota,
    507,
    'В хранилище недостаточно места',
  )
  const { bavail, bsize } = statfsSync(dir)
  const { reserved } = get('SELECT coalesce(sum(size-offset),0) AS reserved FROM media')
  check(total + reserved + 128 * MiB <= bavail * bsize, 507, 'На диске недостаточно места')
  mkdirSync(path.join(dir, id))
  db.exec('BEGIN')
  try {
    run(
      'INSERT INTO albums(id,owner,password,ticket,days,expires) VALUES (?,?,?,?,?,?)',
      id,
      digest(owner),
      hash,
      hash ? token() : null,
      days,
      Date.now() + day,
    )
    items.forEach(({ name, size }, idx) =>
      run(
        'INSERT INTO media(album,idx,name,size) VALUES(?,?,?,?)',
        id,
        idx,
        name.toWellFormed().replace(/[\x00-\x1f\x7f/\\\u202a-\u202e\u2066-\u2069]/g, '_'),
        size,
      ),
    )
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  json(res, { id, owner }, 201)
}

async function writeChunk(req, res, a, idx) {
  const id = a.id
  check(busy.size < 24, 503, 'Сервер занят')
  check(!busy.has(id) && !a.ready, 409)
  const file = get('SELECT * FROM media WHERE album=? AND idx=?', id, idx)
  check(file && Number(req.headers['upload-offset']) === file.offset, 409)
  const length = Number(req.headers['content-length'])
  check(length <= file.size - file.offset && (length >= 65536 || file.offset + length === file.size), 413)
  busy.add(id)
  try {
    const data = await body(req, 4 * MiB)
    const type = file.type || detect(data)
    if (!file.type) {
      const ext = path.extname(file.name).slice(1).toLowerCase()
      const valid = {
        'image/jpeg': ['jpeg', 'jpg'],
        'image/png': ['png'],
        'image/webp': ['webp'],
        'image/avif': ['avif'],
        'image/gif': ['gif'],
        'image/heic': ['heic', 'heif'],
        'video/quicktime': ['mov'],
        'video/mp4': ['mp4', 'm4v', 'mov'],
        'video/webm': ['webm'],
      }[type]
      if (!valid.includes(ext)) {
        run('UPDATE media SET name=? WHERE album=? AND idx=?', file.name + '.' + valid[0], id, idx)
      }
    }
    const handle = await open(disk(id, idx), file.offset ? 'r+' : 'w')
    try {
      let written = 0
      while (written < data.length) {
        const { bytesWritten } = await handle.write(
          data,
          written,
          data.length - written,
          file.offset + written,
        )
        if (!bytesWritten) throw Error('Write failed')
        written += bytesWritten
      }
      await handle.datasync()
    } finally {
      await handle.close()
    }
    const offset = file.offset + data.length
    run('UPDATE media SET offset=?,type=? WHERE album=? AND idx=?', offset, type, id, idx)
    run('UPDATE albums SET expires=? WHERE id=?', Date.now() + day, id)
    json(res, { offset })
  } finally {
    busy.delete(id)
  }
}

async function serveMedia(req, res, a, idx, download) {
  const file = get('SELECT * FROM media WHERE album=? AND idx=?', a.id, idx)
  check(file, 404)
  const { name, type, size } = file
  let start = 0,
    end = size - 1
  const range = req.headers.range
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range)
    res.setHeader('Content-Range', 'bytes */' + size)
    check(m && (m[1] || m[2]), 416)
    if (!m[1]) start = Math.max(0, size - Number(m[2]))
    else {
      start = Number(m[1])
      if (m[2]) end = Math.min(end, Number(m[2]))
    }
    check(start <= end, 416)
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
  }
  res.writeHead(range ? 206 : 200, {
    'Accept-Ranges': 'bytes',
    'Content-Type': type,
    'Content-Length': end - start + 1,
    'Content-Disposition':
      (download ? 'attachment' : 'inline') +
      "; filename*=UTF-8''" +
      encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16)),
    'Content-Security-Policy': "default-src 'none'; sandbox",
  })
  if (req.method === 'HEAD') return res.end()
  await pipeline(createReadStream(disk(a.id, idx), { start, end }), res)
}
const mime = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  txt: 'text/plain',
}
const staticFiles = new Set(readdirSync(assets))
async function route(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'private, no-store')
  const { pathname, searchParams } = new URL(req.url, 'http://localhost')
  const method = req.method,
    read = method === 'GET' || method === 'HEAD'
  const asset = pathname === '/' || /^\/s\/[\w-]{32}$/.test(pathname) ? 'index.html' : pathname.slice(1)
  const previewPage = embeddedPreview && read && asset === 'index.html'
  res.setHeader('Cross-Origin-Resource-Policy', previewPage ? 'cross-origin' : 'same-origin')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'" +
      (previewPage ? '' : "; frame-ancestors 'none'"),
  )
  if (!read) check(req.headers['x-kadr'] === '1' && req.headers['sec-fetch-site'] !== 'cross-site', 403)
  if (read && staticFiles.has(asset)) {
    const filename = path.join(assets, asset)
    if (asset !== 'index.html') res.setHeader('Cache-Control', 'public, max-age=3600')
    res.writeHead(200, {
      'Content-Type': mime[asset.split('.').pop()],
      'Content-Length': statSync(filename).size,
    })
    if (method === 'HEAD') return res.end()
    return pipeline(createReadStream(filename), res)
  }
  if (pathname === '/api/albums' && method === 'POST') return create(req, res)
  const match = /^\/api\/albums\/([\w-]{32})(?:\/(\d{1,2}|finish|unlock))?$/.exec(pathname)
  check(match, 404, 'Страница не найдена')
  const [, id, action] = match
  const a = get('SELECT * FROM albums WHERE id=? AND expires>?', id, Date.now())
  const missing = 'Ссылка недействительна или срок хранения истёк'
  check(a, 404, missing)
  const owner = a.owner === digest(req.headers['x-kadr-owner'] || '')
  if (method === 'DELETE' && owner && !action) {
    check(!busy.has(id), 409, 'Остановите загрузку перед удалением')
    run('UPDATE albums SET expires=0 WHERE id=?', id)
    cleanup()
    return json(res, { ok: true })
  }
  if (!a.ready) {
    check(owner, 404, missing)
    if (method === 'PATCH' && /^\d+$/.test(action)) return writeChunk(req, res, a, Number(action))
    if (method === 'POST' && action === 'finish') {
      check(!busy.has(id) && files(id).every((f) => f.offset === f.size), 409)
      a.expires = Date.now() + a.days * day
      a.ready = 1
      run('UPDATE albums SET expires=?, ready=1 WHERE id=?', a.expires, id)
    }
  }
  if (a.ready && a.password && !owner) {
    const cookie = 'kadr_' + id + '=' + a.ticket
    if (method === 'POST' && action === 'unlock') {
      limit(req, 'password', 12)
      const { password } = await body(req)
      check(
        timingSafeEqual(await hashPassword(password, id), Buffer.from(a.password, 'hex')),
        403,
        'Неверный пароль',
      )
      const secure = process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https'
      const attributes = embeddedPreview
        ? 'SameSite=None; Secure; Partitioned'
        : 'SameSite=Strict' + (secure ? '; Secure' : '')
      res.setHeader(
        'Set-Cookie',
        cookie + '; HttpOnly; Path=/api/albums/' + id + '; Max-Age=43200; ' + attributes,
      )
      return json(res, { ok: true })
    }
    check((req.headers.cookie || '').split(/;\s*/).includes(cookie), 401, 'Нужен пароль')
  }
  if ((read && !action) || (owner && method === 'POST' && action === 'finish')) {
    return json(res, { ready: !!a.ready, expires: a.expires, items: files(id), protected: !!a.password })
  }
  if (read && a.ready && /^\d+$/.test(action))
    return serveMedia(req, res, a, Number(action), searchParams.has('download'))
  check(false, 403, 'Нет доступа')
}

const server = http.createServer((req, res) =>
  route(req, res).catch((e) => {
    if (res.headersSent || res.destroyed) return res.destroy()
    if (!e.status) console.error('Request failed:', e.code || e.name)
    json(res, { error: e.status ? e.message : 'Сбой сервера. Повторите попытку.' }, e.status || 500)
  }),
)
server.requestTimeout = 300000
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () =>
  console.log('Сайт «Сливы Гио» слушает порт', server.address().port),
)
