// Точка входа движка Bare на телефоне. Его запускает приложение Android (mobile/modules/kot-core) и говорит с ним
// строками JSON (phone/lines.js).
//
// Из приложения:
//   { start: { dir, cache, version, deviceName, apk, bootstrap, update } }   первое сообщение: где данные и кто мы.
//                                                        Два последних — только у сборки для проверок
//   { id, channel, method, params }                      вопрос окна
//   { answer, result } или { answer, error }             ответ на нашу просьбу
//   { visible }                                          видно ли окно
//   { call }                                             весть о звонке (phone/calls.js)
//   { id, system, params }                               пора напомнить (alarm), нажали кнопку уведомления (button)
//                                                        или обновление не встало (install)
//   { stop: true }                                       закрыть хранилища: приложение завершается
// В приложение — слово, номер и JSON: большие ответы (картинки) приложение не разбирает, а отдаёт окну как есть.
//   r <номер> { ok, result }      ответ окну; при отказе { ok, error }
//   e { event, data }             событие окну
//   a <номер> <что> { … }         просьба к системе
//   s ready                       ядро поднялось или ждёт человека
//   s stopped                     хранилища закрыты
/* global Bare */
const { releaseKey, reserveKey } = require('../package.json')
const { Lines } = require('./lines')
const { Host } = require('./host')
const { setLanguage, t } = require('../core/lang')

let host = null
let nextAsk = 1
const asked = new Map()

const lines = new Lines(Bare.IPC, (message) => {
  onMessage(message).catch((err) => warn(err))
})

// Необработанная ошибка завершила бы всё приложение вместе с окном, поэтому она уходит предупреждением
const warn = (err) => {
  const text = String((err && err.message) || err)
  console.error('[kot] необработанная ошибка:', err)
  lines.send('e', { event: 'warning', data: { text } })
}
Bare.on('unhandledRejection', warn)
Bare.on('uncaughtException', warn)

function ask(what, params) {
  const id = nextAsk++
  return new Promise((resolve, reject) => {
    asked.set(id, { resolve, reject })
    lines.send('a ' + id + ' ' + what, params)
  })
}

async function onMessage(message) {
  if (message.answer !== undefined) {
    const waiting = asked.get(message.answer)
    if (waiting === undefined) return
    asked.delete(message.answer)
    if (message.error !== undefined) waiting.reject(new Error(message.error))
    else waiting.resolve(message.result)
  } else if (message.start !== undefined) {
    if (host !== null) return
    const { update = {}, language, ...start } = message.start
    setLanguage(language)
    // Откуда брать новые версии: адрес журнала выпусков тот же, что у компьютера
    const from = { key: releaseKey, reserve: reserveKey || null, platform: Bare.platform + '-' + Bare.arch, ...update }
    host = new Host({ ...start, update: from, ask, emit: (event) => lines.send('e', event) })
    await host.start().catch((err) => lines.send('e', { event: 'fatal', data: { text: t('Kot не запустился: {message}', { message: err.message }) } }))
    lines.send('s ready')
  } else if (message.language !== undefined) {
    setLanguage(message.language)
  } else if (message.visible !== undefined) {
    if (host !== null) host.visible(message.visible === true)
  } else if (message.call !== undefined) {
    if (host !== null) host.media(message.call)
  } else if (message.stop === true) {
    if (host !== null) await host.close()
    lines.send('s stopped')
  } else if (message.system !== undefined) {
    lines.send('r ' + message.id, host === null ? { ok: false, error: t('Ядро ещё не запущено') } : await host.system(message.system, message.params))
  } else if (message.id !== undefined) {
    const reply = host === null ? { ok: false, error: t('Ядро ещё не запущено') } : await host.window(message.channel, message.method, message.params)
    lines.send('r ' + message.id, reply)
  }
}
