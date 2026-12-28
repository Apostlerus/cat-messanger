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
// Прежние ведущие (с 0.24.2). Прежнюю базу не закрыть: кто вёл её, тот и дальше вправе писать в неё как ведущий —
// добавлять людей, менять название, «передавать» группу. Сборка, переделанная нарочно, так и сделает. Поэтому:
//   - право вести группу переходит насовсем (explore): тот, кто её передал, новую базу из прежних уже не заведёт.
//     Кого заменил помощник, тот теряет право, когда сам вошёл в базу помощника: значит, о замене знает;
//   - одну и ту же группу нельзя передать двоим. Записи о времени подделать можно, поэтому верна та передача, за
//     которой пошли люди (beats);
//   - решение, записанное не в нынешней базе, в счёт, только если принял его тот, кто и сейчас ведёт группу или
//     помогает её вести (dutyOf). Уйти самому это не мешает никому.
//
// База здесь — объект с полями:
//   key, origin                        ключ (hex) и с чего началась (readStart в core/groupbase.js) или null
//   admin, heir, people, late, outs, gone, devices, helpers, fired   что в ней записано (readGroup там же)
//   adders                             Map «личность -> кто её добавил»: только о тех, о ком спросили (strays)
// me — своя личность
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

function goneIn(bases, me, own = new Map(), believe = () => true) {
  const out = new Map([[me, new Map(own)]])
  for (const base of bases) {
    for (const { identity, device, keep } of base.gone) {
      if (!believe(base, identity, device)) continue
      if (!out.has(identity)) out.set(identity, new Map())
      const list = out.get(identity)
      list.set(device, [...new Set([...(list.get(device) || []), ...keep])])
    }
  }
  return out
}

// Отозванные устройства участников: Map «личность -> Map(устройство -> keep)». own — свои отозванные, как их знает
// личная база. Каждый отзывает только свои, за этим следит сама база. Но в начале базы её создатель перечисляет и
// чужие отозванные; если решения базы не в силе, таким сведениям не верим: иначе её создатель объявил бы отозванными
// устройства остальных
function lostIn(bases, me, own = new Map()) {
  const { good } = study(bases, me)
  return goneIn(bases, me, own, (base, identity, device) => {
    if (good.size === 0 || good.has(base) || base.origin === null || base.origin.identity === identity) return true
    return !base.origin.gone.some((d) => d.identity === identity && d.device === device)
  })
}

// Нельзя ли верить устройству: отозвано оно или то, через которое его подключили
const distrusted = (lost, identity, chain) => lost.has(identity) && barred(chain, lost.get(identity))

// Назначения человека помощником, о которых знает база: действующее и прежние
const tenures = (base, identity) => [...base.helpers, ...base.fired].filter((one) => one.identity === identity).map((one) => one.id)

// По какому праву из базы other заведена база base: 'lead' — создатель вёл группу или ему её передали, список
// номеров — был помощником; null — права не было
function grant(base, other) {
  const { identity, lead, chain } = base.origin
  if (distrusted(goneIn([other], identity), identity, chain)) return null
  // Из базы с помощниками вернуться к базе без них нельзя: там не было бы видно, кто помощник
  if (isHelped(other) && !isHelped(base)) return null
  if ((other.admin === identity || other.heir === identity) && lead === identity) return 'lead'
  if (!isHelped(base) || (lead !== identity && lead !== other.admin && lead !== other.heir)) return null
  const ids = tenures(other, identity)
  return ids.length > 0 ? ids : null
}

// Имел ли создатель базы право её завести: он вёл одну из тех, которые она продолжает, ему её передали или он был
// в ней помощником. Ответ «да» потом не меняется, что бы ни пришло ещё: остальное разбирает explore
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

// Что следует из записей всех баз: { good, fired }.
//   good    Set баз, решения которых в силе
//   fired   Set номеров снятых назначений
// Считается один раз на каждый список: спрашивают об этом несколько раз за проход
const studies = new WeakMap()
function study(bases, me = null) {
  if (!studies.has(bases)) studies.set(bases, new Map())
  const saved = studies.get(bases)
  if (!saved.has(me)) saved.set(me, explore(bases, me))
  return saved.get(me)
}

// Не в силе решения базы:
//   - которую завели по снятому назначению, если её не видел тот, кто снимал;
//   - которую завели по праву, уже перешедшему к другому: тот, кому группу передали, о ней не знал;
//   - которая продолжает только такие.
// Разбор идёт по порядку ключей: он у всех один, а двое помощников могли снять друг друга разом
function explore(bases, me) {
  const list = [...bases].sort((a, b) => (a.key < b.key ? -1 : 1))

  // По какому праву заведена база: [{ from, right }], где from — прежняя база, right — что ответила grant
  const rights = new Map(list.map((base) => [base, parents(base, list).map((from) => ({ from, right: grant(base, from) })).filter((one) => one.right !== null)]))

  // Ключи всех баз, о которых знал создатель этой: сам и через прежние
  const pasts = new Map()
  const past = (base) => {
    if (pasts.has(base)) return pasts.get(base)
    const out = new Set()
    pasts.set(base, out) // по кругу базы ссылаются друг на друга, только если их подделали
    if (base.origin === null) return out
    const direct = new Set([...base.origin.after, ...base.origin.from.map((one) => one.key)])
    for (const key of direct) out.add(key)
    for (const other of list) if (other !== base && direct.has(other.key)) for (const key of past(other)) out.add(key)
    return out
  }

  // Эти базы и всё, что заведено по праву из них
  const onward = (heads) => {
    const out = new Set(heads)
    for (const base of out) for (const next of list) if (!out.has(next) && rights.get(next).some((one) => one.from === base)) out.add(next)
    return out
  }

  // Передачи: { giver, from, lead, to, line, joined, people }. giver вёл базу from, а базы to ведёт уже lead: ему
  // группу передали записью, или он помощник, заменивший ведущего, и ведущий вошёл в его базу сам.
  //   line     to и всё, что заведено по праву из них
  //   joined   кто в них вошёл: за вход каждый ручается подписью своего устройства
  //   people   кого в них хоть раз называли участником
  const passed = []
  for (const from of list) {
    if (from.admin === null) continue
    const next = list.filter((base) => base.origin !== null && base.origin.lead !== from.admin && rights.get(base).some((one) => one.from === from))
    for (const lead of new Set(next.map((base) => base.origin.lead))) {
      const to = next.filter((base) => base.origin.lead === lead)
      const line = onward(to)
      const joined = new Set([...line].flatMap((base) => base.devices.map((d) => d.identity)))
      if (from.heir !== lead && !joined.has(from.admin)) continue
      const people = new Set([...line].flatMap((base) => [...base.people.map((person) => person.key), ...base.outs.map((out) => out.identity)]))
      passed.push({ giver: from.admin, from, lead, to, line, joined, people })
    }
  }

  // Один человек передал группу двоим, и ни одна передача не продолжает другую. Честно так выходит, только если два
  // его устройства решали врозь. А бывший ведущий может передать её второй раз нарочно, дописав это в прежнюю базу
  const rivals = (a, b) => a !== b && a.giver === b.giver && a.lead !== b.lead && !a.line.has(b.from) && !b.line.has(a.from)
  // Верна та, за которой пошли люди: сколько вошло из тех, кого другая сторона и сама называет участниками. Своих
  // подставных бывший ведущий добавить может, а подписать вход за остальных — нет. Сам он не в счёт: он подписал обе.
  // Ещё раньше: там, где нас самих не назвали участником, нам делать нечего. Поровну — решает порядок ключей, одинаковый
  // у всех. Вошли ли мы сами, не в счёт: иначе каждый наследник остался бы в своей базе, и группа так и разошлась бы
  const beats = (a, b) => {
    const score = (one, other) => [Number(one.people.has(me)), [...one.joined].filter((key) => key !== one.giver && other.people.has(key)).length]
    const [x, y] = [score(a, b), score(b, a)]
    const at = x.findIndex((n, i) => n !== y[i])
    return at === -1 ? a.from.key + a.lead < b.from.key + b.lead : x[at] > y[at]
  }
  const final = passed.filter((one) => passed.every((other) => !rivals(one, other) || beats(one, other)))

  // Передача случилась не раньше, чем писали в эту базу: за ней слово прежнего ведущего уже ничего не значит
  const before = (base, { from, to, line }) =>
    !line.has(base) && (base === from || past(from).has(base.key) || (to.some((next) => past(next).has(base.key)) && !past(base).has(from.key)))
  // Право из базы from перешло к другому, а база заведена в обход него
  const overruled = (base, from) =>
    final.some((one) => {
      if (one.from === from && one.lead === base.origin.lead) return false
      if (!before(from, one) || one.to.some((next) => next === base || past(next).has(base.key))) return false
      return ok(one.from)
    })
  const stale = (base) => final.some((one) => before(base, one) && ok(one.from))

  const fired = (id, base) =>
    list.some((other) => {
      if (other === base || !other.fired.some((one) => one.id === id)) return false
      return !(other.origin !== null && other.origin.after.includes(base.key)) && ok(other) && !stale(other)
    })
  const holds = (right, base) => right === 'lead' || right.some((id) => !fired(id, base))

  const known = new Map()
  const ok = (base) => {
    if (known.has(base)) return known.get(base)
    known.set(base, false)
    const { origin } = base
    const first = origin === null || origin.group === base.key || (!isHelped(base) && parents(base, list).length === 0)
    const good =
      first ||
      rights.get(base).some(({ from, right }) => {
        if (!ok(from) || overruled(base, from)) return false
        const given = passed.find((one) => one.from === from && one.lead === origin.lead)
        if (given === undefined) return holds(right, base)
        // Помощник мог завести базу за того, кому группу передали: тогда нужно и его собственное право
        return final.includes(given) && (origin.identity === origin.lead || holds(right, base))
      })
    known.set(base, good)
    return good
  }

  const good = new Set(list.filter(ok))
  const off = new Set([...good].filter((base) => !stale(base)).flatMap((base) => base.fired.map((one) => one.id)))
  return { good, fired: off }
}

// Базы, решения которых в силе
function valid(bases, me) {
  const { good } = study(bases, me)
  return bases.filter((base) => good.has(base))
}

// Последние базы из тех, решения которых в силе
function latest(bases, me) {
  const good = valid(bases, me)
  return lineage.latest(good.length > 0 ? good : bases)
}

// Группу уже передали другому, а в этой базе ведёт её прежний админ
const superseded = (base, bases) => parents(base, bases).some((other) => other.heir !== null && other.heir !== base.origin.lead)

// Нынешняя база: в неё пишут. Из нескольких последних — та, создателю которой можно верить, потом та, где срок
// ведущего больше, потом заведённая с ведома наследника, потом с меньшим ключом. От порядка встреч это не зависит.
// Для баз без помощников порядок прежний: сборки до 0.22.0 обязаны выбрать ту же
function current(bases, lost, me) {
  const rank = (base) => {
    if (base.origin === null) return [0, 0, 0]
    const bad = distrusted(lost, base.origin.identity, base.origin.chain) ? 1 : 0
    return [isHelped(base) ? bad : 0, -termOf(base), (superseded(base, bases) ? 2 : 0) + bad]
  }
  const before = (a, b) => {
    const [x, y] = [rank(a), rank(b)]
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || (a.key < b.key ? -1 : 1)
  }
  return latest(bases, me).sort(before)[0]
}

// Кому передали группу, а новой базы ещё нет; null — никому. Передать могли и с другого устройства админа,
// пока это меняло ключ: тогда запись о передаче осталась в прежней базе
const handed = (now, bases) => parents(now, bases).filter((other) => other.heir !== null && other.heir !== now.admin && other.admin === now.admin)
function heirOf(now, bases) {
  const [before = { heir: null }] = handed(now, bases)
  const told = now.heir !== null ? now.heir : before.heir
  return now.people.some((person) => person.key === told) ? told : null
}

// Какие базы назвать прежними, заводя новую, которую поведёт lead: последние и та, где записано, что группу
// передали ему. Без неё остальные не увидели бы, по какому праву он её завёл
function sources(now, bases, lead, me) {
  const heads = latest(bases, me)
  const told = now.admin === lead || now.heir === lead ? [] : handed(now, bases).filter((other) => other.heir === lead && !heads.includes(other))
  return [...heads, ...told]
}

// Снятые назначения: номера. Снять могли в базе, которую нынешняя не учла
const firedIn = (bases, me) => study(bases, me).fired

// Помощники сейчас: [{ identity, id }] — кто помощник в нынешней базе и кого с тех пор не снимали
function helpersOf(now, bases, me) {
  if (!isHelped(now)) return []
  const fired = firedIn(bases, me)
  return now.helpers.filter(({ identity, id }) => identity !== now.admin && !fired.has(id))
}

// Чьи решения в силе, в какой бы базе они ни записаны: ведущий и его помощники
const bossesOf = (now, bases, me) => new Set([now.admin, ...helpersOf(now, bases, me).map((one) => one.identity)])

// В счёт ли решение, записанное в базе base. Принял его тот, чьи решения в силе и сейчас, — или помощник, которого
// сняли в этой же базе: тогда что раньше, решил порядок самой базы, а помощником он тогда был (иначе база записи не
// приняла бы). Помощник, которого сняли в другой базе, мог написать в эту и потом. Исключённому, которого база снова
// числит своим (late в core/groupbase.js), не верим: она вернула ему и права помощника
const decides = (base, author, bosses) => bosses.has(author) || (base.fired.some((one) => one.identity === author) && !base.late.includes(author))

// Уходы, о которых говорят базы: Map «номер записи -> { id, identity, here }»; here — записан в нынешней.
// Об уходе говорит и запись о нём, и база, которая его уже учла: вторая порой приходит раньше первой. Кто вышел сам,
// тот вышел, где бы он это ни записал. А исключить мог только тот, чьи решения в силе
function outsOf(now, bases, me) {
  const { good } = study(bases, me)
  const bosses = bossesOf(now, bases, me)
  const author = (base, id) => (base.devices.find((d) => d.key === id.split(':')[0]) || { identity: null }).identity
  const all = new Map()
  for (const base of bases) {
    if (base.origin === null || (base !== now && !(good.has(base) && bosses.has(base.origin.identity)))) continue
    for (const { id, identity } of base.origin.outs) all.set(id, { id, identity, here: false })
  }
  for (const base of bases) {
    for (const { id, identity, reason } of base.outs) {
      if (reason === 'left' || base === now || (good.has(base) && decides(base, author(base, id), bosses))) all.set(id, { id, identity, here: base === now })
    }
  }
  return all
}

const knows = (base, id) => base.origin !== null && base.origin.outs.some((out) => out.id === id)

// Кого добавили в другую базу, пока заводили эту, и в ней их нет: [{ base, identity }]. Годится это, только если там
// знают обо всех уходах человека: иначе его там просто ещё не убрали. Кто его добавил, в виде базы не записано:
// это ищет core/groupchat.js и кладёт в base.adders
function strays(now, bases, me) {
  const inside = new Set(now.people.map((person) => person.key))
  const all = [...outsOf(now, bases, me).values()]
  const joined = (base, key) => all.every((out) => out.identity !== key || knows(base, out.id))
  return valid(bases, me).flatMap((base) =>
    base === now ? [] : base.people.filter(({ key }) => !inside.has(key) && joined(base, key)).map(({ key }) => ({ base, identity: key }))
  )
}

// Что должен сделать тот, кто ведёт группу, или его помощник, чтобы её состав стал верным. null — нечего, или это
// не наше дело. Помощник делает то же, что ведущий, когда того нет на связи (_schedule в core/groupchat.js).
//   rekey    завести новую базу
//   lead     кто будет в ней ведущим: нынешний или тот, кому группу передали
//   outs     чьи уходы новая база должна учесть
//   add      кого добавили в другую базу, пока заводили эту: в ней их нет
//   appoint, dismiss   то же о помощниках: [{ identity, id }] и [личность]. Это дело только ведущего
// Решения из других баз в счёт, только если их принял тот, чьи решения в силе и сейчас (bossesOf): прежний ведущий
// вправе писать в базу, которую вёл, и дальше
function dutyOf(now, bases, lost, me) {
  if (now.origin === null || now.admin === null) return null
  const heir = heirOf(now, bases)
  const lead = heir === null ? now.admin : heir
  const inside = new Set(now.people.map((person) => person.key))
  const helpers = helpersOf(now, bases, me)
  if (!inside.has(me) || (lead !== me && !helpers.some((one) => one.identity === me))) return null

  const outs = [...outsOf(now, bases, me).values()].filter((out) => !knows(now, out.id))
  const off = new Set(now.origin.gone.map((d) => d.identity + '/' + d.device))
  const leaked = [...lost].some(([identity, list]) => inside.has(identity) && [...list.keys()].some((device) => !off.has(identity + '/' + device)))
  const bosses = bossesOf(now, bases, me)
  const add = new Set(strays(now, bases, me).filter(({ base, identity }) => base.adders !== undefined && decides(base, base.adders.get(identity), bosses)).map((one) => one.identity))
  // Голосует в базе устройство того, кто её завёл. Если он больше не помощник, порядок за ним не оставляем
  const foreign = isHelped(now) && now.origin.identity !== now.admin && !helpers.some((one) => one.identity === now.origin.identity)
  // Прежняя база числит участником ушедшего (late в core/groupbase.js): сборка до 0.31.0, меняя её на эту, могла
  // отдать ему новый ключ. Меняем его ещё раз. Дальше прежней будет уже эта, и третьей базы не понадобится
  const told = parents(now, bases).some((base) => base.late.some((identity) => !inside.has(identity)))
  const rekey = heir !== null || leaked || foreign || told || outs.some((out) => out.here || inside.has(out.identity))

  // Кого назначили или сняли в другой базе, пока заводили эту. Назначает только ведущий, поэтому и базы — только те,
  // которые вёл он же
  const fired = firedIn(bases, me)
  const listed = new Set(now.helpers.map((one) => one.identity))
  const mine = isHelped(now) && now.admin === me
  const missed = valid(bases, me)
    .filter((base) => base.admin === now.admin)
    .flatMap((base) => base.helpers)
    .filter(({ identity, id }) => !fired.has(id) && !listed.has(identity) && identity !== now.admin && inside.has(identity))
  const appoint = mine ? [...new Map(missed.map((one) => [one.identity, { identity: one.identity, id: one.id }])).values()] : []
  const dismiss = mine ? now.helpers.filter(({ id }) => fired.has(id)).map((one) => one.identity) : []
  if (!rekey && add.size === 0 && appoint.length === 0 && dismiss.length === 0) return null
  return { rekey, lead, outs, add: [...add], appoint, dismiss }
}

// Что записать о помощниках в новую базу, которую поведёт lead: { lead, term, helpers, fired } или null — группа
// обходится без них. inside — кто в новой базе будет. former — назначение прежнего ведущего, если lead заменил его сам;
// upgrade — перейти на базу с помощниками, хотя их ещё нет
function helpedStart(now, bases, lead, { inside, former = null, upgrade = false, me }) {
  const heads = latest(bases, me)
  if (!upgrade && !heads.some(isHelped)) return null
  const fired = firedIn(bases, me)
  const helpers = new Map()
  // Назначает только ведущий: назначенное в базах, которые вёл другой, не в счёт. Кроме назначения самого нынешнего
  // ведущего: помощником он был, пока вёл другой
  for (const base of [now, ...valid(bases, me)]) {
    for (const { identity, id } of base.helpers) {
      if (base.admin !== now.admin && identity !== now.admin) continue
      if (identity !== lead && !fired.has(id) && inside.has(identity) && !helpers.has(identity)) helpers.set(identity, { identity, id })
    }
  }
  if (former !== null && inside.has(former.identity)) helpers.set(former.identity, former)
  const kept = new Set([...helpers.values()].map((one) => one.id))
  // Назначения тех, кто в новой базе не помощник, больше не действуют: иначе их приняли бы за пропущенные. Кроме
  // назначения самого ведущего: передав группу дальше, он снова станет помощником
  const spent = new Map()
  for (const base of bases) {
    for (const one of base.fired) if (fired.has(one.id)) spent.set(one.id, one)
    for (const { identity, id } of base.helpers) if (!kept.has(id) && identity !== lead) spent.set(id, { identity, id })
  }
  return { lead, term: Math.max(...heads.map((base) => nextTerm(base, lead))), helpers: [...helpers.values()], fired: [...spent.values()] }
}

// Сколько записей ушедших и отозванных считается: Map «журнал -> число». Прежнюю базу они знают и могут писать в неё
// и дальше; то, чего админ при смене ключа в их журнале не видел, в ленту не попадает
function cutsOf(bases, lost, me) {
  const { good } = study(bases, me)
  const out = new Map()
  const cut = (writer, count) => out.set(writer, Math.min(count, out.has(writer) ? out.get(writer) : count))
  for (const base of good) {
    const { origin } = base
    if (origin === null || distrusted(lost, origin.identity, origin.chain)) continue
    for (const { logs } of [...origin.gone, ...origin.outs]) for (const [writer, count] of Object.entries(logs)) cut(writer, count)
    // Ушедший может войти в прежнюю базу ещё раз, с нового устройства: этого журнала админ не видел вовсе. Базы, где
    // об уходе знают, не трогаем: там человек снова свой
    for (const { id, identity, logs } of origin.outs) {
      for (const other of bases) {
        if (good.has(other) && knows(other, id)) continue
        for (const d of other.devices) if (d.identity === identity && logs[d.key] === undefined) cut(d.key, 0)
      }
    }
  }
  // В базе, решения которой не в силе, могут оказаться и люди, которых в группу никто не звал
  const ours = new Set([...good].flatMap((base) => [...base.people.map((person) => person.key), ...base.outs.map((one) => one.identity)]))
  if (good.size > 0) for (const base of bases) if (!good.has(base)) for (const d of base.devices) if (!ours.has(d.identity)) cut(d.key, 0)
  return out
}

module.exports = { latest, valid, lostIn, distrusted, authorized, current, heirOf, sources, helpersOf, bossesOf, decides, strays, dutyOf, helpedStart, cutsOf, isHelped, termOf }
