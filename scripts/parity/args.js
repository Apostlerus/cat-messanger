// Стенд сверки окна: общие места — папки и разбор параметров запуска.
// Нужны и запускалке (run.js, работает в Node), и самому стенду (main.js, работает в Electron).
const path = require('path')
const fs = require('fs')

const ROOT = path.join(__dirname, '..', '..')
// Всё, что стенд создаёт, лежит здесь: снимки, отчёты, образец, профиль Electron. Папка .data в git не входит
const DATA = path.join(ROOT, '.data', 'parity')
// Какие две сборки окна сравниваются, если не сказано иное: образец («прежнее окно», old)
// и нынешняя сборка («новое окно», new)
const BUILDS = { old: path.join(DATA, 'old', 'dist'), new: path.join(ROOT, 'renderer', 'dist') }

// Ошибка в параметрах запуска: печатается одной строкой, без места в коде
class UsageError extends Error {}

// Путь, как его пишут в документах: от корня проекта и с прямой косой чертой
function shown(file) {
  const rel = path.relative(ROOT, file)
  return (rel.startsWith('..') || path.isAbsolute(rel) ? file : rel).split(path.sep).join('/')
}

// Параметры — слова «имя=значение» и просто слова. Дефисов в начале нет нарочно:
// такие слова npm передаёт скрипту как есть, без «--» перед ними
function parse(list, known) {
  const words = []
  const options = {}
  for (const item of list) {
    const at = item.indexOf('=')
    if (at < 1) {
      words.push(item)
      continue
    }
    const name = item.slice(0, at)
    if (!known.includes(name)) throw new UsageError('Неизвестный параметр «' + name + '». Здесь бывают: ' + (known.join(', ') || 'только слова без «=»'))
    options[name] = item.slice(at + 1)
  }
  return { words, options }
}

// Папка внутри .data/parity: снимки одного прогона или образец. Имя — без косых черт,
// чтобы стенд ничего не создавал и не убирал за пределами своей папки
function folder(name, what) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
    throw new UsageError(what + ': нужно имя папки внутри .data/parity (буквы, цифры, точка, дефис, подчёркивание), а не «' + name + '»')
  }
  return path.join(DATA, name)
}

// Что снимать и куда класть: параметры команды shoot
function shootPlan(list) {
  const { words, options } = parse(list, ['only', 'out', 'old', 'new', 'self', 'language', 'edge'])
  if (words.length > 1) throw new UsageError('Часть имени сцены — одно слово, а дано несколько: ' + words.join(' '))
  // Сборка окна задаётся папкой: путь от корня проекта или полный
  const builds = {
    old: options.old ? path.resolve(ROOT, options.old) : BUILDS.old,
    new: options.new ? path.resolve(ROOT, options.new) : BUILDS.new
  }
  // self: одна и та же сборка в обоих окнах — так виден шум самой съёмки
  if (options.self !== undefined) {
    if (options.self !== 'old' && options.self !== 'new') throw new UsageError('self: бывает old или new, а не «' + options.self + '»')
    builds.old = builds.new = builds[options.self]
  }
  for (const side of ['old', 'new']) {
    if (fs.existsSync(path.join(builds[side], 'index.html'))) continue
    if (builds[side] === BUILDS.old) {
      throw new UsageError('Нет образца — сборки окна, с которой сравнивают: ' + shown(BUILDS.old) + '. Сохранить нынешнее окно как образец: npm run parity:keep')
    }
    if (builds[side] === BUILDS.new) throw new UsageError('Окно не собрано: нет ' + shown(path.join(BUILDS.new, 'index.html')) + '. Собрать: npm run build')
    throw new UsageError('В папке ' + shown(builds[side]) + ' нет сборки окна: там должен лежать index.html')
  }
  const language = options.language || 'ru'
  if (language !== 'ru' && language !== 'en') throw new UsageError('language: бывает ru или en, а не «' + language + '»')
  if (options.edge !== undefined && options.edge !== 'yes') throw new UsageError('edge: бывает yes, а не «' + options.edge + '»')
  const out = options.out || 'shots'
  return {
    language,
    // Новое окно снимать так, как оно выглядит, пока его тянут за край
    edge: options.edge === 'yes',
    filter: words[0] || '',
    // Имена сцен разделяет плюс; запятая тоже принимается
    only: options.only === undefined ? null : options.only.split(/[+,]/).filter((name) => name !== ''),
    out,
    dir: folder(out, 'out'),
    builds
  }
}

module.exports = { ROOT, DATA, BUILDS, UsageError, shown, parse, folder, shootPlan }
