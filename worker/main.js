// Фоновый процесс. Здесь живёт ядро: диск, сеть, чаты.
// Его запускает главный процесс Electron (electron/main.js) через utilityProcess: это отдельный процесс
// того же Kot.exe, со своим Node внутри. Окна и Chromium в нём нет.
//
// Связь с главным процессом — process.parentPort. По нему в обе стороны идут строки JSON:
//   запрос   { id, method, params }
//   ответ    { id, result }  или  { id, error }
//   событие  { event, data }
// Строки, а не сами объекты: так ответ выглядит ровно как после JSON, и окно получает то же, что раньше.
//
// Аргументы запуска: папка данных; необязательно — свои узлы DHT («хост:порт,хост:порт»)
// и порог опоздания сообщения в миллисекундах; язык, на котором говорить об ошибках.
//
// Само ядро (core/) от Electron не зависит и работает и в Bare (npm run check:bare). Этот файл — только в Electron.
const { createApi } = require('./api')
const { unpack, createProbe } = require('./shell')
const { setLanguage, t } = require('../core/lang')

const port = process.parentPort
const send = (message) => port.postMessage(JSON.stringify(message))
const emit = (event, data = null) => send({ event, data })

setLanguage(process.argv[5])

const { api, close } = createApi({
  storage: process.argv[2],
  bootstrap: parseBootstrap(process.argv[3]),
  lateTolerance: process.argv[4] ? Number(process.argv[4]) : undefined,
  emit,
  updater: ({ root }) => ({ unpack, probe: createProbe(root) })
})

function parseBootstrap(text) {
  if (!text) return null
  return text.split(',').map((item) => {
    const [host, port] = item.split(':')
    return { host, port: Number(port) }
  })
}

api.language = async ({ language }) => setLanguage(language)

api.shutdown = async () => {
  await close()
  // Ответ должен успеть уйти, поэтому выходим не сразу
  setTimeout(() => process.exit(0), 50)
}

port.on('message', async ({ data }) => {
  let id = null
  try {
    const request = JSON.parse(String(data))
    id = request.id
    if (!Object.hasOwn(api, request.method)) throw new Error(t('Неизвестная команда: {method}', { method: request.method }))
    const result = await api[request.method](request.params || {})
    send({ id, result: result === undefined ? null : result })
  } catch (err) {
    // Любая ошибка уходит текстом с тем же номером: запрос всегда получает ответ
    send({ id, error: err.message })
  }
})

// Если главный процесс упадёт или его снимут в диспетчере задач, этот процесс завершится вместе с ним, сразу:
// закрыть хранилища он не успеет. Записанное от этого не теряется: каждая запись сразу попадает в файл журнала
// RocksDB, а не только в память процесса (проверено опытом, см. docs/decisions.md). При обычном выходе главный процесс сначала присылает
// shutdown (electron/main.js, stopWorker)

// Ошибка, которую никто не ждал, завершила бы процесс, а с ним и весь Kot. На телефоне так же (phone/main.js)
let told = { text: '', at: 0 }
const warn = (err) => {
  const text = String((err && err.message) || err)
  // Одно и то же подряд не повторяем: ошибка может сыпаться без остановки
  if (text === told.text && Date.now() - told.at < 1000) return
  told = { text, at: Date.now() }
  console.error('[worker] необработанная ошибка:', err)
  emit('warning', { text })
}
process.on('unhandledRejection', warn)
process.on('uncaughtException', warn)

emit('started', { node: process.versions.node, electron: process.versions.electron })
