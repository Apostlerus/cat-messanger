// Оформление для телефона из оформления компьютера: цвета тем и значки. Источник один — renderer/src/shared/ui,
// а здесь из него делаются файлы для React Native, который не знает ни CSS, ни <svg> страницы.
//
//   node scripts/phonekit.js           записать заново
//   node scripts/phonekit.js --check   проверить, что записанное не отстало (зовёт npm run fsd)
//
// Рисунки стикеров и реакций делает отдельная команда, scripts/phoneart.js: ей нужен Electron.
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

function tokens() {
  const css = fs.readFileSync(path.join(KIT, 'theme', 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const themes = Object.fromEntries(THEMES.map((name) => [name, {}]))
  const common = {}
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const own = THEMES.find((name) => selector.trim().endsWith(`[data-theme='${name}']`))
    // Фоны чата (data-wallpaper) телефону пока не нужны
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
    return { ...out, wallpaper: wallpaper(all['wallpaper-theme']), wallpaperDot: color(all['wallpaper-dot']) }
  }
  const sizes = {}
  for (const [name, value] of Object.entries(common)) {
    const found = /^(font-size|radius|space|size)-(.+)$/.exec(name)
    if (found === null || !value.endsWith('px')) continue
    const group = camel(found[1])
    sizes[group] = { ...sizes[group], [found[2]]: parseFloat(value) }
  }
  const print = (value) => JSON.stringify(value, null, 2).replace(/"([A-Za-z]\w*)":/g, '$1:').replace(/"/g, "'")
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
  [path.join(OUT, 'icons', 'drawings.ts')]: icons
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
  console.log(late === 0 ? 'Оформление телефона не отстало: цвета и значки те же' : 'Выполните: node scripts/phonekit.js')
  process.exit(late === 0 ? 0 : 1)
}
