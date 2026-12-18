// Собирает установщик для Ubuntu, Mint и Debian: npm run make:linux, результат в out/make/deb.
//
// Берёт папку после npm run package:linux (out/Kot-linux-x64) и то, что лежит в linux/. Формат .deb простой: архив ar,
// в нём два tar.gz — сведения о пакете и файлы. Пишем его сами: обычные средства для этого есть только в Linux, а Kot
// собирается в Windows. Там же нет и пометки «исполняемый», поэтому кому она нужна, решаем здесь.
const { pipeline } = require('stream/promises')
const { Readable } = require('stream')
const path = require('path')
const zlib = require('zlib')
const fs = require('fs')
const pkg = require('../package.json')

const ROOT = path.join(__dirname, '..')
const BUILT = path.join(ROOT, 'out', pkg.productName + '-linux-x64')
const LINUX = path.join(ROOT, 'linux')
const OUT = path.join(ROOT, 'out', 'make', 'deb')
const ICONS = [16, 24, 32, 48, 64, 128, 256]
const SEED = 'usr/lib/kot'

// Без чего Electron не запустится. Первым — имя в Ubuntu 24.04 и Debian 13, вторым — в тех, что старше
const DEPENDS = [
  'libgtk-3-0t64 | libgtk-3-0', 'libasound2t64 | libasound2', 'libatspi2.0-0t64 | libatspi2.0-0', 'libcups2t64 | libcups2',
  'libnss3', 'libgbm1', 'libnotify4', 'xdg-utils', 'dbus'
]

// Программа или библиотека Linux (ELF) должна быть исполняемой
function isProgram(file) {
  const head = Buffer.alloc(4)
  const fd = fs.openSync(file, 'r')
  try {
    fs.readSync(fd, head, 0, 4, 0)
  } finally {
    fs.closeSync(fd)
  }
  return head.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))
}

// Что попадёт в пакет: { name, mode, data } или { name, mode, from }. Папки — без содержимого, со «/» на конце
function contents() {
  const files = []
  const walk = (dir, inner) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, inner + '/' + entry.name)
      else files.push({ name: inner + '/' + entry.name, mode: isProgram(full) ? 0o755 : 0o644, from: full })
    }
  }
  walk(BUILT, SEED)
  const own = (name, from, mode = 0o644) => files.push({ name, mode, from: path.join(LINUX, from) })
  own('usr/bin/kot', 'kot.sh', 0o755)
  own('usr/share/applications/kot.desktop', 'kot.desktop')
  own(SEED + '/place.js', 'place.js')
  own(SEED + '/apparmor', 'apparmor')
  // По нему kot.sh видит, что поставлен другой пакет. Время — чтобы отличить и две сборки одной версии
  files.push({ name: SEED + '/package-version', mode: 0o644, data: Buffer.from(pkg.version + ' ' + new Date().toISOString() + '\n') })
  for (const size of ICONS) files.push({ name: 'usr/share/icons/hicolor/' + size + 'x' + size + '/apps/kot.png', mode: 0o644, from: path.join(LINUX, 'icons', size + '.png') })

  const dirs = new Set()
  for (const { name } of files) for (let at = name.indexOf('/'); at !== -1; at = name.indexOf('/', at + 1)) dirs.add(name.slice(0, at + 1))
  return [...[...dirs].map((name) => ({ name, mode: 0o755, data: Buffer.alloc(0) })), ...files].sort((a, b) => (a.name < b.name ? -1 : 1))
}

// Заголовок файла в tar (ustar): всё принадлежит администратору
function tarHeader(name, mode, size, time) {
  const full = './' + name
  let [prefix, short] = ['', full]
  if (Buffer.byteLength(full) > 100) {
    const at = full.indexOf('/', full.length - 101)
    prefix = full.slice(0, at)
    short = full.slice(at + 1)
  }
  if (Buffer.byteLength(short) > 100 || Buffer.byteLength(prefix) > 155 || short === '') throw new Error('Слишком длинный путь: ' + name)
  const head = Buffer.alloc(512)
  const octal = (value, at, width) => head.write(value.toString(8).padStart(width - 1, '0'), at)
  head.write(short, 0)
  octal(mode, 100, 8)
  octal(0, 108, 8)
  octal(0, 116, 8)
  octal(size, 124, 12)
  octal(time, 136, 12)
  head.write('        ', 148)
  head.write(name.endsWith('/') ? '5' : '0', 156)
  head.write('ustar\0' + '00', 257)
  head.write('root', 265)
  head.write('root', 297)
  head.write(prefix, 345)
  head.write(head.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0') + '\0 ', 148)
  return head
}

function* tar(files, time) {
  for (const { name, mode, from, data = fs.readFileSync(from) } of files) {
    yield tarHeader(name, mode, data.length, time)
    if (data.length > 0) yield data
    if (data.length % 512 > 0) yield Buffer.alloc(512 - (data.length % 512))
  }
  yield Buffer.alloc(1024)
}

const pack = (files, time, to) => pipeline(Readable.from(tar(files, time)), zlib.createGzip({ level: 9 }), fs.createWriteStream(to))

async function main() {
  const code = path.join(BUILT, 'resources', 'kot', 'package.json')
  const version = fs.existsSync(code) ? JSON.parse(fs.readFileSync(code, 'utf8')).version : null
  if (version !== pkg.version) throw new Error('Нет сборки ' + pkg.version + ' в ' + BUILT + '. Сначала: npm run package:linux')
  const time = Math.floor(Date.now() / 1000)
  const files = contents()
  const size = files.reduce((sum, { from, data }) => sum + (data ? data.length : fs.statSync(from).size), 0)
  const control = [
    'Package: kot',
    'Version: ' + pkg.version,
    'Architecture: amd64',
    'Maintainer: Kot',
    'Section: net',
    'Priority: optional',
    'Installed-Size: ' + Math.ceil(size / 1024),
    'Depends: ' + DEPENDS.join(', '),
    // Смайлики, которых нет в наборе Kot, рисует система
    'Recommends: fonts-noto-color-emoji',
    'Description: децентрализованный мессенджер',
    ' Чаты, группы и звонки напрямую между компьютерами, без сервера.',
    ' При первом запуске Kot переносит себя в домашнюю папку и дальше обновляется сам.',
    ''
  ].join('\n')

  fs.mkdirSync(OUT, { recursive: true })
  const target = path.join(OUT, 'kot_' + pkg.version + '_amd64.deb')
  const parts = ['control.tar.gz', 'data.tar.gz'].map((name) => ({ name, file: path.join(OUT, name) }))
  const scripts = ['postinst', 'postrm'].map((name) => ({ name, mode: 0o755, from: path.join(LINUX, name) }))
  await pack([{ name: 'control', mode: 0o644, data: Buffer.from(control) }, ...scripts], time, parts[0].file)
  await pack(files, time, parts[1].file)

  const out = fs.openSync(target, 'w')
  const add = (name, data) => {
    const head = name.padEnd(16) + String(time).padEnd(12) + '0'.padEnd(6) + '0'.padEnd(6) + '100644'.padEnd(8) + String(data.length).padEnd(10) + '`\n'
    for (const piece of [Buffer.from(head), data, Buffer.from(data.length % 2 === 1 ? '\n' : '')]) fs.writeSync(out, piece)
  }
  fs.writeSync(out, '!<arch>\n')
  add('debian-binary', Buffer.from('2.0\n'))
  for (const { name, file } of parts) add(name, fs.readFileSync(file))
  fs.closeSync(out)
  for (const { file } of parts) fs.rmSync(file)
  console.log('Установщик для Linux: ' + target + ', ' + Math.round(fs.statSync(target).size / (1024 * 1024)) + ' МБ')
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
