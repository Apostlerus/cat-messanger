// Правила группы: из каких баз она состоит, какая из них нынешняя, кто её ведёт и пора ли менять ключ.
// Здесь только решения; базы открывает и переписку ведёт core/groupchat.js.
//
// У базы один ключ навсегда (core/lineage.js). Кто был участником, тот его знает, поэтому группа меняет базу
// каждый раз, когда кто-то перестаёт быть своим: вышел, исключён, потерял устройство. Базу заводит админ. Её ключ
// участники передают друг другу сами, и админу для этого в сети быть не нужно.
//
// Чем правила отличаются от чата на двоих (core/lineage.js). Там двое равны, и каждый отвечает за свои устройства.
// Здесь новой базе верят, только если её создал тот, кто вёл прежнюю, или тот, кому её передали (authorized).
// Так проверяется вся цепочка, от первой базы, чей ключ и есть имя группы.
//
// База здесь — объект с полями:
//   key, origin                        ключ (hex) и с чего началась (readStart в core/groupbase.js) или null
//   admin, heir, people, outs, gone, devices   что в ней записано (readGroup там же)
const { latest } = require('./lineage')
const { barred } = require('./account')

// Прежние базы, которые эта продолжает сразу, из тех, что у нас есть
const parents = (base, bases) =>
  base.origin === null ? [] : bases.filter((other) => other !== base && base.origin.from.some(({ key }) => key === other.key))

// Отозванные устройства участников: Map «личность -> Map(устройство -> keep)».
// Каждый отзывает только свои, за этим следит сама база. own — свои отозванные, как их знает личная база
function lostIn(bases, me, own = new Map()) {
  const out = new Map([[me, new Map(own)]])
  for (const base of bases) {
    for (const { identity, device, keep } of base.gone) {
      if (!out.has(identity)) out.set(identity, new Map())
      const list = out.get(identity)
      list.set(device, [...new Set([...(list.get(device) || []), ...keep])])
    }
  }
  return out
}

// Нельзя ли верить устройству: отозвано оно или то, через которое его подключили
const distrusted = (lost, identity, chain) => lost.has(identity) && barred(chain, lost.get(identity))

// Имел ли создатель базы право её завести: он вёл одну из тех, которые она продолжает, или ему её передали
function authorized(base, bases, group) {
  if (base.key === group) return true
  if (base.origin === null || base.origin.group !== group) return false
  const { identity, chain } = base.origin
  return parents(base, bases).some((other) => (other.admin === identity || other.heir === identity) && !distrusted(lostIn([other], identity), identity, chain))
}

// Группу уже передали другому, а эту базу завёл прежний админ
const superseded = (base, bases) => parents(base, bases).some((other) => other.heir !== null && other.heir !== base.origin.identity)

// Нынешняя база: в неё пишут. Из нескольких последних — та, которую завёл наследник, потом та, создателю которой
// можно верить, потом с меньшим ключом. От порядка встреч это не зависит
function current(bases, lost) {
  const rank = (base) => {
    if (base.origin === null) return 0
    return (superseded(base, bases) ? 2 : 0) + (distrusted(lost, base.origin.identity, base.origin.chain) ? 1 : 0)
  }
  return latest(bases).sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : 1))[0]
}

// Кому передали группу, а новой базы он ещё не завёл; null — никому. Передать могли и с другого устройства админа,
// пока это меняло ключ: тогда запись о передаче осталась в прежней базе
function heirOf(now, bases) {
  const told = now.heir !== null ? now.heir : (parents(now, bases).find((other) => other.heir !== null && other.heir !== now.admin) || { heir: null }).heir
  return now.people.some((person) => person.key === told) ? told : null
}

// Что должен сделать тот, кто ведёт группу, чтобы её состав стал верным. null — нечего, или ведём не мы.
//   rekey    завести новую базу
//   outs     чьи уходы новая база должна учесть
//   add      кого добавили в другую базу, пока заводили эту: в ней их нет
function dutyOf(now, bases, lost, me) {
  if (now.origin === null || now.admin === null) return null
  const heir = heirOf(now, bases)
  if ((heir === null ? now.admin : heir) !== me || !now.people.some((person) => person.key === me)) return null

  const inside = new Set(now.people.map((person) => person.key))
  // Об уходе говорит и запись о нём, и база, которая его уже учла: вторая порой приходит раньше первой
  const all = new Map()
  for (const { origin } of bases) if (origin !== null) for (const { id, identity } of origin.outs) all.set(id, { id, identity, here: false })
  for (const base of bases) for (const { id, identity } of base.outs) all.set(id, { id, identity, here: base === now })
  const knows = (base, id) => base.origin !== null && base.origin.outs.some((out) => out.id === id)
  const outs = [...all.values()].filter((out) => !knows(now, out.id))
  const off = new Set(now.origin.gone.map((d) => d.identity + '/' + d.device))
  const leaked = [...lost].some(([identity, list]) => inside.has(identity) && [...list.keys()].some((device) => !off.has(identity + '/' + device)))
  // Человека, которого здесь нет, добавили там, только если там знают обо всех его уходах: иначе его там просто
  // ещё не убрали
  const joined = (base, key) => [...all.values()].every((out) => out.identity !== key || knows(base, out.id))
  const add = new Set(bases.flatMap((base) => base.people.map((person) => person.key).filter((key) => !inside.has(key) && joined(base, key))))
  const rekey = heir !== null || leaked || outs.some((out) => out.here || inside.has(out.identity))
  return rekey || add.size > 0 ? { rekey, outs, add: [...add] } : null
}

// Сколько записей ушедших и отозванных считается: Map «журнал -> число». Прежнюю базу они знают и могут писать в неё
// и дальше; то, чего админ при смене ключа в их журнале не видел, в ленту не попадает
function cutsOf(bases, lost) {
  const out = new Map()
  for (const { origin } of bases) {
    if (origin === null || distrusted(lost, origin.identity, origin.chain)) continue
    for (const { logs } of [...origin.gone, ...origin.outs]) {
      for (const [writer, count] of Object.entries(logs)) out.set(writer, Math.min(count, out.has(writer) ? out.get(writer) : count))
    }
  }
  return out
}

module.exports = { latest, lostIn, distrusted, authorized, current, heirOf, dutyOf, cutsOf }
