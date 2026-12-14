// Правила смены ключа чата: из каких баз он состоит, какая из них нынешняя, кому отдавать её ключ
// и когда ключ пора менять ещё раз. Здесь только решения; базы открывает и переписку ведёт core/conversation.js.
//
// Ключ шифрования у базы чата один навсегда: кто однажды его получил (отозванное устройство, посторонний
// с чужим приглашением), читает и всё, что напишут потом. Поэтому сменить ключ — значит завести для чата новую
// базу с новым ключом. Переписка читается из всех баз чата, пишут только в последнюю.
//
// Новая база — обычный чат. То, что она продолжает прежние, записано в её первой записи (readOrigin
// в core/chat.js): вид базы об этом не знает и поэтому одинаков у нынешних и у прежних сборок.
//
// Как о новой базе узнают:
//   - свои устройства — из личной базы: там лежат ключи всех баз всех чатов;
//   - собеседник — по отдельному каналу (core/handover.js), когда встретится с любым нашим устройством,
//     по прежней базе или по нынешней.
// Каждый человек раздаёт только ключи баз, созданных его устройствами. Своим новым устройствам ключ чужой базы
// он отдаёт сам, через личную базу: кто из устройств собеседника ему ещё свой, мы знать не можем.
//
// Отбор нынешней базы одинаков у всех, в каком бы порядке ни пришли сведения (current). Два человека могут
// сменить ключ одновременно; тогда верна одна база, а сообщения из второй не теряются: её тоже читают.
//
// База здесь — объект с полями:
//   key       ключ базы (hex)
//   origin    с чего она началась (readOrigin) или null, если первой записи ещё нет
//   devices   устройства в ней: записи вида device/* (core/base.js)

const listed = (base, device) => base.devices.find((d) => d.device === device) || null

// Последние базы: те, которых ни одна другая не продолжает. Обычно она одна
function latest(bases) {
  const out = bases.filter((base) => !bases.some((other) => other !== base && other.origin !== null && other.origin.after.includes(base.key)))
  // Базы, которые продолжают друг друга по кругу, бывают только у того, кто их подделал
  return out.length > 0 ? out : bases
}

// Нельзя ли верить устройству с такой цепочкой справок (proofChain в core/base.js): отозвано оно само или
// то, что его подключило. Справка остаётся в силе, если после отозванного в цепочке стоит устройство,
// которое в чате приняли и не отзывали
function barred(chain, bases, revoked) {
  const good = (device) => !revoked.has(device) && bases.some((base) => listed(base, device) !== null)
  const from = chain.reduce((at, device, i) => (good(device) ? i + 1 : at), 0)
  return chain.slice(from).some((device) => revoked.has(device))
}

// Создало ли базу устройство, которому верить нельзя. Сама эта база в его пользу не говорит:
// в ней её создатель принят всегда
const lost = (base, bases, revoked) =>
  base.origin !== null && barred(base.origin.chain, bases.filter((other) => other !== base), revoked)

// Отозванные устройства чата: Set ключей устройств.
//   own   свои, которым верить нельзя (strangers в core/conversation.js)
// О чужом устройстве верим его же владельцу: записи об отзыве в любой из баз или сведениям в первой записи
// базы, которую создал он. Если создателя самого отозвали, его сведениям не верим: иначе вор, уходя,
// объявил бы отозванными остальные устройства
function revokedIn(bases, own = new Set()) {
  const out = new Set(own)
  for (const base of bases) for (const d of base.devices) if (d.revoked) out.add(d.device)
  const told = []
  for (const base of bases) {
    if (base.origin === null || lost(base, bases, out)) continue
    for (const d of base.origin.gone) if (d.identity === base.origin.identity && d.device !== base.origin.device) told.push(d.device)
  }
  for (const device of told) out.add(device)
  return out
}

// Нынешняя база: в неё пишут. Из нескольких последних — та, создателю которой можно верить,
// а среди таких — с меньшим ключом. От порядка встреч это не зависит
function current(bases, revoked) {
  const rank = (base) => Number(lost(base, bases, revoked))
  return latest(bases).sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : 1))[0]
}

// Продолжает ли одна из баз другую, сразу или через промежуточные
const related = (a, b) =>
  (a.origin !== null && a.origin.after.includes(b.key)) || (b.origin !== null && b.origin.after.includes(a.key))

// Какие свои отозванные устройства могут знать ключ базы: Set. Пока он не пуст, ключ пора менять.
//   me      своя личность
//   gone    свои устройства, которым верить нельзя: Set
//   known   (ключ базы) => устройства, которые знают его из прежней личной базы (leaked в core/account.js)
// Кто принят в базу, тот её ключ знает. Базу, которую создал собеседник, наше отозванное устройство могло
// получить от него: он об отзыве ещё не знал.
// Так бывает, только если оно было в той базе, которую эта продолжает, и в первой записи его нет среди отозванных
function leakedTo(base, bases, { me, gone, known }, seen = new Set()) {
  seen.add(base)
  const out = new Set([...known(base.key), ...base.devices.map((d) => d.device)].filter((device) => gone.has(device)))
  const { origin } = base
  if (origin === null) return out
  if (gone.has(origin.device)) out.add(origin.device)
  if (origin.identity === me) return out

  const direct = bases.filter((other) => origin.from.some(({ key }) => key === other.key))
  // Промежуточных баз у нас может ещё не быть: тогда судим по тем из прежних, какие есть
  const before = direct.length > 0 ? direct : bases.filter((other) => origin.after.includes(other.key))
  for (const other of before) {
    if (seen.has(other)) continue
    for (const device of leakedTo(other, bases, { me, gone, known }, seen)) {
      if (!origin.gone.some((d) => d.device === device)) out.add(device)
    }
  }
  return out
}

// Отдавать ли ключ базы устройству собеседника peer: { identity, device, chain }.
//   - Базу создал он сам, с другого устройства: пусть отдаёт своим сам. Исключение — создателя отозвали: такую
//     базу собеседник мог завести, пока не знал об отзыве, а написанное в неё свои устройства должны прочесть.
//   - Устройство должно быть принято в базе, которую эта продолжает, или в той, которая продолжает её. Одной
//     справки мало: её выпишет и тот, кто украл фразу личности
function entitled(base, bases, peer, revoked) {
  if (base.origin === null || revoked.has(peer.device) || barred(peer.chain, bases, revoked)) return false
  if (base.origin.identity === peer.identity && !lost(base, bases, revoked)) return false
  return bases.some((other) => {
    if (listed(other, peer.device) === null) return false
    return base.origin.from.some(({ key }) => key === other.key) || (other.origin !== null && other.origin.after.includes(base.key))
  })
}

// Сколько записей отозванных устройств считается: Map «журнал -> число». Отозванное знает прежнюю базу и может
// писать в неё и после смены ключа; то, чего при смене в его журнале не было, в ленту не попадает
function cutsOf(bases, revoked) {
  const out = new Map()
  for (const base of bases) {
    if (base.origin === null || lost(base, bases, revoked)) continue
    const { origin } = base
    for (const { identity, logs } of origin.gone) {
      if (identity !== origin.identity) continue
      for (const [writer, count] of Object.entries(logs)) out.set(writer, Math.min(count, out.has(writer) ? out.get(writer) : count))
    }
  }
  return out
}

module.exports = { latest, current, revokedIn, barred, related, leakedTo, entitled, cutsOf, listed }
