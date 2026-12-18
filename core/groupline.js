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
// Помощники (с 0.22.0, база вида 2 в core/groupbase.js). Завести базу может и тот, кто в прежней был помощником:
//   - ведущим он оставляет прежнего или того, кому группу передали;
//   - или становится ведущим сам, если прежнего давно не видно. Давно ли, решает его устройство, и проверить это
//     остальным нечем: здесь помощнику верят на слово. Прежний ведущий тогда становится помощником.
// Когда помощника снимают, он может об этом ещё не знать. Поэтому база, заведённая по снятому назначению, остаётся
// у всех, и написанное в ней видно, но решения в ней не в счёт (valid), если тот, кто снимал, её не видел.
// Слово ведущего здесь главнее: вернись он и сними помощника раньше, чем узнает, что тот уже ведёт группу вместо
// него, — группа вернётся к нему.
//
// База здесь — объект с полями:
//   key, origin                        ключ (hex) и с чего началась (readStart в core/groupbase.js) или null
//   admin, heir, people, outs, gone, devices, helpers, fired   что в ней записано (readGroup там же)
const lineage = require('./lineage')
const { barred } = require('./account')

const isHelped = (base) => base.origin !== null && base.origin.version >= 2
// Какой по счёту ведущий в этой базе. В базах без помощников его не считают
const termOf = (base) => (isHelped(base) ? base.origin.term : 0)
// Каким он должен быть в базе, которая продолжает эту, если вести её будет lead
const nextTerm = (base, lead) => Math.max(termOf(base), 1) + (base.admin === lead ? 0 : 1)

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

// Назначения человека помощником, о которых знает база: действующее и прежние
const tenures = (base, identity) => [...base.helpers, ...base.fired].filter((one) => one.identity === identity).map((one) => one.id)

// По какому праву из базы other заведена база base: 'lead' — создатель вёл группу или ему её передали, список
// номеров — был помощником; null — права не было
function grant(base, other) {
  const { identity, lead, chain } = base.origin
  if (distrusted(lostIn([other], identity), identity, chain)) return null
  // Из базы с помощниками вернуться к базе без них нельзя: там не было бы видно, кто помощник
  if (isHelped(other) && !isHelped(base)) return null
  if ((other.admin === identity || other.heir === identity) && lead === identity) return 'lead'
  if (!isHelped(base) || (lead !== identity && lead !== other.admin && lead !== other.heir)) return null
  const ids = tenures(other, identity)
  return ids.length > 0 ? ids : null
}

// Имел ли создатель базы право её завести: он вёл одну из тех, которые она продолжает, ему её передали или он был
// в ней помощником. Ответ «да» потом не меняется, что бы ни пришло ещё: снятое назначение разбирает valid
function authorized(base, bases, group) {
  if (base.key === group) return true
  if (base.origin === null || base.origin.group !== group) return false
  const before = parents(base, bases)
  if (!before.some((other) => grant(base, other) !== null)) return false
  if (!isHelped(base)) return true
  // Срок не завышен, а помощников назначал ведущий: помощник новых не назначает
  if (base.origin.term > Math.max(...before.map((other) => nextTerm(other, base.origin.lead)))) return false
  return base.origin.lead === base.origin.identity || base.origin.helpers.every(({ identity, id }) => bases.some((other) => other !== base && tenures(other, identity).includes(id)))
}

// Базы, решения которых в силе. Не в силе та, которую завели по снятому назначению, если её не видел тот, кто
// снимал, и те, что продолжают только такие. Порядок обхода — по ключам: он у всех один, а двое помощников могли
// снять друг друга разом
function valid(bases) {
  const known = new Map()
  const fired = (id, base) =>
    bases.some((other) => {
      if (other === base || !other.fired.some((one) => one.id === id)) return false
      return !(other.origin !== null && other.origin.after.includes(base.key)) && ok(other)
    })
  const ok = (base) => {
    if (known.has(base)) return known.get(base)
    known.set(base, false) // базы, которые ссылаются друг на друга по кругу, бывают только подделанными
    const good =
      !isHelped(base) ||
      parents(base, bases).some((other) => {
        if (!ok(other)) return false
        const right = grant(base, other)
        return right === 'lead' || (right !== null && right.some((id) => !fired(id, base)))
      })
    known.set(base, good)
    return good
  }
  const good = new Set([...bases].sort((a, b) => (a.key < b.key ? -1 : 1)).filter(ok))
  return bases.filter((base) => good.has(base))
}

// Последние базы из тех, решения которых в силе
function latest(bases) {
  const good = valid(bases)
  return lineage.latest(good.length > 0 ? good : bases)
}

// Группу уже передали другому, а в этой базе ведёт её прежний админ
const superseded = (base, bases) => parents(base, bases).some((other) => other.heir !== null && other.heir !== base.origin.lead)

// Нынешняя база: в неё пишут. Из нескольких последних — та, создателю которой можно верить, потом та, где срок
// ведущего больше, потом заведённая с ведома наследника, потом с меньшим ключом. От порядка встреч это не зависит.
// Для баз без помощников порядок прежний: сборки до 0.22.0 обязаны выбрать ту же
function current(bases, lost) {
  const rank = (base) => {
    if (base.origin === null) return [0, 0, 0]
    const bad = distrusted(lost, base.origin.identity, base.origin.chain) ? 1 : 0
    return [isHelped(base) ? bad : 0, -termOf(base), (superseded(base, bases) ? 2 : 0) + bad]
  }
  const before = (a, b) => {
    const [x, y] = [rank(a), rank(b)]
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || (a.key < b.key ? -1 : 1)
  }
  return latest(bases).sort(before)[0]
}

// Кому передали группу, а новой базы ещё нет; null — никому. Передать могли и с другого устройства админа,
// пока это меняло ключ: тогда запись о передаче осталась в прежней базе
function heirOf(now, bases) {
  const told = now.heir !== null ? now.heir : (parents(now, bases).find((other) => other.heir !== null && other.heir !== now.admin) || { heir: null }).heir
  return now.people.some((person) => person.key === told) ? told : null
}

// Снятые назначения: номера. Снять могли в базе, которую нынешняя не учла
const firedIn = (bases) => new Set(valid(bases).flatMap((base) => base.fired.map((one) => one.id)))

// Помощники сейчас: [{ identity, id }] — кто помощник в нынешней базе и кого с тех пор не снимали
function helpersOf(now, bases) {
  if (!isHelped(now)) return []
  const fired = firedIn(bases)
  return now.helpers.filter(({ identity, id }) => identity !== now.admin && !fired.has(id))
}

// Что должен сделать тот, кто ведёт группу, или его помощник, чтобы её состав стал верным. null — нечего, или это
// не наше дело. Помощник делает то же, что ведущий, когда того нет на связи (_schedule в core/groupchat.js).
//   rekey    завести новую базу
//   lead     кто будет в ней ведущим: нынешний или тот, кому группу передали
//   outs     чьи уходы новая база должна учесть
//   add      кого добавили в другую базу, пока заводили эту: в ней их нет
//   appoint, dismiss   то же о помощниках: [{ identity, id }] и [личность]. Это дело только ведущего
function dutyOf(now, bases, lost, me) {
  if (now.origin === null || now.admin === null) return null
  const heir = heirOf(now, bases)
  const lead = heir === null ? now.admin : heir
  const inside = new Set(now.people.map((person) => person.key))
  const helpers = helpersOf(now, bases)
  if (!inside.has(me) || (lead !== me && !helpers.some((one) => one.identity === me))) return null

  // Решения из баз, заведённых по снятому назначению, не в счёт. Но кто вышел сам, тот вышел
  const good = valid(bases)
  // Об уходе говорит и запись о нём, и база, которая его уже учла: вторая порой приходит раньше первой
  const all = new Map()
  for (const { origin } of good) if (origin !== null) for (const { id, identity } of origin.outs) all.set(id, { id, identity, here: false })
  for (const base of bases) {
    for (const { id, identity, reason } of base.outs) if (reason === 'left' || good.includes(base)) all.set(id, { id, identity, here: base === now })
  }
  const knows = (base, id) => base.origin !== null && base.origin.outs.some((out) => out.id === id)
  const outs = [...all.values()].filter((out) => !knows(now, out.id))
  const off = new Set(now.origin.gone.map((d) => d.identity + '/' + d.device))
  const leaked = [...lost].some(([identity, list]) => inside.has(identity) && [...list.keys()].some((device) => !off.has(identity + '/' + device)))
  // Человека, которого здесь нет, добавили там, только если там знают обо всех его уходах: иначе его там просто
  // ещё не убрали
  const joined = (base, key) => [...all.values()].every((out) => out.identity !== key || knows(base, out.id))
  const add = new Set(good.flatMap((base) => base.people.map((person) => person.key).filter((key) => !inside.has(key) && joined(base, key))))
  // Голосует в базе устройство того, кто её завёл. Если он больше не помощник, порядок за ним не оставляем
  const foreign = isHelped(now) && now.origin.identity !== now.admin && !helpers.some((one) => one.identity === now.origin.identity)
  const rekey = heir !== null || leaked || foreign || outs.some((out) => out.here || inside.has(out.identity))

  // Кого назначили или сняли в другой базе, пока заводили эту
  const fired = firedIn(bases)
  const listed = new Set(now.helpers.map((one) => one.identity))
  const mine = isHelped(now) && now.admin === me
  const missed = good.flatMap((base) => base.helpers).filter(({ identity, id }) => !fired.has(id) && !listed.has(identity) && identity !== now.admin && inside.has(identity))
  const appoint = mine ? [...new Map(missed.map((one) => [one.identity, { identity: one.identity, id: one.id }])).values()] : []
  const dismiss = mine ? now.helpers.filter(({ id }) => fired.has(id)).map((one) => one.identity) : []
  if (!rekey && add.size === 0 && appoint.length === 0 && dismiss.length === 0) return null
  return { rekey, lead, outs, add: [...add], appoint, dismiss }
}

// Что записать о помощниках в новую базу, которую поведёт lead: { lead, term, helpers, fired } или null — группа
// обходится без них. inside — кто в новой базе будет. former — назначение прежнего ведущего, если lead заменил его сам;
// upgrade — перейти на базу с помощниками, хотя их ещё нет
function helpedStart(now, bases, lead, { inside, former = null, upgrade = false }) {
  const heads = latest(bases)
  if (!upgrade && !heads.some(isHelped)) return null
  const fired = firedIn(bases)
  const helpers = new Map()
  for (const base of [now, ...valid(bases)]) {
    for (const { identity, id } of base.helpers) {
      if (identity !== lead && !fired.has(id) && inside.has(identity) && !helpers.has(identity)) helpers.set(identity, { identity, id })
    }
  }
  if (former !== null && inside.has(former.identity)) helpers.set(former.identity, former)
  const kept = new Set([...helpers.values()].map((one) => one.id))
  // Назначения тех, кто в новой базе не помощник, больше не действуют: иначе их приняли бы за пропущенные. Кроме
  // назначения самого ведущего: передав группу дальше, он снова станет помощником
  const spent = new Map()
  for (const base of bases) {
    for (const one of base.fired) spent.set(one.id, one)
    for (const { identity, id } of base.helpers) if (!kept.has(id) && identity !== lead) spent.set(id, { identity, id })
  }
  return { lead, term: Math.max(...heads.map((base) => nextTerm(base, lead))), helpers: [...helpers.values()], fired: [...spent.values()] }
}

// Сколько записей ушедших и отозванных считается: Map «журнал -> число». Прежнюю базу они знают и могут писать в неё
// и дальше; то, чего админ при смене ключа в их журнале не видел, в ленту не попадает
function cutsOf(bases, lost) {
  const out = new Map()
  for (const { origin } of valid(bases)) {
    if (origin === null || distrusted(lost, origin.identity, origin.chain)) continue
    for (const { logs } of [...origin.gone, ...origin.outs]) {
      for (const [writer, count] of Object.entries(logs)) out.set(writer, Math.min(count, out.has(writer) ? out.get(writer) : count))
    }
  }
  return out
}

module.exports = { latest, valid, lostIn, distrusted, authorized, current, heirOf, helpersOf, dutyOf, helpedStart, cutsOf, isHelped, termOf }
