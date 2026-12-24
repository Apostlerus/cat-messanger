// Стенд сверки окна: запуск.
//
// Сравнивает нынешнюю сборку окна с сохранённым образцом: открывает обе в скрытых окнах Electron
// на одних и тех же выдуманных данных, проходит в каждой сцену за сценой и сверяет снимки, текст,
// подсказки, вид указателя мыши, элемент с вводом и запросы окна к ядру.
//
//   npm run parity:keep        собрать окно и сохранить его как образец
//   npm run parity             собрать окно и сравнить его с образцом, все сцены
//   npm run parity chat        только сцены, в имени которых есть «chat»
//
// Все команды и параметры — в README.md рядом. Код выхода: 0 — отличий нет, 1 — отличия есть,
// 2 — стенд не отработал (ошибка в параметрах, нет сборки, сбой).
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const { BUILDS, UsageError, shown, parse, folder, shootPlan } = require('./args')

const USAGE = `Стенд сверки окна. Команды:
  npm run parity:keep [as=имя]
  npm run parity [часть имени сцены] [only=сцена+сцена] [out=папка] [old=сборка] [new=сборка] [self=old|new] [language=ru|en] [edge=yes]
  node scripts/parity/run.js diff [часть имени сцены] [out=папка]
  node scripts/parity/run.js runs <папка прогона> <папка прогона> <old|new>
  node scripts/parity/run.js crop <сцена> <x0> <y0> <x1> <y1> [увеличение] [out=папка]
Подробности: scripts/parity/README.md`

const [command, ...rest] = process.argv.slice(2)

function copy(from, to) {
  fs.mkdirSync(to, { recursive: true })
  let files = 0
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory()) files += copy(path.join(from, entry.name), path.join(to, entry.name))
    else {
      fs.copyFileSync(path.join(from, entry.name), path.join(to, entry.name))
      files++
    }
  }
  return files
}

// Нынешняя сборка окна становится образцом: с ней стенд будет сравнивать окно после правок
function keep() {
  const { words, options } = parse(rest, ['as'])
  if (words.length > 0) throw new UsageError('Лишние слова: ' + words.join(' ') + '. Имя образца задаётся так: as=имя')
  if (!fs.existsSync(path.join(BUILDS.new, 'index.html'))) throw new UsageError('Окно не собрано: нет ' + shown(path.join(BUILDS.new, 'index.html')) + '. Собрать: npm run build')
  const name = options.as || 'old'
  const target = path.join(folder(name, 'as'), 'dist')
  const replaced = fs.existsSync(target)
  fs.rmSync(target, { recursive: true, force: true })
  const files = copy(BUILDS.new, target)
  console.log('Образец ' + (replaced ? 'заменён' : 'сохранён') + ': ' + shown(target) + ', файлов: ' + files)
  console.log(name === 'old' ? 'Сравнить с ним окно после правок: npm run parity' : 'Сравнить с ним окно после правок: npm run parity old=' + shown(target))
}

function start() {
  // Ошибку в параметрах съёмки лучше назвать сразу, не запуская Electron
  if (command === 'shoot') shootPlan(rest)
  // Из Node это путь к electron.exe. PARITY_ELECTRON — другой electron.exe: так окно снимают другой версией Electron
  const electron = process.env.PARITY_ELECTRON || require('electron')
  const env = { ...process.env }
  // С этой переменной Electron работает как обычный Node и окон не открывает
  delete env.ELECTRON_RUN_AS_NODE
  // «--» нужен перед параметрами: old=F:/папка Electron принимает за ссылку и, если за ней идёт что-то ещё, молча выходит
  const child = spawn(electron, [path.join(__dirname, 'main.js'), '--', command, ...rest], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let errors = ''
  let first = true
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (text) => {
    // Electron под Windows при запуске сам печатает пустую строку: её не показываем
    process.stdout.write(first ? text.replace(/^\r?\n/, '') : text)
    first = false
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (text) => {
    errors += text
  })
  child.on('error', (err) => {
    console.error('Electron не запустился: ' + err.message)
    process.exit(2)
  })
  // close, а не exit: он приходит, когда всё напечатанное стендом уже прочитано
  child.on('close', (code) => {
    // Свои сообщения Chromium (о видеокарте и подобном) нужны, только если стенд упал
    if (code !== 0 && code !== 1 && errors.trim() !== '') console.error(errors.trim())
    process.exit(code === 0 || code === 1 ? code : 2)
  })
}

try {
  if (command === 'keep') keep()
  else if (['shoot', 'diff', 'runs', 'crop'].includes(command)) start()
  else {
    console.log(USAGE)
    process.exit(command === undefined || command === 'help' ? 0 : 2)
  }
} catch (err) {
  if (!(err instanceof UsageError)) throw err
  console.error(err.message)
  process.exit(2)
}
