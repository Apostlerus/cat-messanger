// Не отстал ли стенд сверки окна от самого окна. Electron не нужен, хватает нескольких секунд.
//
//   npm run parity:check   только эта проверка; её же вызывают npm run typecheck и npm run parity
//
// Зачем: стенд сравнивает два окна между собой. Если подставное ядро не знает новой команды или отдаёт чат без нового
// поля, ломаются оба окна одинаково, и сравнение этого не видит. Поэтому данные стенда сверяются с кодом окна:
//   1. типы     — core.js и scenes.js проверяет TypeScript: данные сцен описаны типами окна (строки @type);
//   2. ответы   — для каждого запроса окна, request<T>('команда') и остальных каналов, в core.js есть ответ,
//                 и по типу он подходит под T;
//   3. команды  — команды ядра в core.js те же, что пропускает главный процесс (WINDOW_METHODS в electron/methods.js),
//                 а каналы — те же, что в electron/preload.js;
//   4. сцены    — данные каждой сцены собираются, имена сцен не повторяются, а метки data-testid и имена запросов,
//                 которые сцены называют, есть в окне.
//
// Код выхода: 0 — стенд не отстал, 1 — отстал.
const fs = require('fs')
const path = require('path')
const ts = require('typescript')
const { CHANNELS, NAMES, RPC, SINGLE } = require('./core')
const { SCENES, base } = require('./scenes')

const ROOT = path.join(__dirname, '..', '..')
const WINDOW = path.join(ROOT, 'renderer')
const CORE = path.join(__dirname, 'core.js')
const CHECKED = [CORE, path.join(__dirname, 'scenes.js')]

const problems = []
const shown = (file) => path.relative(ROOT, file).split(path.sep).join('/')
const report = (rule, where, text) => problems.push(rule + ': ' + where + ' — ' + text)
const placeOf = (node) => {
  const file = node.getSourceFile()
  return shown(file.fileName) + ':' + (file.getLineAndCharacterOfPosition(node.getStart()).line + 1)
}

// ------------------------------------------------------------------ 1. типы

// Настройки те же, что у окна, с одним послаблением: стенд написан на JavaScript, и типы в нём стоят там, где
// описывают данные окна, а не у каждого параметра
const config = ts.getParsedCommandLineOfConfigFile(path.join(WINDOW, 'tsconfig.json'), { allowJs: true, checkJs: true, noImplicitAny: false, noUnusedParameters: false }, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: (problem) => {
    throw new Error(ts.flattenDiagnosticMessageText(problem.messageText, '\n'))
  }
})
const program = ts.createProgram([...config.fileNames, ...CHECKED], config.options)
const checker = program.getTypeChecker()
for (const name of CHECKED) {
  const file = program.getSourceFile(name)
  for (const problem of [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)]) {
    const line = file.getLineAndCharacterOfPosition(problem.start || 0).line + 1
    report('типы', shown(name) + ':' + line, ts.flattenDiagnosticMessageText(problem.messageText, ' '))
  }
}

// ------------------------------------------------------------------ 2. ответы

// Функции окна, которыми оно спрашивает (renderer/src/shared/api/bridge.ts), и таблицы ответов в core.js
const ASKS = { request: 'RPC', setupRequest: 'SETUP', lockRequest: 'LOCK', secretRequest: 'SECRET', updateRequest: 'UPDATE', screenRequest: 'SCREEN', filesRequest: 'FILES', linksRequest: 'LINKS', noticesRequest: 'NOTICES' }

// Таблица ответов из core.js: имя -> тип функции-ответа
function answersOf(name) {
  const out = new Map()
  ts.forEachChild(program.getSourceFile(CORE), (statement) => {
    if (!ts.isVariableStatement(statement)) return
    for (const one of statement.declarationList.declarations) {
      if (one.name.getText() !== name) continue
      for (const property of checker.getTypeAtLocation(one.name).getProperties()) out.set(property.name, checker.getTypeOfSymbolAtLocation(property, one))
    }
  })
  if (out.size === 0) throw new Error('В core.js нет таблицы ' + name)
  return out
}
// Подходит ли ответ стенда окну. any подошёл бы к чему угодно, поэтому не годится и он
function compare(answer, wanted, what, where) {
  const given = answer.getCallSignatures()[0].getReturnType()
  if (given.flags & ts.TypeFlags.Any) return report('ответы', where, 'у ответа на ' + what + ' в core.js нет типа (any): проверить его нельзя')
  if (checker.isTypeAssignableTo(given, wanted)) return
  const text = (type) => checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation).slice(0, 300)
  report('ответы', where, 'окно ждёт на ' + what + ' ответ вида ' + text(wanted) + ', а core.js отдаёт ' + text(given))
}

const windowFiles = program.getSourceFiles().filter((file) => !file.isDeclarationFile && path.resolve(file.fileName).startsWith(path.join(WINDOW, 'src') + path.sep))
const bridge = windowFiles.find((file) => file.fileName.endsWith('/shared/api/bridge.ts'))
if (bridge === undefined) throw new Error('Не найден renderer/src/shared/api/bridge.ts')
const tables = Object.fromEntries(Object.entries(ASKS).map(([ask, name]) => [ask, answersOf(name)]))
const asked = Object.fromEntries(Object.keys(ASKS).map((ask) => [ask, new Set()]))

for (const file of windowFiles) {
  if (file === bridge) continue
  const visit = (node) => {
    ts.forEachChild(node, visit)
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !Object.hasOwn(ASKS, node.expression.text)) return
    const ask = node.expression.text
    const [first] = node.arguments
    const what = ask + '(' + (first ? first.getText() : '') + ')'
    if (!first || !ts.isStringLiteral(first)) return report('ответы', placeOf(node), what + ': имя запроса не записано строкой, и ответ на него не проверить')
    const answer = tables[ask].get(first.text)
    asked[ask].add(first.text)
    if (answer === undefined) return report('ответы', placeOf(node), 'на ' + what + ' в core.js нет ответа: добавить в таблицу ' + ASKS[ask])
    if (!node.typeArguments) return report('ответы', placeOf(node), what + ': не сказано, какой ответ ждёт окно (request<…>), и сверить его не с чем')
    compare(answer, checker.getTypeFromTypeNode(node.typeArguments[0]), what, placeOf(node))
  }
  visit(file)
}
// Ответ, которого никто не ждёт: команду переименовали или убрали. Команды ядра сверяются ниже со своим списком
for (const ask of Object.keys(ASKS)) {
  for (const name of tables[ask].keys()) {
    if (ask !== 'request' && !asked[ask].has(name)) report('ответы', 'scripts/parity/core.js', ASKS[ask] + ': ' + name + ' — такого запроса в окне больше нет')
  }
}
// Запросы без действия: их типы названы в самом bridge.ts
const single = answersOf('SINGLE')
const shape = (name) => {
  const found = bridge.statements.find((one) => ts.isInterfaceDeclaration(one) && one.name.text === name)
  if (found === undefined) throw new Error('В bridge.ts нет ' + name)
  return checker.getTypeAtLocation(found)
}
compare(single.get('info'), shape('AppInfo'), 'appInfo()', shown(bridge.fileName))
compare(single.get('files-offer'), shape('OfferedFile'), 'offerFile()', shown(bridge.fileName))

// ------------------------------------------------------------------ 3. команды и каналы

// Чего нет в одном из списков
function differ(rule, ours, theirs, where) {
  for (const name of theirs) if (!ours.includes(name)) report(rule, where, name + ': в core.js нет ответа')
  for (const name of ours) if (!theirs.includes(name)) report(rule, 'scripts/parity/core.js', name + ': такого нет в ' + where)
}
const MAIN = path.join(ROOT, 'electron', 'methods.js')
const list = /const WINDOW_METHODS = new Set\(\[([\s\S]*?)\]\)/.exec(fs.readFileSync(MAIN, 'utf8'))
if (list === null) throw new Error('В electron/methods.js не найден список WINDOW_METHODS')
differ('команды', Object.keys(RPC), [...list[1].replace(/\/\/.*$/gm, '').matchAll(/'([^']+)'/g)].map((match) => match[1]), shown(MAIN))

const PRELOAD = path.join(ROOT, 'electron', 'preload.js')
const channels = [...fs.readFileSync(PRELOAD, 'utf8').matchAll(/ipcRenderer\.(?:invoke|send)\('([^']+)'/g)].map((match) => match[1])
// На эти сообщения окну не отвечают. copy и unread стенд записывает (shoot.js), а edge-* страница шлёт, только пока
// окно тянут за край: стенд его не тянет
const SILENT = ['copy', 'unread', 'edge-taken', 'edge-start']
differ('команды', [...Object.keys(CHANNELS), ...Object.keys(SINGLE), ...SILENT], [...new Set(channels)], shown(PRELOAD))

// ------------------------------------------------------------------ 4. сцены

// Все строки окна: среди них и метки data-testid. Метка бывает составной ('snooze-' + id), поэтому начала строк,
// к которым что-то прибавляют, запоминаются отдельно
const texts = new Set()
const starts = new Set()
for (const file of windowFiles) {
  const visit = (node) => {
    ts.forEachChild(node, visit)
    if (!ts.isStringLiteralLike(node)) return
    texts.add(node.text)
    if (ts.isBinaryExpression(node.parent) && node.parent.left === node && node.text.endsWith('-')) starts.add(node.text)
  }
  visit(file)
}
const isMark = (id) => texts.has(id) || [...starts].some((start) => id.startsWith(start) && id.length > start.length)

// Метки, которые называет шаг: помощники t.q, t.click, t.wait и t.type, поиск по data-testid, мышь над элементом
function marksOf(step) {
  if (typeof step !== 'string') return 'hover' in step ? [step.hover[0]] : []
  return [...step.matchAll(/\bt\.(?:q|click|wait|type)\(\s*["']([^"']+)["']/g), ...step.matchAll(/data-testid="([^"]+)"/g)].map((match) => match[1])
}

const names = new Set()
for (const scene of SCENES) {
  const where = 'сцена ' + scene.name
  if (names.has(scene.name)) report('сцены', where, 'имя уже занято: снимки затёрли бы друг друга')
  names.add(scene.name)
  if (scene.twin !== undefined && !SCENES.some((other) => other.name === scene.twin)) report('сцены', where, 'в twin сцена, которой нет: ' + scene.twin)
  const state = base()
  try {
    if (scene.state) scene.state(state)
  } catch (err) {
    report('сцены', where, 'данные не собираются: ' + err.message)
    continue
  }
  for (const name of Object.keys({ ...state.fail, ...state.slow })) {
    if (!NAMES.includes(name)) report('сцены', where, 'в fail или slow запрос, которого нет: ' + name)
  }
  for (const id of new Set((scene.steps || []).flatMap(marksOf))) {
    if (!isMark(id)) report('сцены', where, 'метки data-testid «' + id + '» в окне больше нет')
  }
}

// ------------------------------------------------------------------ итог

if (problems.length > 0) {
  console.error('Стенд сверки окна отстал от окна (scripts/parity):\n  ' + problems.join('\n  '))
  process.exit(1)
}
const total = Object.values(asked).reduce((sum, one) => sum + one.size, 0)
console.log('Стенд сверки окна не отстал: запросов окна ' + total + ', сцен ' + SCENES.length)
