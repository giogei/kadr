'use strict'
const $ = (selector) => document.querySelector(selector)
const icons = {
  share:
    'M8.6 10.1 16 6m-7.4 8L16 18M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  upload: 'M12 16V3m-6 6 6-6 6 6M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  download: 'M12 3v13m-6-6 6 6 6-6M3 16v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.7 2.45Q12 12.5 12 14m0 3h.01',
  folder: 'M2 7V6a2 2 0 0 1 2-2h5l2.5 2.5H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2.5',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1M12 14v3',
  down: 'm6 9 6 6 6-6',
  x: 'M6 6l12 12M6 18 18 6',
  plus: 'M5 12h14M12 5v14',
  check: 'm4 12 5 5L20 6',
  copy: 'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2M4 16q-1 0-1-2V5q0-2 2-2h9q2 0 2 1',
  trash: 'M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 5v5m4-5v5',
  video: 'M2 5h14v14H2zM16 10l6-4v12l-6-4',
}
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`
document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)))

const dialog = $('#dialog'),
  content = $('#content'),
  home = $('#home'),
  viewer = $('#viewer')
const stage = $('#stage'),
  drop = $('#drop'),
  picker = $('#picker'),
  settings = $('#settings')
const MiB = 1024 ** 2
const sizes = (n) =>
  n < 1024
    ? n + ' Б'
    : n < MiB
      ? Math.ceil(n / 1024) + ' КБ'
      : (n / MiB).toLocaleString('ru', { maximumFractionDigits: 1 }) + ' МБ'
const date = (n) =>
  new Date(n).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const esc = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const dayText = (d) => d + ' ' + (d === 1 ? 'день' : d === 3 ? 'дня' : 'дней')
const total = (list) => list.reduce((sum, f) => sum + f.size, 0)
const title = (list) => list[0].name + (list.length > 1 ? ' и ещё ' + (list.length - 1) : '')
const iconButton = (i, label) =>
  `<button class="icon" title="${label}" aria-label="${label}">${icon(i)}</button>`
let days = 7,
  password = '',
  queue = [],
  busy = false,
  mode = 'select',
  timer
function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => (el.hidden = true), 4500)
}
function modal(title, html) {
  $('#modalTitle').textContent = title
  content.innerHTML = html
  if (!dialog.open) dialog.showModal()
}
$('#close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target !== dialog) return
  const b = dialog.getBoundingClientRect()
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close()
}

$('#expiry').onclick = () => {
  modal(
    'Срок хранения',
    [1, 3, 7, 30]
      .map(
        (d) =>
          `<button class="option ${d === days ? 'chosen' : ''}" data-days="${d}">${dayText(d)}${days === d ? icon('check') : ''}</button>`,
      )
      .join(''),
  )
  content.querySelectorAll('button').forEach(
    (el) =>
      (el.onclick = () => {
        days = +el.dataset.days
        $('#expiry span').textContent = 'Хранить ' + dayText(days)
        dialog.close()
      }),
  )
}
function setAccess(value) {
  password = value
  $('#access span').textContent = value ? 'По паролю' : 'Без пароля'
  dialog.close()
}
function passwordForm(label) {
  return `<form><input type="password" placeholder="Минимум 8 символов" aria-label="Пароль" autocomplete="off" minlength="8" maxlength="128" required><p class="error" role="alert"></p><button class="primary">${label}</button></form>`
}
$('#access').onclick = () => {
  modal(
    'Защита файлов',
    `
    <button class="option ${password ? '' : 'chosen'}" id="link">Без пароля ${password ? '' : icon('check')}</button>
    <button class="option ${password ? 'chosen' : ''}" id="pass">Зашифровать паролем ${password ? icon('check') : ''}</button>
    <div id="setup" class="stack" hidden><p>Задайте уникальный пароль. Без него восстановить файлы не получится.</p>${passwordForm('Сохранить пароль')}</div>`,
  )
  $('#link').onclick = () => setAccess('')
  $('#pass').onclick = () => {
    $('#setup').hidden = false
    $('#setup input').focus()
  }
  $('#setup form').onsubmit = (e) => {
    e.preventDefault()
    setAccess($('#setup input').value)
  }
}

const previews = []
function release() {
  previews.forEach((url) => URL.revokeObjectURL(url))
  previews.length = 0
}
function select() {
  release()
  mode = 'select'
  settings.hidden = false
  stage.hidden = !queue.length
  drop.hidden = !!queue.length
  stage.innerHTML = ''
  if (!queue.length) return
  stage.innerHTML = `<div class="heading"><h2>Файлы (${queue.length})</h2><button id="more">${icon('plus')}Добавить</button></div><div class="list"></div>
    <div class="actions"><button class="secondary" id="reset">Отменить</button>
    <button class="primary" id="send">${icon('upload')}Сохранить · ${sizes(total(queue))}</button></div>`
  queue.forEach((f, i) => {
    const row = document.createElement('div')
    row.className = 'row'
    const isImage = f.type.startsWith('image/') && !/hei[cf]/i.test(f.type)
    let preview = '<div class="thumb">' + icon(f.type.startsWith('video/') ? 'video' : 'folder') + '</div>'
    if (isImage) {
      const url = URL.createObjectURL(f)
      previews.push(url)
      preview = `<img class="thumb" alt="" loading="lazy" src="${url}">`
    }
    row.innerHTML =
      preview +
      `<div class="grow"><b class="cut">${esc(f.name)}</b><small>${sizes(f.size)}</small></div>` +
      iconButton('x', 'Убрать файл')
    row.querySelector('button').onclick = () => {
      queue.splice(i, 1)
      select()
    }
    $('#stage .list').append(row)
  })
  $('#more').onclick = () => picker.click()
  $('#reset').onclick = () => {
    queue = []
    select()
  }
  stage.insertAdjacentHTML(
    'beforeend',
    '<p class="local-info">Файлы сохранятся на этом устройстве. Ссылки для других людей не создаются.</p>',
  )
  $('#send').onclick = saveSelection
}
function add(input) {
  const list = Array.from(input)
  if (mode !== 'select' || !list.length) return
  if (list.length + queue.length > 20) return toast('За один раз можно выбрать до 20 файлов')
  for (const f of list) {
    if (f.size > 500 * MiB || !f.size) return toast('Выбирайте непустые файлы до 500 МБ каждый')
    if (
      !/\.(jpe?g|png|gif|webp|avif|heic|heif|webm|mov|mp4|m4v)$/i.test(f.name) &&
      !/^(image\/(png|jpeg|gif|webp|avif|hei[cf])|video\/(mp4|webm|quicktime))$/.test(f.type)
    )
      return toast('Выберите фото или видео поддерживаемого формата')
  }
  queue.push(...list)
  select()
}
picker.onchange = () => {
  add(picker.files)
  picker.value = ''
}
drop.onclick = () => picker.click()
window.addEventListener('paste', (e) => {
  if (!dialog.open) add(e.clipboardData.files)
})
window.ondragover = (e) => {
  e.preventDefault()
  if (!dialog.open && mode === 'select') home.classList.add('drag')
}
window.ondragleave = (e) => {
  if (!e.relatedTarget) home.classList.remove('drag')
}
window.ondrop = (e) => {
  e.preventDefault()
  home.classList.remove('drag')
  if (!dialog.open) add(e.dataTransfer.files)
}

$('#help').onclick = () =>
  modal(
    'Как это работает',
    `
  <p><b>1. Выберите фото или видео.</b> Поддерживается до 20 файлов по 500 МБ каждый. Можно перетащить их сюда или вставить из буфера обмена.</p>
  <p><b>2. Сохраните на устройстве.</b> Выберите срок хранения и, если нужно, задайте пароль. Копии останутся в этом профиле браузера.</p>
  <p><b>3. Откройте «Мои файлы».</b> Локальные ссылки работают только в этом браузере по тому же адресу. На другом устройстве они не откроются.</p>
  <p><b>4. Поделитесь оригиналом.</b> Если устройство поддерживает отправку файлов, в просмотре появится кнопка «Поделиться». Также можно скачать оригинал и отправить его самостоятельно.</p>`,
  )
$('#privacy').onclick = () =>
  modal(
    'Конфиденциальность',
    `
  <p>Эта версия хранит файлы в браузере (IndexedDB). Сайт не отправляет выбранные фото или видео в GitHub или другие сервисы. При открытии страницы GitHub Pages получает обычный запрос, включая IP-адрес.</p>
  <p>Без пароля любой с доступом к этому профилю браузера может посмотреть файлы. Другие страницы на том же домене тоже могут иметь доступ к хранилищу. Пароль шифрует содержимое и имена файлов. Количество файлов, срок и объём остаются видимыми.</p>
  <p>Истёкшие записи удаляются, пока сайт открыт, либо при следующем запуске. Очистка данных браузера, нехватка места или закрытие приватного окна могут привести к потере копий.</p>
  <p>Скачанные или отправленные через меню устройства оригиналы не защищаются этим паролем. В них могут оставаться координаты и другие метаданные.</p>`,
  )
$('#terms').onclick = () =>
  modal(
    'Условия использования',
    `
  <p>Сохраняйте только материалы, которыми вправе пользоваться. Не отправляйте чужие личные данные без согласия.</p>
  <p>Храните оригиналы отдельно. Сайт не делает резервных копий и не может восстановить пароль. Удаление в браузере не затрагивает сохранённые на устройстве оригиналы и файлы у получателей.</p>`,
  )

const links = $('#my-links')
const list = $('#link-list')
const storeName = 'albums'
let db,
  albums = [],
  revision = 0,
  shown = null,
  expiryTimer
const urls = []
const channel =
  location.protocol === 'https:' && window.BroadcastChannel
    ? new BroadcastChannel('slivy-gio:' + location.pathname)
    : null

function openDatabase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('slivy-gio-local-v1:' + location.pathname.replace(/index\.html$/, ''), 1)
    req.onupgradeneeded = () => req.result.createObjectStore(storeName, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
function access(operation, write = false) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, write ? 'readwrite' : 'readonly')
    const req = operation(tx.objectStore(storeName))
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = () => reject(tx.error || Error('Storage unavailable'))
  })
}
function storageFailure(error) {
  return error?.name === 'QuotaExceededError'
    ? 'Недостаточно места в браузере. Освободите место или выберите меньше файлов.'
    : 'Хранилище недоступно. Разрешите сайту сохранять данные или откройте страницу в обычной вкладке браузера.'
}
function localRef(id) {
  return '#local-' + id
}
function clearViewer() {
  viewer.replaceChildren()
  urls.forEach((url) => URL.revokeObjectURL(url))
  urls.length = 0
}
function mediaURL(blob) {
  const url = URL.createObjectURL(blob)
  urls.push(url)
  return url
}
async function refresh() {
  if (!db) return
  const rows = await access((store) => store.getAll())
  const now = Date.now()
  albums = rows.filter((a) => a.expires > now).sort((a, b) => b.created - a.created)
  for (const a of rows) if (a.expires <= now) await access((store) => store.delete(a.id), true)
  clearTimeout(expiryTimer)
  if (albums.length) {
    const next = Math.min(...albums.map((a) => a.expires))
    expiryTimer = setTimeout(
      () => refresh().catch((e) => toast(storageFailure(e))),
      Math.min(2147483647, Math.max(1, next - Date.now() + 1)),
    )
  }
  renderList()
  if (shown && !albums.some((a) => a.id === shown)) route()
}
function renderList() {
  links.hidden = mode === 'viewer' || !albums.length
  list.replaceChildren()
  for (const album of albums) {
    const row = document.createElement('li')
    row.className = 'row'
    const ref = localRef(album.id)
    const label = album.salt ? 'Защищённые файлы (' + album.files.length + ')' : album.label
    row.innerHTML = `<a class="thumb" href="${ref}" aria-label="Посмотреть">${icon(album.salt ? 'lock' : album.video ? 'video' : 'folder')}</a>
      <div class="grow"><b class="cut">${esc(label)}</b><small>До ${date(album.expires)} · ${sizes(album.size)}</small>
      <a class="upload-url" href="${ref}">Открыть в браузере</a></div>
      ${iconButton('trash', 'Удалить')}`
    if (!album.salt && album.thumb) {
      const cover = new Image(60, 60)
      cover.alt = ''
      cover.src = album.thumb
      row.querySelector('.thumb').replaceChildren(cover)
    }
    const del = row.querySelector('button')
    del.classList.add('remove')
    del.onclick = () => confirmDelete(album)
    list.append(row)
  }
}
function confirmDelete(album) {
  modal(
    'Удалить из браузера?',
    '<p>Сохранённые здесь копии будут удалены. Исходные файлы на устройстве останутся.</p><div class="actions"><button class="secondary">Отмена</button><button class="danger">Удалить</button></div>',
  )
  $('#content .secondary').onclick = () => dialog.close()
  $('#content .danger').onclick = async () => {
    dialog.close()
    try {
      await access((store) => store.delete(album.id), true)
      if (shown === album.id) location.hash = ''
      await refresh()
      channel?.postMessage('update')
      toast('Копии удалены')
    } catch (e) {
      toast(storageFailure(e))
    }
  }
}
$('#history').onclick = () => {
  if (!albums.length) return modal('Мои файлы', '<p>Здесь появятся файлы, сохранённые в этом браузере.</p>')
  if (mode === 'viewer') location.hash = ''
  requestAnimationFrame(() => links.scrollIntoView({ block: 'start' }))
}
async function thumbnail(file) {
  if (!file || file.size > 24 * MiB) return
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
    const edge = Math.min(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 112
    canvas
      .getContext('2d')
      .drawImage(bitmap, (bitmap.width - edge) / 2, (bitmap.height - edge) / 2, edge, edge, 0, 0, 112, 112)
    return canvas.toDataURL('image/jpeg', 0.76)
  } catch {
    return undefined
  } finally {
    bitmap?.close()
  }
}

// Each album has a separate random salt. AAD binds each chunk to its position.
const encoder = new TextEncoder()
const chunkSize = 4 * MiB
async function derive(secret, salt) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
async function seal(key, bytes, label) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(label) },
    key,
    bytes,
  )
  return new Blob([iv, ciphertext])
}
async function unseal(key, blob, label) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: encoder.encode(label) },
    key,
    bytes.subarray(12),
  )
}
async function pack(file, key, label, progress) {
  if (!key) {
    progress(file.size)
    return file.slice(0, file.size, file.type)
  }
  const parts = []
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const part = file.slice(offset, offset + chunkSize)
    parts.push(await seal(key, await part.arrayBuffer(), label + ':' + offset))
    progress(part.size)
  }
  return new Blob(parts)
}
async function unpack(blob, key, label, meta, valid) {
  if (!key) return new File([blob], meta.name, { type: meta.type })
  const parts = []
  let pos = 0
  for (let offset = 0; offset < meta.size; offset += chunkSize) {
    if (!valid()) throw Error('Closed')
    const end = pos + Math.min(chunkSize, meta.size - offset) + 28
    parts.push(new Blob([await unseal(key, blob.slice(pos, end), label + ':' + offset)]))
    pos = end
  }
  return new File(parts, meta.name, { type: meta.type })
}
function resetSettings() {
  password = ''
  days = 7
  $('#access span').textContent = 'Без пароля'
  $('#expiry span').textContent = 'Хранить 7 дней'
}
async function saveSelection() {
  if (busy || !queue.length) return
  if (!db) return toast(storageFailure())
  busy = true
  mode = 'saving'
  release()
  settings.hidden = true
  stage.innerHTML =
    '<div class="result"><h2>Сохраняем в браузере…</h2><progress max="1" value="0"></progress><p class="muted" role="status">Не закрывайте вкладку</p></div>'
  try {
    const size = total(queue)
    const storage = await navigator.storage?.estimate?.().catch(() => null)
    if (storage && storage.quota - storage.usage < size)
      throw new DOMException('Storage', 'QuotaExceededError')
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
    const salt = password ? crypto.getRandomValues(new Uint8Array(16)) : null
    if (salt && !crypto.subtle) throw Error('crypto')
    const key = salt ? await derive(password, salt) : null
    const metadata = queue.map(({ name, type, size }) => ({ name, type, size }))
    const manifest = key ? await seal(key, encoder.encode(JSON.stringify(metadata)), id) : metadata
    const files = []
    let written = 0
    const bar = $('#stage progress')
    for (const [index, file] of queue.entries()) {
      files.push(
        await pack(file, key, id + ':' + index, (bytes) => {
          written += bytes
          bar.value = (0.95 * written) / size
        }),
      )
    }
    const image = queue.find((f) => f.type.startsWith('image/'))
    const created = Date.now()
    const album = { id, salt, manifest, files, size, created, expires: created + days * 86400000 }
    if (!key) {
      album.label = title(queue)
      album.thumb = await thumbnail(image)
      album.video = !image
    }
    await access((store) => store.add(album), true)
    queue = []
    resetSettings()
    await refresh()
    channel?.postMessage('update')
    toast('Сохранено в этом браузере')
  } catch (e) {
    toast(e.message === 'crypto' ? 'Для шифрования откройте сайт через HTTPS.' : storageFailure(e))
  } finally {
    busy = false
    select()
    route()
  }
}
function showFile(file, parent) {
  const src = mediaURL(file)
  const isVideo = file.type.startsWith('video/') || /\.(webm|mov|mp4|m4v)$/i.test(file.name)
  const media = document.createElement(isVideo ? 'video' : 'img')
  media.controls = true
  media.playsInline = true
  media.preload = 'metadata'
  media.alt = file.name
  media.onerror = () => {
    const fallback = document.createElement('p')
    fallback.className = 'muted'
    fallback.textContent = 'Предпросмотр недоступен. Скачайте оригинал для просмотра.'
    media.replaceWith(fallback)
  }
  media.src = src
  const article = document.createElement('article')
  article.append(media)
  article.insertAdjacentHTML(
    'beforeend',
    `<div class="row"><div class="grow"><b class="cut">${esc(file.name)}</b><small>${sizes(file.size)}</small></div>
    <div class="viewer-actions"><a class="secondary" href="${src}" download="${esc(file.name)}">${icon('download')}Скачать</a></div></div>`,
  )
  if (navigator.canShare?.({ files: [file] })) {
    const send = document.createElement('button')
    send.className = 'icon'
    send.setAttribute('aria-label', 'Поделиться оригиналом')
    send.title = 'Поделиться оригиналом'
    send.innerHTML = icon('share')
    send.onclick = async () => {
      try {
        await navigator.share({ files: [file] })
      } catch (e) {
        if (e.name !== 'AbortError') toast('Отправка недоступна. Скачайте оригинал.')
      }
    }
    article.querySelector('.viewer-actions').prepend(send)
  }
  parent.append(article)
}
async function openAlbum(album, secret, version) {
  const valid = () => version === revision && album.expires > Date.now()
  try {
    const key = album.salt ? await derive(secret, album.salt) : null
    const metadata = key
      ? JSON.parse(new TextDecoder().decode(await unseal(key, album.manifest, album.id)))
      : album.manifest
    if (!valid()) return
    clearViewer()
    viewer.innerHTML = `<div class="heading"><div class="grow"><h2>Мои файлы</h2><small>До ${date(album.expires)} · ${sizes(album.size)}</small></div><a href="#" class="secondary">Назад</a></div>
      <p class="local-info">Эта ссылка открывается только в вашем браузере. Скачивание и отправка создают копию без пароля.</p>
      <div id="media"></div><p class="muted" id="reading">Открываем файлы…</p>`
    for (const [index, blob] of album.files.entries()) {
      const file = await unpack(blob, key, album.id + ':' + index, metadata[index], valid)
      if (!valid()) return
      showFile(file, $('#media'))
    }
    $('#reading').remove()
  } catch {
    if (!valid()) return
    if ($('#viewer form')) {
      $('#viewer .error').textContent = 'Неверный пароль или файл повреждён'
      $('#viewer button').disabled = false
    } else if ($('#reading')) $('#reading').textContent = 'Не удалось открыть оригинал.'
  }
}
function route() {
  if (busy) return
  const version = ++revision
  clearViewer()
  const ref = location.hash
  const id = ref.startsWith('#local-') ? ref.slice(7) : null
  shown = null
  viewer.hidden = !id
  home.hidden = !!id
  mode = id ? 'viewer' : 'select'
  renderList()
  if (!id) return
  window.scrollTo(0, 0)
  const album = albums.find((row) => row.id === id && row.expires > Date.now())
  if (!album) {
    viewer.innerHTML =
      '<div class="result"><h2>Файлы недоступны</h2><p class="muted">Эта ссылка работает только в том браузере, где сохранены файлы, и только до окончания срока хранения.</p><a class="primary" href="#">На главную</a></div>'
    return
  }
  shown = id
  if (!album.salt) return openAlbum(album, null, version)
  viewer.innerHTML =
    '<div class="stack locked"><div class="badge">' +
    icon('lock') +
    '</div><h2>Введите пароль</h2>' +
    passwordForm('Открыть файлы') +
    '<a href="#" class="secondary">Назад</a></div>'
  $('#viewer form').onsubmit = (e) => {
    e.preventDefault()
    const input = $('#viewer input')
    $('#viewer button').disabled = true
    openAlbum(album, input.value, version)
    input.value = ''
  }
}
window.addEventListener('hashchange', route)
window.addEventListener('pagehide', () => {
  revision++
  clearViewer()
})
if (channel) channel.onmessage = () => refresh().catch((e) => toast(storageFailure(e)))
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh().catch((e) => toast(storageFailure(e)))
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted)
    refresh()
      .then(route)
      .catch((e) => toast(storageFailure(e)))
})
dialog.addEventListener('close', () => content.replaceChildren())
openDatabase()
  .then(async (connection) => {
    db = connection
    await refresh()
    route()
  })
  .catch((e) => toast(storageFailure(e)))
