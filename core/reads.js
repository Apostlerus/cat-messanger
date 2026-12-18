// Кто прочитал (с 0.22.0): синие ✓✓ и список «Прочитали» у своего сообщения.
//
// Отметку «прочитано» ставит устройство читателя, когда человек увидел сообщение в открытом окне чата (markRead
// в core/feed.js). Автору её говорят по каналу kot/chats (core/handover.js), когда устройства на связи, и только
// о том, что написал он сам: остальным участникам группы о чужом чтении не сообщают. Сервера нет, поэтому пока
// читатель и автор не встретились, автор о прочтении не знает.
//
// Почему не записью в базе чата. Правило базы (apply) должно быть одинаковым у всех сборок, а прежние такой записи
// не знают. И каждое открытие чата прибавляло бы в нём запись, которую хранили бы вечно все.
//
// Говорят не о каждом сообщении, а шагами: [from, to, ts] — записи журнала автора с from по to увидели в ts.
// ts = 0 — время неизвестно: так отмечают историю, полученную при входе в чат.
//   { type: 'read', marks: { <журнал>: [[from, to, ts], …] } }
// Всё, что в том же журнале раньше увиденного, тоже считается прочитанным, но без времени: так автор видит
// верную картину и о том, что прочли до 0.22.0 или о чём шаг уже стёрт.
//
// Выключатель — поле reads профиля (core/profiles.js), общее для своих устройств. Кто его выключил, тот
// не сообщает о своём чтении и не видит чужого. Прочитанное при выключенном не отмечается и потом.
const { isKey } = require('./base')

// Сколько последних шагов говорим автору за раз, сверх последнего шага каждого журнала
const SAID = 50
// Сколько шагов одного человека по одному журналу храним: у более старых сообщений пропадёт только время
const KEPT = 100
// Сколько журналов принимаем в одном сообщении: у человека их по одному на устройство и базу чата
const MAX_LOGS = 1000

const isCount = (n) => Number.isSafeInteger(n) && n >= 0
const isStep = (s) => Array.isArray(s) && s.length === 3 && s.every(isCount) && s[0] <= s[1]

const byEnd = (a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2]

// Прибавляет к шагам новые. Одинаковые по записям сводятся в один, с более ранним известным временем.
// Итог не зависит от порядка, в котором шаги приходили
function join(steps, more) {
  const all = new Map()
  for (const [from, to, ts] of [...steps, ...more]) {
    const key = from + ':' + to
    const old = all.get(key)
    all.set(key, [from, to, old === undefined || old[2] === 0 ? ts : ts === 0 ? old[2] : Math.min(old[2], ts)])
  }
  return [...all.values()].sort(byEnd).slice(-KEPT)
}

// Прочитана ли запись number. undefined — нет; null — да, а когда, неизвестно; иначе время
function when(steps, number) {
  let at
  for (const [from, to, ts] of steps) {
    if (to < number) continue
    if (at === undefined) at = null
    if (from <= number && ts > 0 && (at === null || ts < at)) at = ts
  }
  return at
}

// Что сказать автору. logs — Map «его журнал -> шаги». Последний шаг говорим по каждому журналу: по нему автор
// знает, докуда прочитано, даже если прежнего не слышал
function telling(logs) {
  const all = []
  for (const [writer, steps] of logs) steps.forEach((step, i) => all.push({ writer, step, last: i === steps.length - 1 }))
  const recent = new Set(all.slice().sort((a, b) => b.step[2] - a.step[2] || byEnd(b.step, a.step)).slice(0, SAID))
  const marks = {}
  for (const one of all) if (one.last || recent.has(one)) (marks[one.writer] = marks[one.writer] || []).push(one.step)
  return marks
}

// Приводит сказанное к виду: [[журнал, шаги]]. Чужие часы могут спешить: позже, чем сейчас, прочитать не могли
function clean(marks, now) {
  if (marks === null || typeof marks !== 'object' || Array.isArray(marks)) return []
  return Object.entries(marks)
    .slice(0, MAX_LOGS)
    .filter(([writer, steps]) => isKey(writer) && Array.isArray(steps))
    .map(([writer, steps]) => [writer, steps.slice(-KEPT).filter(isStep).map(([from, to, ts]) => [from, to, Math.min(ts, now)])])
    .filter(([, steps]) => steps.length > 0)
}

module.exports = { join, when, telling, clean, SAID, KEPT }
