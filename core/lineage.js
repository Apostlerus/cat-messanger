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
//   devices   устройства в ней: записи вида device/* (core/base.js); seq — место записи в виде
//   late      устройства, вход которых в эту базу не в счёт (sift); нет поля — таких нет
//
// Вор с украденным устройством. Пока устройство не отозвали, он может всё то же, что хозяин; это неизбежно. После отзыва
// ключ прежней базы у него остаётся, а справку новому устройству отозванное выписать может (сама справка о времени
// ничего не знает). Такое новое устройство входит в прежнюю базу как свое: в базе отзыв записан, но о новом устройстве
// она ничего не знает. До 0.24.2 этого хватало, чтобы собеседник поверил новой базе вора и писал в неё, пока устройства
// хозяина не в сети. Теперь вход, записанный в виде позже отзыва устройства, которое подключило входящее, не в счёт
// (sift): у всех, кто читает базу, порядок записей в виде один.
// Порядок есть только внутри базы. Если отозванного в базе нет совсем (вор входит в старую базу, ключ которой
// отозванное знало, а само в неё не входило) или базу завело само отозванное, а его отзыва в ней нет, о времени входа
// эта база ничего не говорит, и вход в ней тоже не в счёт. Кроме базы, которую завели уже после отзыва и назвали его
// в первой записи: её ключ отозванному не давали

const listed = (base, device) => base.devices.find((d) => d.device === device) || null
// Принято ли устройство в базу, и в счёт ли это
const accepted = (base, device) => listed(base, device) !== null && !(base.late !== undefined && base.late.has(device))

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
  const good = (device) => !revoked.has(device) && bases.some((base) => accepted(base, device))
  const from = chain.reduce((at, device, i) => (good(device) ? i + 1 : at), 0)
  return chain.slice(from).some((device) => revoked.has(device))
}

// Создало ли базу устройство, которому верить нельзя. Сама эта база в его пользу не говорит:
// в ней её создатель принят всегда
const lost = (base, bases, revoked) =>
  base.origin !== null && barred(base.origin.chain, bases.filter((other) => other !== base), revoked)

// Вошли ли в базу устройства собеседника уже после того, как там же отозвали устройство, которое их подключило.
// Отмечает их в base.late, а отзывы, из-за которых так вышло, в base.causes. Возвращает чужаков: Set устройств, которые
// вошли поздно и нигде больше не приняты. Принятие в базе, которую завёл чужак, не в счёт.
//   chainOf(запись устройства)  через кого оно подключено (readChains в core/base.js); null — неизвестно
//   me                          своя личность: о своих устройствах судит личная база (core/conversation.js, _strangers)
// Подозреваемых сначала считаем чужаками и оправдываем по одному: иначе двое воров ручались бы друг за друга
function sift(bases, chainOf, me) {
  for (const base of bases) {
    base.late = new Set()
    base.causes = new Set()
  }
  const revoked = new Set()
  for (const base of bases) for (const d of base.devices) if (d.revoked) revoked.add(d.device)
  if (revoked.size === 0) return new Set()
  const gone = new Set() // личности, у которых есть отозванные устройства
  for (const base of bases) for (const d of base.devices) if (d.revoked) gone.add(d.identity)
  let out = new Set()
  for (const base of bases) {
    for (const d of base.devices) {
      if (d.identity === me || !gone.has(d.identity)) continue
      const chain = chainOf(d)
      if (chain === null || chain.slice(0, -1).some((device) => revoked.has(device))) out.add(d.device)
    }
  }
  if (out.size === 0) return out
  const own = new Map(bases.map((base) => [base, lateIn(base, chainOf, me, revoked)]))
  for (;;) {
    for (const base of bases) {
      const [late, causes] = own.get(base)
      base.causes = causes
      base.late = base.origin !== null && out.has(base.origin.device) ? new Set(base.devices.filter((d) => d.identity !== me).map((d) => d.device)) : late
    }
    const next = new Set([...out].filter((device) => !bases.some((base) => accepted(base, device))))
    if (next.size === out.size) return out
    out = next
  }
}

// Устройства, вошедшие в базу позже, чем там отозвали подключившее их, и эти отзывы: [Set, Set]. Если между
// отозванным и входящим в цепочке стоит устройство, принятое в базу вовремя, вход в счёт: справку выписало оно.
// Через кого подключено устройство, может быть неизвестно: тогда поздно — всё, что после любого отзыва того же человека.
//   revoked  устройства, отозванные в любой из баз чата. Если подключившее отозвано, а сравнить отзыв со входом
//            в этой базе нельзя (unknown), вход тоже поздний
function lateIn(base, chainOf, me, revoked = new Set()) {
  const late = new Set()
  const causes = new Set()
  const at = new Map() // отозванное устройство -> место записи об отзыве
  for (const d of base.devices) if (d.revoked && Number.isSafeInteger(d.seq)) at.set(d.device, Math.min(d.seq, at.has(d.device) ? at.get(d.device) : Infinity))
  // Базу завели после отзыва этого устройства и знали об этом: его ключ отозванному не давали
  const told = (device) => base.origin !== null && base.origin.device !== device && base.origin.gone.some((d) => d.device === device)
  // Отзыв записан где-то ещё, а здесь его со входом не сравнить: устройства в базе нет или базу завело оно само
  const unknown = (device) =>
    revoked.has(device) && !at.has(device) && !told(device) && (listed(base, device) === null || (base.origin !== null && base.origin.device === device))
  if (at.size === 0 && ![...revoked].some(unknown)) return [late, causes]
  const known = new Map() // журнал -> поздно ли
  const judge = (d, depth) => {
    if (known.has(d.key)) return known.get(d.key)
    known.set(d.key, false) // цепочки по кругу бывают только поддельные
    const chain = chainOf(d)
    let verdict = false
    if (chain === null) {
      for (const r of base.devices) {
        if (r.revoked && r.identity === d.identity && r.seq < d.seq) {
          causes.add(r.device)
          verdict = true
        }
      }
    } else if (depth < 64) {
      for (let i = chain.length - 2; i >= 0; i--) {
        const by = chain[i]
        if ((at.has(by) && at.get(by) < d.seq) || unknown(by)) {
          causes.add(by)
          verdict = true
          break
        }
        if (told(by)) break
        const record = base.devices.find((r) => r.device === by && !r.revoked)
        if (record !== undefined && !judge(record, depth + 1)) break
      }
    }
    known.set(d.key, verdict)
    return verdict
  }
  for (const d of base.devices) if (d.identity !== me && !d.revoked && Number.isSafeInteger(d.seq) && judge(d, 0)) late.add(d.device)
  return [late, causes]
}

// Верить ли записи об отзыве. Отзывает устройство только его же хозяин, но кто именно из устройств, вид не хранит. Если
// в базе есть чужак того же человека, отзыв мог записать он, и верим только отзывам, из-за которых он чужак
function believed(base, d, intruders) {
  if (intruders.size === 0) return true
  const near = base.devices.some((r) => r.identity === d.identity && intruders.has(r.device))
  return !near || (base.causes !== undefined && base.causes.has(d.device))
}

// Отозванные устройства чата: Set ключей устройств.
//   own        свои, которым верить нельзя (strangers в core/conversation.js)
//   intruders  чужаки (sift): им не верят, как отозванным
// О чужом устройстве верим его же владельцу: записи об отзыве в любой из баз или сведениям в первой записи
// базы, которую создал он. Если создателя самого отозвали, его сведениям не верим: иначе вор, уходя,
// объявил бы отозванными остальные устройства
function revokedIn(bases, own = new Set(), intruders = new Set()) {
  const out = new Set([...own, ...intruders])
  for (const base of bases) for (const d of base.devices) if (d.revoked && believed(base, d, intruders)) out.add(d.device)
  const told = []
  for (const base of bases) {
    if (base.origin === null || lost(base, bases, out)) continue
    for (const d of base.origin.gone) if (d.identity === base.origin.identity && d.device !== base.origin.device) told.push(d.device)
  }
  for (const device of told) out.add(device)
  return out
}

// Нынешняя база: в неё пишут. Из нескольких последних — та, создателю которой можно верить,
// а среди таких — с меньшим ключом. От порядка встреч это не зависит.
// Базу чужака (sift) не выбирают, пока есть другие, даже если она продолжает настоящую: последней она становится
// у того, кто узнал об отзыве раньше, чем получил новую базу от хозяина
function current(bases, revoked, intruders = new Set()) {
  const theirs = (base) => base.origin !== null && intruders.has(base.origin.device)
  const fair = bases.filter((base) => !theirs(base))
  const rank = (base) => Number(lost(base, bases, revoked))
  return latest(fair.length > 0 ? fair : bases).sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : 1))[0]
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
    if (!accepted(other, peer.device)) return false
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
      for (const [writer, count] of Object.entries(logs)) if (isCount(count)) out.set(writer, Math.min(count, out.has(writer) ? out.get(writer) : count))
    }
  }
  return out
}

const isCount = (n) => Number.isSafeInteger(n) && n >= 0

// Журналы этих устройств во всех базах: Set ключей. Записи чужаков (sift) лента прячет (withhold в core/feed.js):
// чужаку не верят нигде, сколько бы он ни написал
function logsOf(bases, devices) {
  const out = new Set()
  for (const base of bases) for (const d of base.devices) if (devices.has(d.device)) out.add(d.key)
  return out
}

module.exports = { latest, current, sift, revokedIn, barred, related, leakedTo, entitled, cutsOf, logsOf, listed, accepted }
