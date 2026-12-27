const $ = (selector) => document.querySelector(selector)
const icons = {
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
const base = '/api/albums'
const share = (id) => location.origin + '/s/' + id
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
  task = null,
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
$('#help').onclick = () =>
  modal(
    'Как это работает',
    `
  <p><b>1. Выберите до 20 файлов.</b> Подойдут фото JPG, PNG, GIF, WebP, AVIF, HEIC и видео MP4, MOV, WebM. Можно перетащить их в окно или вставить из буфера обмена.</p>
  <p><b>2. Выберите срок и доступ.</b> При желании задайте пароль и передайте его отдельно от ссылки.</p>
  <p><b>3. Нажмите «Загрузить».</b> При обрыве связи мы повторим отправку нужной части. После перезагрузки страницы откройте «Мои файлы» и снова выберите те же файлы.</p>
  <p><b>4. Отправьте ссылку.</b> По ней можно просмотреть файлы и скачать оригиналы. Для некоторых форматов понадобится плеер на устройстве.</p>`,
  )
$('#privacy').onclick = () =>
  modal(
    'Конфиденциальность',
    `
  <p>Файлы и их имена хранятся на сервере сайта «Сливы Гио». Общего каталога нет. Просмотр доступен всем, кто получил ссылку и, если вы его задали, пароль.</p>
  <p>Сквозного шифрования нет. Администратор сервера имеет технический доступ к файлам. Оригиналы могут содержать координаты съёмки и другие метаданные.</p>
  <p>Ссылки, ключи удаления и миниатюры фото без пароля хранятся в профиле этого браузера. Любой, кто пользуется этим профилем, видит историю. Очистка данных браузера удалит историю и ключи. Для защищённых ссылок используется cookie на 12 часов. IP временно используется для ограничения запросов.</p>
  <p>После окончания срока доступ закрывается, файлы удаляются в течение минуты. Незавершённые загрузки хранятся сутки с последней отправки части.</p>`,
  )
$('#terms').onclick = () =>
  modal(
    'Условия использования',
    `
  <p>Загружайте только фото и видео, которыми вправе делиться. Запрещены незаконные материалы, вредоносные файлы и публикация чужих личных данных без согласия.</p>
  <p>Храните свои оригиналы отдельно. Сервис предназначен для временного обмена. При удалении ссылка перестаёт работать, но копии у получателей сохранятся.</p>
  <p>Будьте осторожны при скачивании файлов из неизвестных источников. Проверка формата не гарантирует безопасность содержимого.</p>`,
  )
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
  $('#access span').textContent = value ? 'По паролю' : 'Доступ по ссылке'
  dialog.close()
}
function passwordForm(label) {
  return `<form><input type="password" placeholder="Минимум 6 символов" aria-label="Пароль" autocomplete="off" minlength="6" maxlength="128" required><p class="error" role="alert"></p><button class="primary">${label}</button></form>`
}
$('#access').onclick = () => {
  modal(
    'Доступ к файлам',
    `
    <button class="option ${password ? '' : 'chosen'}" id="link">Доступ по ссылке ${password ? '' : icon('check')}</button>
    <button class="option ${password ? 'chosen' : ''}" id="pass">Ссылка и пароль ${password ? icon('check') : ''}</button>
    <div id="setup" class="stack" hidden><p>Передайте пароль отдельно от ссылки. Восстановить его нельзя.</p>${passwordForm('Сохранить пароль')}</div>`,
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
async function request(path = '', method = 'GET', body, owner) {
  const headers = { 'X-Kadr': '1' }
  if (owner) headers['X-Kadr-Owner'] = owner
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(base + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  })
  const data = await response.json().catch(() => ({ error: 'Сервер недоступен' }))
  if (!response.ok || data.error) throw Object.assign(Error(data.error), { status: response.status })
  return data
}
async function copy(url, button) {
  try {
    await navigator.clipboard.writeText(url)
    if (button.classList.contains('icon')) {
      button.innerHTML = icon('check')
      setTimeout(() => (button.innerHTML = icon('copy')), 2000)
      return
    }
    button.innerHTML = icon('check') + '<span>Скопировано</span>'
    setTimeout(() => {
      button.innerHTML = icon('copy') + '<span>Копировать</span>'
    }, 2000)
  } catch {
    modal(
      'Скопируйте ссылку',
      '<input readonly aria-label="Ссылка"><p>Выделите ссылку и скопируйте её вручную.</p>',
    )
    $('#content input').value = url
    $('#content input').select()
  }
}
const prefix = 'kadr:'
const records = new Map()
const sharedId = location.pathname.split('/')[2]
const links = $('#my-links')
const linkList = $('#link-list')
let expiryTimer

// Only a successful upload in this browser provides a management key.
// Visiting a shared URL never registers it as an upload.
function readRecord(key, value) {
  try {
    const entry = JSON.parse(value)
    if (
      entry &&
      typeof entry.title === 'string' &&
      /^[\w-]{32}$/.test(entry.id) &&
      key === prefix + entry.id &&
      /^[\w-]{32}$/.test(entry.owner) &&
      Number.isFinite(entry.expires)
    ) {
      records.set(entry.id, entry)
    }
  } catch {
    // One damaged local record must not hide the rest of the history.
  }
}
try {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(prefix)) readRecord(key, localStorage.getItem(key))
  }
} catch {
  toast('История может быть недоступна после закрытия страницы')
}
function save(entry) {
  records.set(entry.id, entry)
  try {
    localStorage.setItem(prefix + entry.id, JSON.stringify(entry))
  } catch {
    // The link and deletion key take priority over a thumbnail if storage fills up.
    if (entry.thumbnail) {
      delete entry.thumbnail
      return save(entry)
    }
    toast('Сохраните ссылку. История доступна только до закрытия страницы.')
  }
  if (entry.ready) renderLinks()
}
function forget(id) {
  records.delete(id)
  try {
    localStorage.removeItem(prefix + id)
  } catch {}
}
async function remove(entry) {
  try {
    await request('/' + entry.id, 'DELETE', null, entry.owner)
  } catch (e) {
    if (e.status !== 404) throw e
  }
  forget(entry.id)
  renderLinks()
}

function confirmRemoval(entry, fromHistory = false) {
  modal(
    'Удалить файлы?',
    '<p>Загрузка «' +
      esc(entry.title) +
      '» будет удалена с сервера. Восстановить её будет нельзя.</p><div class="actions"><button class="secondary">Назад</button><button class="danger">Удалить</button></div><p class="error"></p>',
  )
  const back = fromHistory ? historyList : () => dialog.close()
  const wasCurrent = entry.id === resultId
  $('#content .secondary').onclick = back
  const confirm = $('#content .danger')
  confirm.onclick = async () => {
    confirm.disabled = true
    try {
      await remove(entry)
      if (entry.id === sharedId) location.href = '/'
      if (confirm.isConnected) {
        if (wasCurrent) dialog.close()
        else back()
      }
    } catch {
      confirm.disabled = false
      if (confirm.isConnected) $('#content .error').textContent = 'Не удалось удалить. Повторите попытку.'
    }
  }
}

function activeRecords() {
  return [...records.values()].filter((r) => r.expires > Date.now()).sort((a, b) => b.created - a.created)
}
function renderLinks() {
  clearTimeout(expiryTimer)
  let next = Infinity
  for (const entry of records.values()) {
    if (entry.expires <= Date.now()) forget(entry.id)
    else next = Math.min(next, entry.expires)
  }
  if (next < Infinity) expiryTimer = setTimeout(renderLinks, Math.min(2147483647, next - Date.now() + 1))
  if (sharedId) return
  if (resultId && !records.has(resultId)) resetResult()
  const ready = activeRecords().filter((entry) => entry.ready)
  links.hidden = !ready.length
  linkList.replaceChildren()
  for (const entry of ready) {
    const url = share(entry.id)
    const row = document.createElement('li')
    row.className = 'row'
    const symbol = entry.protected ? 'lock' : entry.video ? 'video' : 'folder'
    row.innerHTML = `
      <a class="thumb" href="/s/${entry.id}" target="_blank" rel="noopener" aria-label="Открыть загрузку">${icon(symbol)}</a>
      <div class="grow">
        <b class="cut">${esc(entry.title)}</b>
        <a class="upload-url" href="/s/${entry.id}" target="_blank" rel="noopener">
          <span class="cut">${esc(url.slice(0, -8))}</span><span>${entry.id.slice(-8)}</span>
        </a>
        <small>До ${date(entry.expires)}${entry.protected ? ' · Пароль' : ''}</small>
      </div>
      ${iconButton('copy', 'Копировать ссылку')}${iconButton('trash', 'Удалить загрузку')}`
    row.querySelector('.upload-url').title = url
    if (
      !entry.protected &&
      typeof entry.thumbnail === 'string' &&
      entry.thumbnail.startsWith('data:image/jpeg;base64,')
    ) {
      const cover = new Image(60, 60)
      cover.alt = ''
      cover.loading = 'lazy'
      cover.src = entry.thumbnail
      row.querySelector('.thumb').replaceChildren(cover)
    }
    row.querySelector('button').onclick = (e) => copy(url, e.currentTarget)
    row.lastElementChild.onclick = () => confirmRemoval(entry)
    linkList.append(row)
  }
}

window.addEventListener('storage', (event) => {
  if (event.key === null) records.clear()
  else if (event.key.startsWith(prefix)) {
    records.delete(event.key.slice(prefix.length))
    if (event.newValue) readRecord(event.key, event.newValue)
  } else return
  renderLinks()
  if (dialog.open && $('#modalTitle').textContent === 'Мои файлы') historyList()
})

// A small local cover avoids downloading original files whenever the homepage opens.
async function cacheCover(entry, file) {
  if (entry.protected || !file || file.size > 24 * MiB) return
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 112
    const size = Math.min(bitmap.width, bitmap.height)
    canvas
      .getContext('2d')
      .drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 112, 112)
    if (records.get(entry.id) === entry) {
      entry.thumbnail = canvas.toDataURL('image/jpeg', 0.75)
      save(entry)
    }
  } catch {
    // Unsupported images still have a working link.
  } finally {
    bitmap?.close()
  }
}

function historyList() {
  const all = activeRecords()
  modal(
    'Мои файлы',
    all.length
      ? '<p>История этого браузера</p>'
      : '<div class="result"><div class="badge">' +
          icon('folder') +
          '</div><p>Здесь появятся ваши загрузки из этого браузера.</p></div>',
  )
  for (const entry of all) {
    const row = document.createElement('div')
    row.className = 'row'
    const active = entry.id === task?.entry?.id
    row.innerHTML = `<div class="grow"><b class="cut">${esc(entry.title)}</b><small>${entry.ready ? 'До ' + date(entry.expires) : active ? 'Загрузка' : 'Не завершено'}</small></div>`
    if (entry.ready) {
      row.innerHTML +=
        `<a href="/s/${entry.id}" class="icon" target="_blank" rel="noopener" title="Открыть" aria-label="Открыть">${icon('folder')}</a>` +
        iconButton('copy', 'Копировать ссылку')
      row.querySelector('button').onclick = (e) => copy(share(entry.id), e.currentTarget)
    } else if (!task && !queue.length && mode === 'select') {
      const resume = document.createElement('button')
      resume.textContent = 'Продолжить'
      resume.onclick = () => {
        modal(
          'Продолжить загрузку',
          '<p>Выберите те же файлы в том же порядке.</p><div class="list"></div><div class="actions"><button class="primary">Выбрать файлы</button></div>',
        )
        $('#content .list').innerHTML = entry.names
          .map((n) => '<div class="cut">' + esc(n) + '</div>')
          .join('')
        $('#content .primary').onclick = () => {
          dialog.close()
          pending = entry
          picker.click()
        }
      }
      row.append(resume)
    }
    if (!active) {
      row.insertAdjacentHTML('beforeend', iconButton('trash', 'Удалить'))
      row.lastChild.onclick = () => confirmRemoval(entry, true)
    }
    content.appendChild(row)
  }
}
$('#history').onclick = historyList

let pending = null,
  previews = [],
  resultId = null
function release() {
  previews.forEach((url) => URL.revokeObjectURL(url))
  previews = []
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
    <button class="primary" id="send">${icon('upload')}Загрузить · ${sizes(total(queue))}</button></div>`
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
  $('#send').onclick = () => start()
}
function add(input) {
  const list = Array.from(input)
  const resume = pending
  pending = null
  if (mode !== 'select' || sharedId || !list.length) return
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
  if (resume) start(resume)
}
picker.onchange = () => {
  add(picker.files)
  picker.value = ''
}
picker.oncancel = () => {
  pending = null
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

// A sampling fingerprint catches accidental file changes on manual re-selection.
// The owner token, never the fingerprint, authorizes a resumed upload.
async function fingerprint(file) {
  const block = 65536
  const offsets = [0, Math.floor(file.size / 2), Math.max(0, file.size - block)]
  const slices = offsets.map((n) => file.slice(n, n + block))
  const sample = await new Blob([
    file.name,
    String(file.size),
    String(file.lastModified),
    ...slices,
  ]).arrayBuffer()
  if (!crypto.subtle) return [file.name, file.size, file.lastModified].join('|')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', sample))).join('.')
}
function progress(done, rate = 0) {
  const sum = total(queue)
  $('#bar').value = done / sum
  $('#percent').textContent = Math.floor((100 * done) / sum) + '%'
  $('#amount').textContent = sizes(done) + ' из ' + sizes(sum) + (rate ? ' · ' + sizes(rate) + '/с' : '')
}
function sendPart(t, idx, offset, chunk, previous) {
  return new Promise((resolve, reject) => {
    const xhr = (t.xhr = new XMLHttpRequest())
    xhr.open('PATCH', base + '/' + t.entry.id + '/' + idx)
    xhr.setRequestHeader('X-Kadr', '1')
    xhr.setRequestHeader('X-Kadr-Owner', t.entry.owner)
    xhr.setRequestHeader('Upload-Offset', String(offset))
    xhr.responseType = 'json'
    let idle
    const reset = () => {
      clearTimeout(idle)
      idle = setTimeout(() => xhr.abort(), 45000)
    }
    const begin = performance.now()
    xhr.upload.onprogress = (e) => {
      reset()
      if (task === t)
        progress(previous + offset + e.loaded, (1000 * e.loaded) / Math.max(300, performance.now() - begin))
    }
    xhr.onloadend = () => {
      clearTimeout(idle)
      t.xhr = null
    }
    xhr.onload = () => {
      if (xhr.status === 200 && xhr.response?.offset === offset + chunk.size) resolve(xhr.response.offset)
      else
        reject(
          Object.assign(Error(xhr.response?.error || 'Не удалось отправить файл'), { status: xhr.status }),
        )
    }
    xhr.onerror = xhr.onabort = () => reject(Error('Соединение прервано'))
    reset()
    xhr.send(chunk)
  })
}
async function start(resume) {
  if (task) return
  const t = (task = { entry: resume, paused: false, running: false })
  mode = 'upload'
  settings.hidden = true
  release()
  stage.innerHTML = `<div class="heading"><h2 id="state">Подготовка файлов…</h2><b id="percent">0%</b></div>
    <div class="cut" id="current"></div><progress id="bar" max="1" value="0"></progress>
    <p id="amount" class="muted"></p><p id="problem" class="error" role="alert"></p>
    <div class="actions"><button id="cancel" class="secondary">Отменить</button><button class="primary" id="pause" disabled>Пауза</button></div>`
  $('#cancel').disabled = true
  try {
    const signatures = await Promise.all(queue.map(fingerprint))
    if (resume && JSON.stringify(resume.signatures) !== JSON.stringify(signatures)) {
      task = null
      queue = []
      select()
      toast('Выберите исходные файлы в том же порядке')
      return
    }
    if (!resume) {
      const credentials = await request('', 'POST', {
        days,
        password,
        items: queue.map(({ name, size }) => ({ name, size })),
      })
      t.entry = {
        ...credentials,
        created: Date.now(),
        expires: Date.now() + 86400000,
        title: title(queue),
        names: queue.map((f) => f.name),
        signatures,
      }
      save(t.entry)
    }
  } catch (e) {
    task = null
    select()
    toast(e.status ? e.message : 'Нет связи с сервером. Попробуйте ещё раз.')
    return
  }
  $('#pause').disabled = $('#cancel').disabled = false
  $('#pause').onclick = () => {
    if (t.paused) {
      runUpload(t)
      return
    }
    t.paused = true
    $('#pause').disabled = true
    $('#state').textContent = 'Приостанавливаем…'
    t.xhr?.abort()
    t.wake?.()
  }
  $('#cancel').onclick = async () => {
    $('#cancel').disabled = $('#pause').disabled = true
    t.cancelled = t.paused = true
    t.xhr?.abort()
    t.wake?.()
    $('#state').textContent = 'Отменяем…'
    try {
      for (let i = 0; i < 5; i++) {
        try {
          await remove(t.entry)
          break
        } catch (e) {
          if (e.status !== 409 || i === 4) throw e
          await new Promise((resolve) => setTimeout(resolve, 300))
        }
      }
    } catch {
      toast('Загрузка остановлена. Удалите её в разделе «Мои файлы».')
    }
    task = null
    queue = []
    select()
  }
  runUpload(t)
}
function delay(t, ms) {
  return new Promise((resolve) => {
    const timeout = setTimeout(resolve, ms)
    t.wake = () => {
      clearTimeout(timeout)
      resolve()
    }
  })
}
window.addEventListener('online', () => task?.wake?.())
async function runUpload(t) {
  if (t.running) return
  t.paused = false
  t.running = true
  $('#pause').textContent = 'Пауза'
  $('#problem').textContent = ''
  const { id, owner } = t.entry
  let chunk = 512 * 1024,
    attempts = 0
  while (!t.paused) {
    try {
      $('#state').textContent = 'Загрузка'
      const status = await request('/' + id, 'GET', null, owner)
      if (t.paused) break
      if (status.ready) return complete(t, status)
      let previous = 0
      for (const { idx, offset, size } of status.items) {
        let at = offset
        $('#current').textContent = idx + 1 + ' / ' + queue.length + '  ·  ' + queue[idx].name
        progress(previous + at)
        while (at < size) {
          if (t.paused) break
          const start = performance.now()
          const fragment = queue[idx].slice(at, at + chunk)
          at = await sendPart(t, idx, at, fragment, previous)
          if (t.cancelled) return
          // Target roughly two seconds per part, with bounded memory and retry cost.
          const seconds = Math.max(0.05, (performance.now() - start) / 1000)
          chunk = Math.max(
            128 * 1024,
            Math.min(4 * MiB, chunk * 2, Math.round((fragment.size * 2) / seconds)),
          )
          attempts = 0
          progress(previous + at, fragment.size / seconds)
          if (t.entry.expires - Date.now() < 23 * 3600000) {
            t.entry.expires = Date.now() + 86400000
            save(t.entry)
          }
        }
        if (t.paused) break
        previous += size
      }
      if (t.paused) break
      $('#state').textContent = 'Создаём ссылку…'
      const result = await request('/' + id + '/finish', 'POST', null, owner)
      if (!t.cancelled) complete(t, result)
      return
    } catch (e) {
      if (t.paused) break
      if (e.status && e.status < 500 && ![408, 409].includes(e.status)) {
        if (e.status === 404) forget(id)
        else await remove(t.entry).catch(() => {})
        task = null
        select()
        toast(e.message)
        return
      }
      if (++attempts > 9) {
        $('#problem').textContent = 'Связь прервалась. Проверьте интернет и продолжите загрузку.'
        break
      }
      chunk = 128 * 1024
      $('#state').textContent = 'Восстанавливаем соединение…'
      await delay(t, Math.min(15000, 600 * 2 ** attempts))
    }
  }
  if (t.cancelled) return
  t.paused = true
  t.running = false
  $('#amount').textContent = $('#amount').textContent.split(' · ')[0]
  $('#state').textContent = 'На паузе'
  $('#pause').textContent = 'Продолжить'
  $('#pause').disabled = false
}
function resetResult() {
  resultId = null
  days = 7
  $('#expiry span').textContent = 'Хранить 7 дней'
  $('#access span').textContent = 'Доступ по ссылке'
  select()
}

function complete(t, result) {
  resultId = t.entry.id
  const image = result.items.find((item) => item.type.startsWith('image/'))
  const entry = {
    ...t.entry,
    ready: true,
    expires: result.expires,
    protected: result.protected,
    video: !image,
    signatures: undefined,
    names: undefined,
  }
  save(entry)
  if (image) cacheCover(entry, queue[image.idx])
  task = null
  mode = 'done'
  queue = []
  password = ''
  stage.innerHTML = `<div class="result"><div class="badge">${icon('check')}</div><h2>Ссылка готова</h2>
    <p class="muted">Доступ до ${date(result.expires)}${result.protected ? ' · По паролю' : ''}</p>
    <div class="inline"><input aria-label="Ссылка на файлы" readonly><button id="copy" class="primary">${icon('copy')}<span>Копировать</span></button></div>
    <div class="actions"><a target="_blank" rel="noopener" class="secondary" href="/s/${resultId}">Открыть</a>
    <button id="again" class="secondary">Загрузить ещё</button></div></div>`
  $('#again').onclick = resetResult
  $('#stage input').value = share(resultId)
  $('#stage input').onclick = (e) => e.target.select()
  $('#copy').onclick = (e) => copy(share(resultId), e.currentTarget)
}

renderLinks()
window.addEventListener('pageshow', (event) => {
  if (event.persisted) renderLinks()
})
if (sharedId) {
  mode = 'viewer'
  home.hidden = true
  viewer.hidden = false
  view()
}
async function view() {
  viewer.innerHTML = '<p class="muted">Открываем файлы…</p>'
  try {
    const { items, expires } = await request('/' + sharedId)
    viewer.innerHTML = `<div class="heading"><div><h2>Фото и видео</h2><small>Доступ до ${date(expires)} · ${sizes(total(items))}</small></div><a class="secondary" href="/">Загрузить</a></div>`
    for (const f of items) {
      const src = base + '/' + sharedId + '/' + f.idx
      const article = document.createElement('article')
      const media = document.createElement(f.type.startsWith('image/') ? 'img' : 'video')
      media.controls = true
      media.playsInline = true
      media.preload = 'metadata'
      media.loading = 'lazy'
      media.alt = f.name
      media.onerror = () => {
        const fallback = document.createElement('p')
        fallback.className = 'muted'
        fallback.textContent = 'Предпросмотр недоступен. Скачайте оригинал для просмотра на устройстве.'
        media.replaceWith(fallback)
      }
      media.src = src
      article.append(media)
      article.insertAdjacentHTML(
        'beforeend',
        `<div class="row"><div class="grow"><b class="cut">${esc(f.name)}</b><small>${sizes(f.size)}</small></div><a href="${src}?download" download class="secondary">${icon('download')}Скачать</a></div>`,
      )
      viewer.append(article)
    }
  } catch (e) {
    if (e.status === 401) {
      viewer.innerHTML =
        '<div class="result"><div class="badge">' +
        icon('lock') +
        '</div><h2>Введите пароль</h2><p class="muted">Отправитель защитил эту ссылку паролем.</p>' +
        passwordForm('Открыть файлы') +
        '</div>'
      $('#viewer form').onsubmit = async (ev) => {
        ev.preventDefault()
        $('#viewer button').disabled = true
        try {
          await request('/' + sharedId + '/unlock', 'POST', { password: $('#viewer input').value })
          view()
        } catch (error) {
          $('#viewer .error').textContent = error.status ? error.message : 'Нет связи с сервером'
          $('#viewer button').disabled = false
        }
      }
    } else {
      viewer.innerHTML =
        '<div class="result"><h2>Файлы недоступны</h2><p class="muted"></p><a class="primary" href="/">На главную</a></div>'
      $('#viewer p').textContent = e.status === 404 ? e.message : 'Проверьте интернет и обновите страницу.'
    }
  }
}
