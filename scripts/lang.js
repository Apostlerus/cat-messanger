// Переведены ли надписи: npm run lang
//
// Заметки о выпусках тоже на двух языках: docs/release-notes.md и docs/release-notes.en.md. Проверка сверяет, что версии
// и пункты в них одни и те же.
//
// Надпись в коде написана по-русски, она же ключ словаря: t('Закрыть'), plural(n, '{n} чат|{n} чата|{n} чатов').
// Словарей два, и у каждого своя часть кода:
//   renderer/src/shared/lang/en.json   окно на компьютере и на телефоне
//   core/en.json                       ядро, главный процесс, телефон без окна, бот
// Проверка находит надписи без перевода, переводы без надписи, разные подстановки в двух языках и русский текст,
// который забыли отдать в t. С --missing печатает недостающие ключи, готовые к вставке в словарь.
const fs = require('fs')
const path = require('path')
const ts = require('typescript')

const ROOT = path.join(__dirname, '..')
const RU = /[А-Яа-яЁё]/

const PARTS = [
  {
    title: 'окно',
    file: 'renderer/src/shared/lang/en.json',
    dirs: ['renderer/src', 'mobile/src'],
    // Витрина UI kit видна только разработчику; остальное здесь — не надписи, а то, что узнают в тексте
    skip: /pages\/ui-kit|app\/kit\.tsx|shared\/lang\/(?!wire)|apply-update\/lib\/notes\.ts/,
    raw: {
      'renderer/src/entities/message/lib/sticker.ts': 'текст стикера внутри сообщения',
      'renderer/src/entities/message/config/stickers.ts': 'названия стикеров внутри сообщения',
      'renderer/src/shared/emoji/icq.ts': 'коды смайликов',
      'renderer/src/features/search-in-chat/lib/terms.ts': 'ё и е в поиске',
      'renderer/src/features/mention-people/lib/suggest.ts': 'слова, по которым находится @all',
      'renderer/src/features/choose-language/config/titles.ts': 'язык называет себя сам',
      'renderer/src/features/call/lib/mediaLine.ts': 'журнал',
      'renderer/src/shared/lib/links.ts': 'зоны адресов',
      'renderer/src/shared/lang/wire.ts': 'слова внутри сообщения, по которым их узнают',
      'renderer/src/shared/ui/lib/layers.ts': 'слой для других слоёв, не для человека',
      'mobile/src/entities/messenger/model/context.tsx': 'ошибка разработчика',
      'mobile/src/entities/call/model/context.tsx': 'ошибка разработчика',
      'mobile/src/shared/ui/theme/theme.tsx': 'ошибка разработчика'
    }
  },
  {
    title: 'ядро',
    file: 'core/en.json',
    dirs: ['core', 'electron', 'phone', 'worker', 'bot'],
    skip: /bot\/help\.js|core\/lang\.js/,
    raw: {}
  }
]

function* files(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* files(at)
    else if (/\.(ts|tsx|js)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) yield at
  }
}

const isText = (node) => ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)

// Одно русское слово, а переводов два: t('Ответить', { context: 'сообщение' }) — ключ «Ответить [сообщение]»
function contextOf(values) {
  if (values === undefined || !ts.isObjectLiteralExpression(values)) return ''
  const found = values.properties.find((one) => ts.isPropertyAssignment(one) && one.name.getText() === 'context')
  return found === undefined ? '' : ' [' + found.initializer.text + ']'
}

const holes = (text) => [...new Set(text.match(/\{\w+\}/g) || [])].sort().join(' ')

// Ключи одной части: ключ -> где встретился первый раз. left — русский текст мимо t
function collect({ dirs, skip, raw }) {
  const keys = new Map()
  const left = []
  for (const dir of dirs) {
    for (const file of files(path.join(ROOT, dir))) {
      const name = path.relative(ROOT, file).split(path.sep).join('/')
      if (skip.test(name)) continue
      const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : undefined)
      const where = (node) => name + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1)
      const visit = (node, inside) => {
        const called = ts.isCallExpression(node) && ts.isIdentifier(node.expression) ? node.expression.text : ''
        const at = called === 't' ? 0 : called === 'plural' ? 1 : -1
        if (at >= 0) {
          // t(a ? 'Один' : 'Другой') — тоже ключи
          const texts = (one) => (ts.isConditionalExpression(one) ? [...texts(one.whenTrue), ...texts(one.whenFalse)] : isText(one) ? [one] : [])
          for (const text of node.arguments[at] === undefined ? [] : texts(node.arguments[at])) {
            const key = text.text.trim() + contextOf(node.arguments[at + 1])
            if (key !== '' && !keys.has(key)) keys.set(key, where(text))
          }
        }
        if (!inside && at < 0 && raw[name] === undefined && RU.test(ts.isJsxText(node) || isText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) ? node.text : '')) left.push(where(node) + '  ' + node.text.trim().slice(0, 70))
        ts.forEachChild(node, (child) => visit(child, inside || at >= 0))
      }
      visit(source, false)
    }
  }
  return { keys, left }
}

// Слова, которых в коде рядом с t нет: они приходят из таблиц
function smileys() {
  const out = new Map()
  const icq = fs.readFileSync(path.join(ROOT, 'renderer/src/shared/emoji/icq.ts'), 'utf8')
  // ['smile', ':)', 'Улыбка', …
  for (const [, title] of icq.matchAll(/^ {2}\['\w+', '(?:[^'\\]|\\.)*', '([^']+)'/gm)) out.set(title, 'renderer/src/shared/emoji/icq.ts')
  return out
}

function stickers() {
  const out = new Map()
  const stickers = fs.readFileSync(path.join(ROOT, 'renderer/src/entities/message/config/stickers.ts'), 'utf8')
  for (const [, title] of stickers.matchAll(/^ {2}(?:sticker|busya)\('[\w-]+', '([^']+)'/gm)) out.set(title, 'renderer/src/entities/message/config/stickers.ts')
  return out
}

let bad = 0
const complain = (title, list) => {
  if (list.length === 0) return
  bad += list.length
  console.log('\n' + title + ': ' + list.length)
  for (const one of list.slice(0, 60)) console.log('  ' + one)
  if (list.length > 60) console.log('  … и ещё ' + (list.length - 60))
}

const missing = process.argv.includes('--missing')
for (const part of PARTS) {
  const { keys, left } = collect(part)
  // Названия стикеров нужны и ядру: оно пишет их в уведомлениях
  for (const [key, where] of [...(part.title === 'окно' ? smileys() : []), ...stickers()]) if (!keys.has(key)) keys.set(key, where)
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, part.file), 'utf8'))
  const none = [...keys].filter(([key]) => (RU.test(key) || /[«№]/.test(key)) && !Object.hasOwn(words, key))
  if (missing) {
    for (const [key] of none) console.log(JSON.stringify(key) + ': "",')
    continue
  }
  console.log(part.title + ': надписей ' + keys.size + ', переводов ' + Object.keys(words).length)
  complain('Без перевода', none.map(([key, where]) => where + '  ' + JSON.stringify(key)))
  complain('Перевод есть, а надписи нет', Object.keys(words).filter((key) => !keys.has(key)))
  complain('Подстановки разные', [...keys.keys()].filter((key) => Object.hasOwn(words, key) && holes(key) !== holes(words[key])))
  complain('У числа со словом форм должно быть две', [...keys.keys()].filter((key) => key.split('|').length === 3 && Object.hasOwn(words, key) && words[key].split('|').length !== 2))
  complain('В переводе русские буквы или кавычки', Object.keys(words).filter((key) => RU.test(words[key]) || /[«»№]/.test(words[key])))
  if (part.title === 'окно') complain('Русский текст мимо t', left)
}
// Версия -> сколько в ней пунктов и абзацев
function notes(file) {
  const out = new Map()
  let count = null
  for (const line of fs.readFileSync(path.join(ROOT, 'docs', file), 'utf8').split(/\r?\n/)) {
    const head = /^###\s+(\d+\.\d+\.\d+)/.exec(line)
    if (head !== null) out.set((count = head[1]), 0)
    else if (/^##\s/.test(line)) count = null
    else if (count !== null && line.trim() !== '') out.set(count, out.get(count) + 1)
  }
  return out
}

if (!missing) {
  const [ru, en] = [notes('release-notes.md'), notes('release-notes.en.md')]
  console.log('заметки о выпусках: версий ' + ru.size + ', переведено ' + en.size)
  complain('Версии в заметках не те или не в том порядке', [...ru.keys()].join() === [...en.keys()].join() ? [] : [[...ru.keys()].filter((one) => !en.has(one)).join(' ') || 'порядок версий разный'])
  complain('В заметках о версии разное число пунктов', [...ru].filter(([version, count]) => en.has(version) && en.get(version) !== count).map(([version, count]) => version + ': по-русски ' + count + ', по-английски ' + en.get(version)))
}
if (!missing) console.log(bad === 0 ? '\nИтог: переведено всё.' : '\nИтог: поправить нужно ' + bad + '.')
process.exitCode = bad === 0 ? 0 : 1
