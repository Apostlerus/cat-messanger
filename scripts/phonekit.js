// Оформление для телефона из оформления компьютера: цвета тем и значки. Источник один — renderer/src/shared/ui,
// а здесь из него делаются файлы для React Native, который не знает ни CSS, ни <svg> страницы.
//
//   node scripts/phonekit.js           записать заново
//   node scripts/phonekit.js --check   проверить, что записанное не отстало (зовёт npm run fsd)
//
// Рисунки стикеров и реакций делает отдельная команда, scripts/phoneart.js: ей нужен Electron. Картинки эмодзи у телефона
// свои, крупнее: их не сделать, а только положить, и --check следит, чтобы набор был тот же.
const fs = require('fs')
const path = require('path')
const Module = require('module')
const ts = require('typescript')

const ROOT = path.join(__dirname, '..')
const KIT = path.join(ROOT, 'renderer', 'src', 'shared', 'ui')
const OUT = path.join(ROOT, 'mobile', 'src', 'shared', 'ui')
const HEAD = '// Этот файл пишет scripts/phonekit.js из renderer/src/shared/ui. Руками не править\n'
const THEMES = ['light', 'dark', 'manul', 'busya']

const camel = (name) => name.replace(/-([a-z0-9])/g, (found, letter) => letter.toUpperCase())

// rgb(0 0 0 / 32%) -> rgba(0, 0, 0, 0.32): запись через пробелы React Native понимает не везде
function color(value) {
  const found = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)%\)$/.exec(value)
  return found === null ? value : `rgba(${found[1]}, ${found[2]}, ${found[3]}, ${Number(found[4]) / 100})`
}

const styles = () => fs.readFileSync(path.join(KIT, 'theme', 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const print = (value) => JSON.stringify(value, null, 2).replace(/"([A-Za-z]\w*)":/g, '$1:').replace(/"/g, "'")

// light-dark(a, b) — цвет, который зависит от темы. Нужный берём сразу
const shade = (value, dark) => value.replace(/light-dark\(\s*((?:[^(),]|\([^()]*\))+),\s*((?:[^(),]|\([^()]*\))+)\)/g, (found, light, other) => (dark ? other : light).trim())

function tokens() {
  const css = styles()
  const themes = Object.fromEntries(THEMES.map((name) => [name, {}]))
  const common = {}
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const own = THEMES.find((name) => selector.trim().endsWith(`[data-theme='${name}']`))
    // Фоны чата — отдельно, papers()
    if (selector.includes('data-wallpaper')) continue
    const target = own === undefined ? common : themes[own]
    for (const [, name, value] of body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) target[name] = value.replace(/\s+/g, ' ').trim()
    if (own !== undefined) target.scheme = /color-scheme:\s*(\w+)/.exec(body)[1]
  }
  const wallpaper = (value) => {
    const found = /^linear-gradient\((\d+)deg, (.+)\)$/.exec(value)
    const stops = found[2].split(', ').map((stop) => stop.split(' '))
    return { angle: Number(found[1]), stops: stops.map(([tone, at]) => [tone, Number(at.replace('%', '')) / 100]) }
  }
  const whole = (theme) => {
    // Чего в теме не сказано, то как в светлой: так же и в CSS
    const all = { ...common, ...themes.light, ...theme }
    const out = { dark: all.scheme === 'dark' }
    for (const [name, value] of Object.entries(all)) {
      if (!name.startsWith('color-')) continue
      out[camel(name.slice('color-'.length))] = name === 'color-author' ? value : color(value)
    }
    return { ...out, wallpaper: wallpaper(all['wallpaper-theme']), wallpaperDot: color(all['wallpaper-dot']), wallpaperDim: color(shade(all['wallpaper-dim'], out.dark)) }
  }
  const sizes = {}
  for (const [name, value] of Object.entries(common)) {
    const found = /^(font-size|radius|space|size)-(.+)$/.exec(name)
    if (found === null || !value.endsWith('px')) continue
    const group = camel(found[1])
    sizes[group] = { ...sizes[group], [found[2]]: parseFloat(value) }
  }
  const list = THEMES.map((name) => `  ${name}: ${print(whole(themes[name])).replace(/\n/g, '\n  ')}`).join(',\n')
  return (
    HEAD +
    `export interface Wallpaper {\n  angle: number\n  stops: [string, number][]\n}\n\n` +
    `export interface Colors {\n` +
    Object.entries(whole(themes.light))
      .map(([name, value]) => `  ${name}: ${name === 'wallpaper' ? 'Wallpaper' : typeof value}`)
      .join('\n') +
    `\n}\n\nexport type Theme = ${THEMES.map((name) => `'${name}'`).join(' | ')}\n\n` +
    `export const THEMES: Record<Theme, Colors> = {\n${list}\n}\n\n` +
    Object.entries(sizes)
      .map(([name, value]) => `export const ${name} = ${print(value)}\n`)
      .join('\n')
  )
}

// Значки: компоненты страницы превращаются в готовый текст SVG. Рисует его react-native-svg
// Перелив CSS: под углом или кругами от точки. null — тот, что у темы
function sheen(value) {
  if (value === 'var(--wallpaper-theme)') return null
  const [, kind, inside] = /^(linear|radial)-gradient\((.+)\)$/.exec(value)
  const parts = inside.split(/,\s*(?![^(]*\))/)
  const head = /^(?:([\d.]+)deg|ellipse at ([\d.]+)% ([\d.]+)%)$/.exec(parts[0])
  const stops = (head === null ? parts : parts.slice(1)).map((stop, i, all) => {
    const [tone, at] = stop.trim().split(' ')
    return [tone, at === undefined ? i / (all.length - 1) : parseFloat(at) / 100]
  })
  return kind === 'radial' ? { from: [Number(head[2]) / 100, Number(head[3]) / 100], stops } : { angle: head === null ? 180 : Number(head[1]), stops }
}

// Рисунок, которым замощён фон: точка посреди клетки или картинка SVG. На телефоне это один контур на клетку.
// Цвет null — точки темы
const round = (value) => Number(value.toFixed(2))
function oval(x, y, rx, ry, turn) {
  const [dx, dy] = [round(rx * Math.cos(turn)), round(rx * Math.sin(turn))]
  const arc = `a${rx} ${ry} ${round((turn * 180) / Math.PI)} 1 0 `
  return `M${round(x - dx)} ${round(y - dy)}${arc}${round(2 * dx)} ${round(2 * dy)}${arc}${round(-2 * dx)} ${round(-2 * dy)}Z`
}
function drawing(value, size) {
  if (value === 'none') return null
  const tile = size.split(' ').map(parseFloat)
  const dot = /^radial-gradient\((var\(--wallpaper-dot\)|rgb\([^)]+\)) ([\d.]+)px, transparent ([\d.]+)px\)$/.exec(value)
  // Край точки в CSS размыт между двумя размерами: берём средний
  if (dot !== null) {
    const r = round((Number(dot[2]) + Number(dot[3])) / 2)
    return { d: oval(tile[0] / 2, tile[1] / 2, r, r, 0), tile, color: dot[1].startsWith('var') ? null : color(dot[1]) }
  }
  const svg = decodeURIComponent(/^url\("data:image\/svg\+xml,(.+)"\)$/.exec(value)[1])
  const shapes = []
  for (const [, x, y, angle, inside] of svg.matchAll(/<g transform='translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)'>(.+?)<\/g>/g)) {
    const turn = (Number(angle) * Math.PI) / 180
    for (const [, attrs] of inside.matchAll(/<(?:ellipse|circle) ([^/]+)\/>/g)) {
      const of = (name) => Number((new RegExp('\\b' + name + "='([^']+)'").exec(attrs) || [0, NaN])[1])
      const [cx, cy, rx, ry] = [of('cx'), of('cy'), of('rx') || of('r'), of('ry') || of('r')]
      shapes.push(oval(Number(x) + cx * Math.cos(turn) - cy * Math.sin(turn), Number(y) + cx * Math.sin(turn) + cy * Math.cos(turn), rx, ry, turn))
    }
  }
  return { d: shapes.join(''), tile, color: `rgba(255, 255, 255, ${/fill-opacity='([^']+)'/.exec(svg)[1]})` }
}

// Готовые фоны чата: названия — из theme/wallpaper.ts, вид в светлой и тёмной теме — из tokens.css
function papers() {
  const names = [...fs.readFileSync(path.join(KIT, 'theme', 'wallpaper.ts'), 'utf8').matchAll(/\{ id: '(\w+)', title: (t\('[^']+'\)) \}/g)]
  const looks = Object.fromEntries(names.map(([, id]) => [id, { both: {}, dark: {} }]))
  for (const [, selectors, body] of styles().matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const found = Object.fromEntries([...body.matchAll(/--([a-z0-9-]+):\s*([^;]+(?:;utf8[^;]+)?);/g)].map(([, name, value]) => [name, value.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim()]))
    for (const selector of selectors.split(',')) {
      const id = (/\[data-wallpaper='(\w+)'\]\s*$/.exec(selector) || [])[1]
      // У тёмных тем рисунок может быть свой: он назван вместе с темой
      if (looks[id] !== undefined) Object.assign(looks[id][/data-theme='(dark|busya)'/.test(selector) ? 'dark' : 'both'], found)
    }
  }
  const look = ({ both, dark }, night) => {
    const all = night ? { ...both, ...dark } : both
    return { sheen: sheen(shade(all.wallpaper, night)), drawing: drawing(all['wallpaper-pattern'], all['wallpaper-pattern-size'] ?? '') }
  }
  return (
    HEAD +
    `import { t } from '@/shared/lang'\n\n` +
    `// Перелив: под углом angle, как в CSS, или кругами от точки from (доли ширины и высоты)\n` +
    `export interface Sheen {\n  angle?: number\n  from?: [x: number, y: number]\n  stops: [color: string, at: number][]\n}\n` +
    `// Рисунок, которым замощено всё место. line — толщина контура; нет — он залит\n` +
    `export interface Drawing {\n  d: string\n  tile: [width: number, height: number]\n  color: string\n  line?: number\n}\n\n` +
    `export type PaperId = ${names.map(([, id]) => `'${id}'`).join(' | ')}\n` +
    `export const PAPER_TITLES: Record<PaperId, string> = {\n${names.map(([, id, title]) => `  ${id}: ${title}`).join(',\n')}\n}\n\n` +
    `// Вид в светлой и в тёмной теме. Перелив null — как у темы, цвет рисунка null — её точки\n` +
    `interface Look {\n  sheen: Sheen | null\n  drawing: (Omit<Drawing, 'color'> & { color: string | null }) | null\n}\n` +
    `export const PAPERS: Record<PaperId, { light: Look; dark: Look }> = {\n${names.map(([, id]) => `  ${id}: ${print({ light: look(looks[id], false), dark: look(looks[id], true) }).replace(/\[\s+([^[\]{}]+?)\s+\]/g, (found, list) => '[' + list.replace(/\s+/g, ' ') + ']').replace(/\n/g, '\n  ')}`).join(',\n')}\n}\n`
  )
}

function icons() {
  const file = path.join(KIT, 'icons', 'index.tsx')
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }
  })
  const load = Module.createRequire(file)
  const part = { exports: {} }
  new Function('require', 'module', 'exports', outputText)((name) => (name.endsWith('.css') ? new Proxy({}, { get: () => undefined }) : load(name)), part, part.exports)
  const { createElement } = load('react')
  const { renderToStaticMarkup } = load('react-dom/server')
  const rows = Object.entries(part.exports)
    .filter(([name, value]) => name.endsWith('Icon') && typeof value === 'function')
    .map(([name, value]) => {
      const svg = renderToStaticMarkup(createElement(value, { size: 24 }))
        .replace(' aria-hidden="true"', '')
        .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
      return `  ${name.replace(/Icon$/, '')}: '${svg}'`
    })
  return HEAD + `export const DRAWINGS = {\n${rows.join(',\n')}\n} as const\n\nexport type IconName = keyof typeof DRAWINGS\n`
}

const files = {
  [path.join(OUT, 'theme', 'tokens.ts')]: tokens,
  [path.join(OUT, 'theme', 'papers.ts')]: papers,
  [path.join(OUT, 'icons', 'drawings.ts')]: icons
}

// Каких картинок эмодзи не хватает телефону и какие у него лишние
function emojiApart() {
  const names = (...place) => new Set(fs.readdirSync(path.join(ROOT, ...place)).map((name) => name.replace(/\.webp$/, '')))
  const ours = names('renderer', 'src', 'shared', 'emoji', 'fluent')
  const theirs = names('mobile', 'modules', 'kot-core', 'emoji', 'fluent')
  return { missing: [...ours].filter((name) => !theirs.has(name)), extra: [...theirs].filter((name) => !ours.has(name)) }
}

const checking = process.argv.includes('--check')
let late = 0
for (const [file, make] of Object.entries(files)) {
  const text = make()
  const name = path.relative(ROOT, file).replace(/\\/g, '/')
  if (checking) {
    const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : ''
    if (now === text) continue
    late++
    console.log('  отстал от компьютера: ' + name)
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
    console.log('записан ' + name)
  }
}
if (checking) {
  if (late > 0) console.log('Выполните: node scripts/phonekit.js')
  const { missing, extra } = emojiApart()
  if (missing.length > 0) console.log('  на телефоне нет картинок эмодзи: ' + missing.join(', ') + '. Положите их в mobile/modules/kot-core/emoji/fluent')
  if (extra.length > 0) console.log('  на телефоне лишние картинки эмодзи: ' + extra.join(', '))
  const same = late + missing.length + extra.length === 0
  if (same) console.log('Оформление телефона не отстало: цвета, значки и эмодзи те же')
  process.exit(same ? 0 : 1)
}
