// Проверка правил, по которым разложен код окна (renderer/src): слои Feature-Sliced Design и UI kit.
//
//   npm run fsd                          проверить renderer/src, а за ним окно телефона
//   node scripts/fsdcheck.js --phone     проверить окно телефона, mobile/src
//   node scripts/fsdcheck.js --root <папка>   проверить другую папку с той же раскладкой
//
// Что проверяется:
//   1. слои      — в renderer/src лежат только известные слои; срез импортирует только слои ниже своего;
//   2. срезы     — срезы одного слоя друг друга не импортируют;
//   3. вход      — чужой срез берут только через его index.ts («@/features/send-message», не глубже);
//                  у каждого среза index.ts есть; внутри среза пути относительные и за срез не выходят;
//   4. части     — внутри среза лежат только ui, model, api, lib, config, index.ts и logic.ts. В logic.ts — всё,
//                  кроме внешнего вида: отсюда срез берёт окно для телефона (mobile), поэтому ui в нём нет;
//   5. UI kit    — shared/ui ничего не берёт снаружи себя (кроме react и перевода надписей, shared/lang):
//                  его можно заменить целиком;
//   6. оформление — вне shared/ui в стилях нет своих цветов и шрифтов, только токены var(--…);
//   7. порядок   — файл стилей среза подключается последним: в собранной странице он встаёт после UI kit.
//   8. команды   — каждая команда ядра, которую окно шлёт через request('…'), есть в списке WINDOW_METHODS
//                  главного процесса (electron/methods.js). Иначе главный процесс её молча не пропустит.
//                  Проверяется только для renderer/src: у чужой папки списка нет.
//   9. размеры   — в стилях нет долей окна vh и vw, вместо них cqh и cqw. Пока окно тянут за край, страница
//                  больше окна (electron/edge.js), и vh считались бы от неё.
//
// У телефона правила те же, отличаются пути: своё он берёт через «~/…», а «@/…» — это код компьютера. Оттуда
// можно взять shared и срезы, у которых есть logic.ts. UI kit телефона стоит на React Native.
//
// Код выхода: 0 — нарушений нет, 1 — есть.
const fs = require('fs')
const path = require('path')
const ts = require('typescript')

const rootFlag = process.argv.indexOf('--root')
const PHONE = process.argv.includes('--phone')
const COMPUTER = path.join(__dirname, '..', 'renderer', 'src')
const ROOT = PHONE ? path.join(__dirname, '..', 'mobile', 'src') : path.resolve(rootFlag === -1 ? COMPUTER : process.argv[rootFlag + 1])
// С чего начинается путь к своему коду
const OWN = PHONE ? '~/' : '@/'

// Слои сверху вниз. Импортировать можно только из слоёв, стоящих в этом списке дальше
const LAYERS = ['app', 'pages', 'widgets', 'features', 'entities', 'shared']
// Слои, которые делятся на срезы (папки по смыслу). app и shared на срезы не делятся
const SLICED = ['pages', 'widgets', 'features', 'entities']
// Части среза
const SEGMENTS = ['ui', 'model', 'api', 'lib', 'config']
// Файлы, которые могут лежать прямо в renderer/src
const ROOT_FILES = ['vite-env.d.ts']
// Что UI kit берёт извне
const KIT_EXTERNAL = ['react', 'react/jsx-runtime', '@/shared/lang', ...(PHONE ? ['react-native', 'react-native-svg', 'react-native-safe-area-context'] : [])]
// Что телефон берёт из-за пределов mobile/src: модуль на Kotlin — только shared/native, рисунки — только shared/art
const OUTSIDE = { native: path.join(__dirname, '..', 'mobile', 'modules'), art: path.join(__dirname, '..', 'mobile', 'assets') }

const problems = []
const rel = (file) => path.relative(ROOT, file).split(path.sep).join('/')
const report = (file, line, rule, text) => problems.push({ file: rel(file), line, rule, text })

function walk(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

// Где лежит файл: слой, срез (у слоёв со срезами) или часть (у shared)
function place(file) {
  const parts = rel(file).split('/')
  const layer = parts[0]
  if (SLICED.includes(layer)) return { layer, slice: parts[1], inside: parts.slice(2) }
  if (layer === 'shared') return { layer, slice: parts[1], inside: parts.slice(2) }
  return { layer, slice: null, inside: parts.slice(1) }
}

const lineOf = (text, pos) => text.slice(0, pos).split('\n').length

// ------------------------------------------------------------------ 1. слои и что лежит в корне

if (!fs.existsSync(ROOT)) {
  console.error('Нет папки ' + ROOT)
  process.exit(1)
}

for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (entry.isDirectory()) {
    if (!LAYERS.includes(entry.name)) report(path.join(ROOT, entry.name), 0, 'слои', 'неизвестный слой: бывают ' + LAYERS.join(', '))
  } else if (!ROOT_FILES.includes(entry.name)) {
    report(path.join(ROOT, entry.name), 0, 'слои', 'файл лежит вне слоёв: его место в одном из ' + LAYERS.join(', '))
  }
}

// ------------------------------------------------------------------ 3–4. у среза есть вход и только известные части

const slices = {}
for (const layer of SLICED) {
  const dir = path.join(ROOT, layer)
  slices[layer] = []
  if (!fs.existsSync(dir)) continue
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (!entry.isDirectory()) {
      report(full, 0, 'срезы', 'в слое ' + layer + ' лежат только папки срезов')
      continue
    }
    slices[layer].push(entry.name)
    if (!fs.existsSync(path.join(full, 'index.ts'))) report(full, 0, 'вход', 'у среза нет index.ts: снаружи его нечем взять')
    for (const inner of fs.readdirSync(full, { withFileTypes: true })) {
      const ok = inner.isDirectory() ? SEGMENTS.includes(inner.name) : ['index.ts', 'logic.ts'].includes(inner.name)
      if (!ok) report(path.join(full, inner.name), 0, 'части', 'в срезе лежат только ' + SEGMENTS.join(', ') + ', index.ts и logic.ts')
    }
  }
}

// Части shared: у каждой свой index, через который её берут
const sharedDir = path.join(ROOT, 'shared')
const sharedSegments = fs.existsSync(sharedDir)
  ? fs
      .readdirSync(sharedDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  : []
for (const segment of sharedSegments) {
  const dir = path.join(sharedDir, segment)
  if (!fs.existsSync(path.join(dir, 'index.ts')) && !fs.existsSync(path.join(dir, 'index.tsx'))) {
    report(dir, 0, 'вход', 'у части shared нет index.ts: снаружи её нечем взять')
  }
}

// ------------------------------------------------------------------ 1–3, 5, 7. импорты

const files = walk(ROOT)
const code = files.filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith('.d.ts'))
let imports = 0

for (const file of code) {
  const text = fs.readFileSync(file, 'utf8')
  const here = place(file)
  const inKit = here.layer === 'shared' && here.slice === 'ui'
  const found = ts.preProcessFile(text, true, true).importedFiles
  const hereRank = LAYERS.indexOf(here.layer)

  found.forEach((item) => {
    const spec = item.fileName
    const line = lineOf(text, item.pos)
    imports++

    if (PHONE && spec.startsWith('@/')) {
      const parts = spec.slice(2).split('/')
      const target = path.join(COMPUTER, ...parts)
      if (inKit && !KIT_EXTERNAL.includes(spec)) report(file, line, 'UI kit', 'shared/ui не берёт ничего снаружи себя: ' + spec)
      else if (parts.length !== 2) report(file, line, 'вход', 'код компьютера берут через вход среза: «@/' + parts.slice(0, 2).join('/') + '», а не ' + spec)
      else if (!fs.existsSync(target) || (parts[0] !== 'shared' && !fs.existsSync(path.join(target, 'logic.ts')))) report(file, line, 'вход', 'телефону этот срез недоступен, у него нет logic.ts: ' + spec)
      return
    }

    if (spec.startsWith(OWN)) {
      const parts = spec.slice(2).split('/')
      const layer = parts[0]
      const rank = LAYERS.indexOf(layer)
      if (rank === -1) {
        report(file, line, 'слои', 'импорт из неизвестного слоя: ' + spec)
        return
      }
      if (inKit && !KIT_EXTERNAL.includes(spec)) {
        report(file, line, 'UI kit', 'shared/ui не берёт ничего снаружи себя: ' + spec)
        return
      }
      if (layer === 'app') {
        report(file, line, 'слои', 'из app не импортируют: это верхний слой')
        return
      }
      // Свой срез берут относительным путём
      if (layer === here.layer && parts[1] === here.slice && here.slice !== null) {
        report(file, line, 'вход', 'внутри среза пути относительные: ' + spec)
        return
      }
      if (rank < hereRank) {
        report(file, line, 'слои', here.layer + ' не импортирует ' + layer + ': слой выше берёт только слои ниже (' + spec + ')')
        return
      }
      if (rank === hereRank && SLICED.includes(layer)) {
        report(file, line, 'срезы', 'срез не импортирует соседний срез своего слоя: ' + spec)
        return
      }
      // Чужое берут через вход: «@/слой/срез» и не глубже
      if (parts.length !== 2) {
        report(file, line, 'вход', 'чужой срез берут через его index.ts: «' + OWN + parts.slice(0, 2).join('/') + '», а не ' + spec)
        return
      }
      const target = path.join(ROOT, parts[0], parts[1])
      if (!fs.existsSync(target)) report(file, line, 'вход', 'такого среза нет: ' + spec)
      return
    }

    if (spec.startsWith('.')) {
      // Относительный путь не выходит за свой срез (у app — за свой слой)
      const target = path.resolve(path.dirname(file), spec)
      if (PHONE && here.layer === 'shared' && here.slice in OUTSIDE && target.startsWith(OUTSIDE[here.slice] + path.sep)) return
      if (path.basename(file) === 'logic.ts' && here.inside.length === 1 && spec.startsWith('./ui')) report(file, line, 'части', 'в logic.ts внешнего вида нет: ' + spec)
      const home = here.slice === null ? path.join(ROOT, here.layer) : path.join(ROOT, here.layer, here.slice)
      if (target !== home && !target.startsWith(home + path.sep)) {
        report(file, line, 'вход', 'относительный путь выходит за свой срез: ' + spec + ' (чужое берут через «' + OWN + '…»)')
      }
      return
    }

    // Пакет из node_modules
    if (inKit && !KIT_EXTERNAL.includes(spec)) {
      report(file, line, 'UI kit', 'shared/ui берёт извне только ' + KIT_EXTERNAL.join(', ') + ': ' + spec)
    }
  })

  // Файл стилей подключён не последним: смотрим по порядку импортов (у UI kit тоже)
  const cssAt = found.findIndex((item) => item.fileName.endsWith('.module.css'))
  if (cssAt !== -1 && cssAt !== found.length - 1) {
    report(file, lineOf(text, found[cssAt].pos), 'порядок', 'файл стилей подключается последним, после всех остальных импортов')
  }
}

// ------------------------------------------------------------------ 6. оформление: вне UI kit только токены

// Свой цвет: #рррггг, rgb(…), hsl(…) и слова-цвета. Свой шрифт: font-family и font без var(…)
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|color-mix)\(/
const NAMED = /:\s*(?:white|black|red|green|blue|gray|grey|orange|yellow|purple|pink|silver)\s*(?:;|$)/
const FONT = /^\s*font(?:-family)?\s*:(?!\s*(?:inherit|var\())/

const WINDOW_SHARE = /\d[sld]?v(?:h|w|i|b|min|max)\b/

const styles = files.filter((file) => file.endsWith('.css'))
for (const file of styles) {
  const here = place(file)
  // Замечания в стилях не проверяем: в них можно писать что угодно
  const text = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (found) => found.replace(/[^\n]/g, ' '))
  text.split('\n').forEach((row, index) => {
    if (WINDOW_SHARE.test(row)) report(file, index + 1, 'размеры', 'доля окна через vh или vw: пока окно тянут за край, она неверная. Берите cqh или cqw — ' + row.trim())
  })
  if (here.layer === 'shared' && here.slice === 'ui') continue
  if (!file.endsWith('.module.css')) report(file, 0, 'оформление', 'стили среза лежат в файле *.module.css: общих стилей вне UI kit нет')
  text.split('\n').forEach((row, index) => {
    if (COLOR.test(row) || NAMED.test(row)) report(file, index + 1, 'оформление', 'свой цвет вне UI kit: берите токен var(--color-…) — ' + row.trim())
    if (FONT.test(row)) report(file, index + 1, 'оформление', 'свой шрифт вне UI kit: берите токен var(--font…) — ' + row.trim())
  })
}

// ------------------------------------------------------------------ команды ядра

let commands = 0
const MAIN = path.join(__dirname, '..', 'electron', 'methods.js')
if (ROOT === COMPUTER && fs.existsSync(MAIN)) {
  const list = /const WINDOW_METHODS = new Set\(\[([\s\S]*?)\]\)/.exec(fs.readFileSync(MAIN, 'utf8'))
  const allowed = new Set(list === null ? [] : [...list[1].matchAll(/'([^']+)'/g)].map((found) => found[1]))
  if (list === null) report(MAIN, 0, 'команды', 'в electron/methods.js не найден список WINDOW_METHODS')
  for (const file of code) {
    const text = fs.readFileSync(file, 'utf8')
    for (const found of text.matchAll(/(?<![.\w])request(?:<[^>]*>)?\(\s*'([^']+)'/g)) {
      commands++
      if (!allowed.has(found[1])) {
        report(file, lineOf(text, found.index), 'команды', 'команды «' + found[1] + '» нет в WINDOW_METHODS (electron/methods.js): главный процесс её не пропустит')
      }
    }
  }
}

// ------------------------------------------------------------------ итог

const count = (layer) => (slices[layer] || []).length
console.log('Раскладка ' + path.relative(process.cwd(), ROOT).split(path.sep).join('/') + ':')
console.log('  срезов: pages ' + count('pages') + ', widgets ' + count('widgets') + ', features ' + count('features') + ', entities ' + count('entities'))
console.log('  частей shared: ' + sharedSegments.join(', '))
console.log('  файлов кода ' + code.length + ', файлов стилей ' + styles.length + ', импортов проверено ' + imports)
if (commands > 0) console.log('  команд ядра из окна проверено: ' + commands)

if (problems.length === 0) {
  console.log('Итог: правила слоёв и UI kit соблюдены, нарушений нет.')
  process.exit(0)
}

problems.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
console.log('')
for (const item of problems) {
  console.log('  ' + item.file + (item.line > 0 ? ':' + item.line : '') + '  [' + item.rule + '] ' + item.text)
}
console.log('')
console.log('Итог: нарушений ' + problems.length + '.')
process.exit(1)
