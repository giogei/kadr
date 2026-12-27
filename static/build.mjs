import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const text = (path) => readFileSync(path, 'utf8')
const types = { svg: 'image/svg+xml', webp: 'image/webp', jpg: 'image/jpeg', woff2: 'font/woff2' }
function asset(name) {
  const type = types[name.split('.').pop()]
  if (!type) throw Error(name)
  return 'data:' + type + ';base64,' + readFileSync('public/' + name).toString('base64')
}
const css =
  text('public/style.css')
    .replace(/url\('\/(.*?)'\)/g, (_, name) => "url('" + asset(name) + "')")
    .replace(/\.wall img\[src="\/(.*?)"\]/g, (_, name) => '.wall img[data-photo="' + name + '"]') +
  '\n' +
  text('static/extra.css')
const js = text('static/app.js')
const fingerprint = (content) => "'sha256-" + createHash('sha256').update(content).digest('base64') + "'"
const policy = [
  "default-src 'none'",
  'script-src ' + fingerprint(js),
  'style-src ' + fingerprint(css),
  'img-src data: blob:',
  'font-src data:',
  'media-src blob:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "object-src 'none'",
].join('; ')
const page = text('public/index.html')
  .replace(
    '<title>Сливы Гио — поделиться фото и видео</title>',
    '<meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '" />\n    <meta name="referrer" content="no-referrer" />\n    <title>Сливы Гио — личные фото и видео</title>',
  )
  .replace(/<link rel="stylesheet".*?\/>/, () => '<style>' + css + '</style>')
  .replace(/\s*<script type="module".*?<\/script>/, '')
  .replace('class="brand" href="/"', 'class="brand" href="#"')
  .replace(
    /(src|href)="\/([^"]+)"/g,
    (_, attr, name) =>
      (name.startsWith('gio-') ? 'data-photo="' + name + '" ' : '') + attr + '="' + asset(name) + '"',
  )
  .replace('Без сжатия', 'Только в этом браузере')
  .replace('Доступ по ссылке', 'Без пароля')
  .replace('Мои ссылки', 'Мои файлы')
  .replace('В этом браузере', 'Локальные ссылки')
  .replace(
    '</body>',
    () =>
      '<noscript>Включите JavaScript для работы с файлами.</noscript>\n<script>' + js + '</script>\n</body>',
  )
  .replace('</html>', () => '<!--\n' + text('public/Manrope-LICENSE.txt') + '\n-->\n</html>')
if (/\b(?:src|href)="\//.test(page) || !page.includes('<style>') || !page.includes('<script>'))
  throw Error('Static HTML was not fully bundled')
writeFileSync('index.html', page)
