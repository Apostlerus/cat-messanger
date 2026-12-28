// Переезд базы на новые журналы.
//
// Когда меняется набор голосующих устройств, Autobase заводит базе новые журналы вида и переносит на них всё: и закреплённое,
// и хвост, за который ещё не проголосовали. Если Kot закрыть сразу после переезда, при следующем запуске Autobase 7.28.2
// проверяет, надо ли переезжать ещё раз: сверяет подписантов журнала с голосующими. Подписантов переезд взял из закреплённой
// части, а проверка берёт голосующих вместе с хвостом. Если в хвосте ждёт входа ещё одно устройство, они расходятся, и база
// переезжает на тот же самый журнал. Его хвост при этом сначала стирается, а потом копируется сам из себя: чтение ждёт стёртую
// запись вечно. Чат не читается и не закрывается, а с ним может встать и запуск Kot. В опыте так было два запуска подряд.
//
// Здесь проверка берёт голосующих там же, где сам переезд (_premigrate), — на закреплённой длине. Хвост после переезда Autobase
// и без того составляет заново из журналов устройств, поэтому открывается и база, у которой он уже стёрт.
//
// Внутренний метод Autobase. Исчезнет с обновлением — защита пропадёт, и это поймает проверка (test/moves.js)
const ApplyState = require('autobase/lib/apply-state')
const b4a = require('b4a')

const { shouldMigrate } = ApplyState.prototype

if (typeof shouldMigrate === 'function') {
  ApplyState.prototype.shouldMigrate = async function () {
    if (!(await shouldMigrate.call(this))) return false
    const { manifest } = this.system.core
    if (!manifest || !manifest.signers) return true
    const { indexers } = await this.system.getIndexedInfo(this.indexedLength)
    const voters = await this.store.getIndexerManifests(indexers)
    return voters.length !== manifest.signers.length || voters.some(({ signers }, i) => !b4a.equals(signers[0].publicKey, manifest.signers[i].publicKey))
  }
}

// shouldMigrate — прежний метод: проверка им показывает, что без защиты база зависает
module.exports = { shouldMigrate }
