// Чужой журнал может быть составлен как угодно: его ведёт программа собеседника, и она бывает переделанной.
// Autobase 7.28.2 на негодной записи роняет всю программу: ошибку разбора она считает своей, а не чужой
// (safety-catch бросает её мимо всех обработчиков). И так при каждом запуске, потому что запись уже на диске.
//
// Здесь две защиты:
//   - значение, которое не разбирается, читается как null: такие записи apply пропускает (VALUE);
//   - журнал, в котором испорчен сам узел Autobase (не читается, сбит счёт пачки), дальше этого места не читается.
//     Остальные журналы базы работают, как работали.
// Решает только содержимое журнала, поэтому у всех устройств выходит одно и то же, и вид базы не расходится.
//
// Замораживать журнал можно только там, где Autobase без защиты ломается сам: тогда устройства прежних сборок на такую
// запись тоже не сошлются. Где он запись принимает (ссылка на середину чужой пачки, ссылка длины 0), её принимает
// и защита: иначе дальнейшие записи прежних сборок, которые на неё ссылаются, у новых встали бы навсегда.
// Двойную ссылку прежний Autobase принимает, если запись, на которую ссылаются, уже закреплена, а иначе падает.
// Здесь повтор просто отбрасывается: выходит то же, что у него в первом случае, а во втором он на неё не сошлётся
//
// Внутренние методы Autobase. Исчезнут с обновлением — защита пропадёт, и это поймает проверка (test/strict.js)
const Writer = require('autobase/lib/writer')
const c = require('compact-encoding')
const b4a = require('b4a')

// Больше ссылок на чужие журналы в одной записи не бывает: столько журналов базе не завести
const MAX_HEADS = 1024

// Как Autobase пишет значения с valueEncoding: 'json'. Это не c.json: тот ставит впереди длину, и прежние переписки
// с ним не прочлись бы
const JSON_VALUE = c.from('json')

// JSON, который при чтении не бросает ошибок. Пишет байт в байт как обычный
const VALUE = {
  preencode: (state, value) => JSON_VALUE.preencode(state, value),
  encode: (state, value) => JSON_VALUE.encode(state, value),
  decode(state) {
    const { end } = state
    try {
      return JSON_VALUE.decode(state)
    } catch {
      state.start = end
      return null
    }
  }
}

// Годен ли узел журнала. last — сколько записей пачки должно было остаться после прежнего узла; 0 — пачка кончилась
function isSound(node, last) {
  if (!Number.isSafeInteger(node.batch) || node.batch < 1) return false
  if (last > 0 && node.batch !== last) return false
  if (node.heads.length > MAX_HEADS) return false
  return node.heads.every(({ length }) => Number.isSafeInteger(length) && length >= 0)
}

// Ссылки узла без повторов. Дважды на один журнал честная запись ссылается (на разные его места), на одно и то же
// место — никогда
function unique(heads) {
  const seen = new Set()
  return heads.filter(({ key, length }) => {
    const id = b4a.toString(key, 'hex') + ':' + length
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

// Дальше этого места журнал не читается
function freeze(writer, why) {
  writer.frozen = true
  writer.node = null
  writer.base.emit('warning', new Error('журнал ' + b4a.toString(writer.core.key, 'hex').slice(0, 8) + ' дальше не читается: ' + why))
  return false
}

const load = Writer.prototype._loadNextNode
Writer.prototype._loadNextNode = async function () {
  let found = false
  try {
    found = await load.call(this)
  } catch (err) {
    if (this.base.closing || this.closing) throw err
    return freeze(this, err.message)
  }
  if (!found) return found
  if (!isSound(this.node, this._left || 0)) return freeze(this, 'запись составлена неверно')
  this.node.heads = unique(this.node.heads)
  this._left = this.node.batch - 1
  return found
}

const link = Writer.prototype._ensureNodeDependencies
Writer.prototype._ensureNodeDependencies = async function (boot) {
  let linked = false
  try {
    linked = await link.call(this, boot)
  } catch (err) {
    if (this.base.closing || this.closing) throw err
    return freeze(this, err.message)
  }
  return linked
}

// Встала ли защита: методы, которые она подменяет, в этой версии Autobase есть
const guarded = typeof load === 'function' && typeof link === 'function'

module.exports = { VALUE, guarded }
