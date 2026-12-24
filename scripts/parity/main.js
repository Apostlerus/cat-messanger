// Стенд сверки окна, часть в Electron: съёмка сцен и сравнение снимков. Запускает его run.js:
//   electron scripts/parity/main.js <shoot|diff|runs|crop> [параметры]
// Что печатает — уходит в run.js и оттуда на экран. Отчёт о сверке остаётся ещё и в папке снимков (report.txt).
// Как пользоваться стендом, написано в README.md рядом.
const { app } = require('electron')
const path = require('path')
const fs = require('fs')
const { DATA, UsageError, shown, parse, folder, shootPlan } = require('./args')

const [command, ...rest] = process.argv.slice(2).filter((word) => word !== '--')

const lines = []
const say = (text) => {
  lines.push(text)
  process.stdout.write(text + '\n')
}
process.stdout.on('error', () => {})

// Выход — только когда напечатанное ушло
const finish = (code) => process.stdout.write('', () => app.exit(code))

// Сбой печатается и завершает стенд: иначе Electron показал бы окно с ошибкой и ждал нажатия
let failed = false
function fail(err) {
  if (failed) return
  failed = true
  say(err instanceof UsageError ? err.message : 'Стенд остановился: ' + (err && err.stack ? err.stack : String(err)))
  finish(2)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)

// Параметры съёмки разбираются до запуска Electron: от них зависит папка профиля
let plan = null
let early = null
try {
  if (command === 'shoot') plan = shootPlan(rest)
} catch (err) {
  early = err
}
// Свой профиль Electron в .data: общий профиль стенд не трогает. У каждой папки снимков профиль свой,
// поэтому два прогона в разные папки могут идти одновременно
fs.mkdirSync(DATA, { recursive: true })
app.setPath('userData', path.join(DATA, plan ? 'profile-' + plan.out : 'profile-tools'))

const numbered = (index, total, result) => String(index + 1).padStart(String(total).length) + '/' + total + '  ' + result.name.padEnd(28) + ' ' + result.verdict

// Итог сверки: на экран и в report.txt в папке снимков. Возвращает код выхода.
// Когда сняты все сцены, проверяется и сам стенд: то, что он снял, должно быть разным
function conclude(dir, results, facts) {
  const { summarize, twins } = require('./compare')
  const { SCENES } = require('./scenes')
  const { NAMES } = require('./core')
  const summary = summarize(results)
  for (const line of summary.lines) say(line)
  let stale = []
  if (results.length === SCENES.length && SCENES.every((scene) => facts[scene.name])) {
    stale = twins(dir, SCENES, facts)
    if (stale.length > 0) say('Сцены, которые снимают не то: ' + stale.length + '. Поправить шаги или указать twin:')
    for (const line of stale) say('  ' + line)
    // Не ошибка, а повод дописать сцену
    const asked = new Set(Object.values(facts).flatMap((sides) => sides.new.calls.map((line) => line.split(' ')[0])))
    const silent = NAMES.filter((name) => !asked.has(name))
    if (silent.length > 0) say('Запросы, которых нет ни в одной сцене: ' + silent.join(', '))
  }
  if (results.some((result) => result.pixels === 'different')) say('Листы «прежнее окно — новое — отличия красным»: ' + shown(path.join(dir, 'diff')))
  if (summary.failed > 0) say('Итог: есть отличия, сцен: ' + summary.failed)
  else say(stale.length === 0 ? 'Итог: отличий нет' : 'Итог: отличий нет, но часть сцен снимает не то')
  fs.writeFileSync(path.join(dir, 'report.txt'), lines.join('\n') + '\n')
  return summary.failed === 0 && stale.length === 0 ? 0 : 1
}

// Съёмка сцен в прежнем и новом окне и сравнение каждой сцены сразу после съёмки
async function shootCommand() {
  const { SCENES } = require('./scenes')
  const { shoot } = require('./shoot')
  const { compareScene } = require('./compare')
  if (plan.only !== null) {
    const unknown = plan.only.filter((name) => !SCENES.some((scene) => scene.name === name))
    if (unknown.length > 0) throw new UsageError('Нет сцен с именами: ' + unknown.join(', ') + '. Имена сцен — в scripts/parity/scenes.js')
  }
  const scenes = SCENES.filter((scene) => (plan.only !== null ? plan.only.includes(scene.name) : scene.name.includes(plan.filter)))
  if (scenes.length === 0) throw new UsageError('Нет сцен, в имени которых есть «' + plan.filter + '». Имена сцен — в scripts/parity/scenes.js')

  fs.mkdirSync(plan.dir, { recursive: true })
  const record = path.join(plan.dir, 'facts.json')
  let facts = {}
  if (scenes.length === SCENES.length) {
    // Прогон по всем сценам начинается с чистой папки: в ней не остаётся снимков сцен, которых уже нет
    for (const file of fs.readdirSync(plan.dir)) {
      if (/\.(old|new)\.png$/.test(file) || file === 'facts.json' || file === 'report.txt') fs.unlinkSync(path.join(plan.dir, file))
    }
    const sheets = path.join(plan.dir, 'diff')
    for (const file of fs.existsSync(sheets) ? fs.readdirSync(sheets) : []) {
      if (file.endsWith('.png')) fs.unlinkSync(path.join(sheets, file))
    }
  } else if (fs.existsSync(record)) {
    // Прогон по части сцен дополняет прежнюю запись: в папке остаются последние снимки каждой сцены
    facts = JSON.parse(fs.readFileSync(record, 'utf8'))
  }

  say('Сверка окна, сцен: ' + scenes.length + (scenes.length === SCENES.length ? '' : ' из ' + SCENES.length))
  say('  прежнее окно: ' + shown(plan.builds.old))
  say('  новое окно:   ' + shown(plan.builds.new))
  say('  снимки:       ' + shown(plan.dir))
  say('  Electron:     ' + process.versions.electron)
  const results = []
  for (const [index, scene] of scenes.entries()) {
    // Прежнее и новое окно одной сцены снимаются одновременно: у каждого своё состояние подставного ядра
    const [before, after] = await Promise.all(
      ['old', 'new'].map((side) => shoot(scene, side, path.join(plan.builds[side], 'index.html'), path.join(plan.dir, scene.name + '.' + side + '.png'), plan.language, plan.edge && side === 'new'))
    )
    facts[scene.name] = { old: before, new: after }
    fs.writeFileSync(record, JSON.stringify(facts, null, 2))
    const result = compareScene(plan.dir, scene.name, facts[scene.name])
    results.push(result)
    say(numbered(index, scenes.length, result))
  }
  return conclude(plan.dir, results, facts)
}

// Сравнение уже снятого: по записи прогона (facts.json) и снимкам в его папке
function diffCommand() {
  const { compareScene } = require('./compare')
  const { words, options } = parse(rest, ['out'])
  if (words.length > 1) throw new UsageError('Часть имени сцены — одно слово, а дано несколько: ' + words.join(' '))
  const dir = folder(options.out || 'shots', 'out')
  const record = path.join(dir, 'facts.json')
  if (!fs.existsSync(record)) throw new UsageError('В папке ' + shown(dir) + ' нет записи прогона (facts.json): сначала нужна съёмка, npm run parity')
  const facts = JSON.parse(fs.readFileSync(record, 'utf8'))
  const names = Object.keys(facts).filter((name) => name.includes(words[0] || ''))
  if (names.length === 0) throw new UsageError('В записи прогона нет сцен, в имени которых есть «' + words[0] + '»')
  say('Сравнение снимков из ' + shown(dir) + ', сцен: ' + names.length)
  const results = names.map((name, index) => {
    const result = compareScene(dir, name, facts[name])
    say(numbered(index, names.length, result))
    return result
  })
  return conclude(dir, results, facts)
}

// Одно и то же окно в двух прогонах
function runsCommand() {
  const { runs } = require('./compare')
  const { words } = parse(rest, [])
  if (words.length !== 3 || !['old', 'new'].includes(words[2])) throw new UsageError('Нужно: runs <папка первого прогона> <папка второго прогона> <old|new>')
  const result = runs(folder(words[0], 'первая папка'), folder(words[1], 'вторая папка'), words[2])
  for (const line of result.lines) say(line)
  say(
    'Окно ' + words[2] + ' в прогонах ' + words[0] + ' и ' + words[1] + ', общих сцен: ' + result.total +
      '. Точка в точку: ' + result.exact + '; только шум съёмки: ' + result.noisy + ' (до ' + result.worst + ' из 255); отличаются: ' + result.different
  )
  return result.different === 0 ? 0 : 1
}

// Увеличенный участок снимков одной сцены
function cropCommand() {
  const { crop } = require('./compare')
  const { words, options } = parse(rest, ['out'])
  const box = words.slice(1, 5).map(Number)
  const zoom = words.length > 5 ? Number(words[5]) : 3
  if (words.length < 5 || words.length > 6 || box.some((value) => !Number.isInteger(value)) || !Number.isInteger(zoom) || zoom < 1 || zoom > 16) {
    throw new UsageError('Нужно: crop <сцена> <x0> <y0> <x1> <y1> [увеличение от 1 до 16, обычно 3] [out=папка]')
  }
  const result = crop(folder(options.out || 'shots', 'out'), words[0], box, zoom)
  say(shown(result.target) + ': ' + result.width + 'x' + result.height + ', отличающихся точек: ' + result.points)
  return 0
}

const COMMANDS = { shoot: shootCommand, diff: diffCommand, runs: runsCommand, crop: cropCommand }

app
  .whenReady()
  .then(async () => {
    if (early !== null) throw early
    if (!COMMANDS[command]) throw new UsageError('Неизвестная команда «' + command + '». Бывают: ' + Object.keys(COMMANDS).join(', '))
    finish(await COMMANDS[command]())
  })
  .catch(fail)

// Окна сцен закрываются по одному; когда завершиться, решает сам стенд
app.on('window-all-closed', () => {})
