import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'

const dir = mkdtempSync(path.resolve('.test-'))
const photo = readFileSync('public/lake.jpg')
let server, api
async function start(args = [], environment = 'test') {
  server = spawn(process.execPath, ['server.js', ...args], {
    env: { ...process.env, NODE_ENV: environment, PORT: '0', DATA_DIR: dir, STORAGE_GB: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const [line] = await once(server.stdout, 'data')
  const port = Number(String(line).trim().split(' ').pop())
  api = 'http://127.0.0.1:' + port + '/api/albums'
}
async function stop() {
  const done = once(server, 'exit')
  server.kill()
  await done
}
before(() => start())
after(async () => {
  await stop()
  rmSync(dir, { recursive: true, force: true })
})
function call(url, method = 'GET', body, owner, extra = {}) {
  const headers = { 'X-Kadr': '1', ...extra }
  if (owner) headers['X-Kadr-Owner'] = owner
  return fetch(url, { headers, method, body: Buffer.isBuffer(body) ? body : JSON.stringify(body) })
}
async function create(size = photo.length, password = '', name = 'лето.jpg') {
  const res = await call(api, 'POST', { items: [{ name, size }], days: 7, password })
  assert.equal(res.status, 201)
  const { id, owner } = await res.json()
  return { id, url: api + '/' + id, owner }
}
const patch = (url, owner, body, offset = 0) =>
  call(url + '/0', 'PATCH', body, owner, { 'Upload-Offset': String(offset) })

test('Ограничение размера, срока и прямых запросов с чужого сайта', async () => {
  for (const size of [0, -1, 524288001]) {
    const r = await call(api, 'POST', { items: [{ size, name: 'a' }], days: 7 })
    assert.equal(r.status, 413)
  }
  assert.equal((await call(api, 'POST', { items: [{ size: 20, name: 'a' }], days: 365 })).status, 400)
  assert.equal((await fetch(api, { method: 'POST' })).status, 403)
  const { url, owner } = await create(524288000)
  assert.equal((await call(url, 'DELETE', null, owner)).status, 200)
})
test('Незавершённые файлы закрыты, данные сохраняются между запусками', async () => {
  const data = Buffer.concat([photo, Buffer.alloc(50000)])
  const { url, owner } = await create(data.length)
  assert.equal((await call(url)).status, 404)
  assert.equal((await patch(url, 'wrong', data)).status, 404)
  assert.equal((await patch(url, owner, data.subarray(0, 65536))).status, 200)
  assert.equal((await call(url + '/finish', 'POST', null, owner)).status, 409)
  assert.equal((await call(url + '/0')).status, 404)
  await stop()
  await start()
  const current = api + '/' + url.split('/').pop()
  assert.equal((await (await call(current, 'GET', undefined, owner)).json()).items[0].offset, 65536)
  assert.equal((await patch(current, owner, data)).status, 409)
  assert.equal((await patch(current, owner, data.subarray(65536), 65536)).status, 200)
  assert.equal((await call(current + '/finish', 'POST', null, owner)).status, 200)
  assert.deepEqual(Buffer.from(await (await call(current + '/0')).arrayBuffer()), data)
  const part = await fetch(current + '/0', { headers: { Range: 'bytes=3-20' } })
  assert.equal(part.status, 206)
  assert.deepEqual(Buffer.from(await part.arrayBuffer()), data.subarray(3, 21))
  assert.equal((await fetch(current + '/0', { headers: { Range: 'bytes=1000000-' } })).status, 416)
  assert.equal((await call(current, 'DELETE')).status, 403)
  assert.equal((await call(current, 'DELETE', null, owner)).status, 200)
  assert.equal((await call(current + '/0')).status, 404)
})
test('Пароль закрывает метаданные, оригинал и запросы диапазона', async () => {
  const { url, owner } = await create(photo.length, '123456', 'bad.exe')
  await patch(url, owner, photo)
  await call(url + '/finish', 'POST', null, owner)
  assert.equal((await call(url)).status, 401)
  assert.equal((await fetch(url + '/0?download', { headers: { Range: 'bytes=-5' } })).status, 401)
  assert.equal((await call(url + '/unlock', 'POST', { password: '654321' })).status, 403)
  const response = await call(url + '/unlock', 'POST', { password: '123456' })
  const cookie = response.headers.get('set-cookie').split(';')[0]
  const download = await fetch(url + '/0?download', { headers: { cookie } })
  assert.equal(download.status, 200)
  assert.match(download.headers.get('content-disposition'), /bad.exe.jpeg$/)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), photo)
})
test('Проверка сигнатуры и удаление просроченных данных', async () => {
  const { url, owner, id } = await create()
  assert.equal((await patch(url, owner, Buffer.alloc(photo.length))).status, 415)
  await patch(url, owner, photo)
  await call(url + '/finish', 'POST', null, owner)
  await stop()
  const db = new DatabaseSync(path.join(dir, 'index.sqlite'))
  db.prepare('UPDATE albums SET expires=0 WHERE id=?').run(id)
  db.close()
  await start()
  assert.equal((await call(api + '/' + id)).status, 404)
  assert.equal(existsSync(path.join(dir, id)), false)
})

test('Встраивание доступно только для HTML в режиме предпросмотра', async () => {
  const policy = async (url) => (await fetch(new URL(url, api))).headers.get('content-security-policy')
  const denied = /frame-ancestors 'none'/
  assert.match(await policy('/'), denied)
  await stop()
  await start(['--preview'])
  assert.doesNotMatch(await policy('/'), denied)
  assert.doesNotMatch(await policy('/s/' + 'a'.repeat(32)), denied)
  assert.match(await policy('/api/albums'), denied)
  assert.match(await policy('/app.js'), denied)
  await stop()
  await start(['--preview'], 'production')
  assert.match(await policy('/'), denied)
})
