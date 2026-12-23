// Групповой звонок, который держит телефон: с кем он соединён, кто говорит и чья картинка кому идёт. То же, что
// GroupHub в окне на компьютере (renderer/src/features/call/lib/groupHub.ts), только голоса сводит не браузер,
// а приложение Android (KotCall.kt): здесь одни решения.
//
// Картинку крупно получает каждый одну: чей-то показ экрана, а если его нет — камеру того, кто говорил последним.
// Свою картинку человеку не шлём: ему идёт предыдущий говоривший. Кто сейчас в звонке, решает ядро

// Номер держащего, он же свой
const OWN = 0
// Сколько говорить, чтобы картинка перешла к тебе: короткое «ага» картинку не перебивает
const TAKE_STAGE = 1000
// Как часто проверять, не пора ли сменить картинку
const STAGE_STEP = 200

class Hub {
  // connectTime — сколько ждать звука после ответа, мс
  // open        (n) — новое соединение с участником; отвечает его номером у системы
  // ask         (что, параметры) — просьба к системе, ответа не ждём
  // onSignal    (n, данные, latest) — сообщение окну участника
  // onLines, onVoices, onStage — для своего экрана; onLost(n, причина) — с участником связи нет
  constructor(connectTime, options) {
    this.connectTime = connectTime
    this.options = options
    this.spokes = new Map()
    this.speaking = []
    this.muted = false
    this.told = ''
    this.own = { on: false, screen: false }
    // Кто показывает экран, последний начавший первым
    this.screens = []
    // Чья камера стоит крупно: последний говоривший первым. Кто ещё не говорил, стоит в конце
    this.recent = []
    // С какого времени человек говорит без перерыва
    this.talkingSince = new Map()
    this.shownOwn = ''
    this.timer = setInterval(() => this._watchTalk(), STAGE_STEP)
  }

  // Разговор вдвоём стал групповым: соединение с собеседником остаётся, только слышит он теперь всех
  adopt(n, session, line, state, { picture, screen }) {
    this.options.ask('call.limit', { line })
    this._place(n, session, line, state)
    // Ему шла своя картинка: пока он не скажет, что видео в группе умеет, не шлём ничего
    this.spokes.get(n).shown = 'before'
    this.setPicture(line, picture, screen)
  }

  // Список людей изменился: с новыми соединяемся, ушедших отключаем
  sync(members) {
    const here = new Map(members.filter(({ me, stage }) => !me && stage === 'active').map((member) => [member.n, member.session]))
    for (const [n, { session }] of [...this.spokes]) if (here.get(n) !== session) this._drop(n)
    for (const [n, session] of here) if (!this.spokes.has(n)) this._place(n, session, this.options.open(n), 'connecting')
    this._tellLines()
    this._tellVoices()
    this._restage()
  }

  // Сообщение окна участника n
  take(n, data) {
    const spoke = this.spokes.get(n)
    if (spoke === undefined) return
    if (data.type === 'able') {
      spoke.able = data.video === true
      spoke.shown = ''
      return this._restage()
    }
    if (data.type !== 'mic') return this.options.ask('call.take', { line: spoke.line, data })
    spoke.muted = data.on === false
    this._tellVoices()
  }

  // Своя картинка: камера или ничего
  setVideo(on, screen = false) {
    this.own = { on, screen: on && screen }
    this._note(OWN, on, this.own.screen)
    this._restage()
  }

  mute(muted) {
    this.muted = muted
    this._tellVoices()
  }

  close() {
    clearInterval(this.timer)
    for (const { line, timer } of this.spokes.values()) {
      clearTimeout(timer)
      this.options.ask('call.drop', { line })
    }
    this.spokes.clear()
  }

  // ---------------------------------------------------------------- вести системы

  // Чьё это соединение; null — уже закрытое: от него вестей не ждём
  whose(line) {
    for (const [n, spoke] of this.spokes) if (spoke.line === line) return n
    return null
  }

  onSignal(line, data) {
    const n = this.whose(line)
    if (n !== null) this.options.onSignal(n, data, false)
  }

  onState(line, state) {
    const n = this.whose(line)
    if (n === null) return
    const spoke = this.spokes.get(n)
    if (state === 'failed') return this.options.onLost(n, spoke.talked ? 'lost' : 'failed')
    if (state === 'talking') clearTimeout(spoke.timer)
    Object.assign(spoke, { state, talked: true })
    this._tellLines()
  }

  setPicture(line, picture, screen) {
    const n = this.whose(line)
    if (n === null) return
    const spoke = this.spokes.get(n)
    Object.assign(spoke, { picture, screen: picture && screen })
    this._note(n, picture, spoke.screen)
    this._restage()
  }

  // Кто сейчас говорит. lines — номера соединений, own — мы сами
  onSpeaking(lines, own) {
    const speaking = [...(own ? [OWN] : []), ...lines.map((line) => this.whose(line)).filter((n) => n !== null)].sort((x, y) => x - y)
    const now = Date.now()
    for (const n of speaking) if (!this.talkingSince.has(n)) this.talkingSince.set(n, now)
    for (const n of [...this.talkingSince.keys()]) if (!speaking.includes(n)) this.talkingSince.delete(n)
    this.speaking = speaking
    this._tellVoices()
  }

  // ---------------------------------------------------------------- внутри

  _place(n, session, line, state) {
    const timer = state === 'talking' ? null : setTimeout(() => this.options.onLost(n, 'failed'), this.connectTime)
    // able — умеет ли окно участника видео в группе: скажет оно само. shown — что ему сейчас идёт
    this.spokes.set(n, { session, line, state, talked: state !== 'connecting', muted: false, timer, able: false, picture: false, screen: false, shown: '' })
  }

  _drop(n) {
    const spoke = this.spokes.get(n)
    clearTimeout(spoke.timer)
    this.options.ask('call.drop', { line: spoke.line })
    this.spokes.delete(n)
    this.speaking = this.speaking.filter((one) => one !== n)
    this.talkingSince.delete(n)
    this._note(n, false, false)
  }

  // Учесть, что у человека n теперь есть или нет картинки и экран ли это
  _note(n, on, screen) {
    const without = (list) => list.filter((one) => one !== n)
    this.screens = on && screen ? (this.screens.includes(n) ? this.screens : [n, ...this.screens]) : without(this.screens)
    // Включивший камеру встаёт в конец: крупно он окажется, когда заговорит или когда больше показать некого
    this.recent = on && !screen ? (this.recent.includes(n) ? this.recent : [...this.recent, n]) : without(this.recent)
  }

  // Кто говорит дольше TAKE_STAGE и с камерой, того и показываем. Пока показанный говорит, картинку не перебивают;
  // говорят несколько — крупно тот, кто начал раньше
  _watchTalk() {
    const now = Date.now()
    const first = this.recent[0]
    if (first !== undefined && this.talkingSince.has(first) && !this._quiet(first)) return
    const next = [...this.talkingSince].filter(([n, since]) => now - since >= TAKE_STAGE && this.recent.includes(n) && !this._quiet(n)).sort((x, y) => x[1] - y[1])[0]
    if (next === undefined || next[0] === first) return
    this.recent = [next[0], ...this.recent.filter((one) => one !== next[0])]
    this._restage()
  }

  // Выключенный микрофон — не говорит, даже если в нём что-то слышно
  _quiet(n) {
    return n === OWN ? this.muted : this.spokes.has(n) && this.spokes.get(n).muted
  }

  // Чью картинку показать тому, у кого номер viewer: { n, from, screen }. from — откуда её брать системе
  _stageFor(viewer) {
    for (const n of [...this.screens, ...this.recent]) {
      if (n === viewer) continue
      if (n === OWN && this.own.on) return { n, from: 'own', screen: this.own.screen }
      const spoke = this.spokes.get(n)
      if (spoke !== undefined && spoke.picture) return { n, from: spoke.line, screen: spoke.screen }
    }
    return null
  }

  // Разослать каждому его картинку, если она сменилась
  _restage() {
    const keyOf = (stage) => (stage === null ? '' : stage.n + ':' + stage.screen + ':' + stage.from)
    for (const [n, spoke] of this.spokes) {
      const stage = spoke.able ? this._stageFor(n) : null
      const key = keyOf(stage)
      if (key === spoke.shown) continue
      spoke.shown = key
      this.options.ask('call.send', { line: spoke.line, from: stage === null ? null : stage.from, screen: stage !== null && stage.screen })
      if (spoke.able) this.options.onSignal(n, { type: 'stage', n: stage === null ? null : stage.n, screen: stage !== null && stage.screen }, true)
    }
    const mine = this._stageFor(OWN)
    const key = keyOf(mine)
    if (key === this.shownOwn) return
    this.shownOwn = key
    this.options.onStage(mine === null ? { line: null, n: null, screen: false } : { line: mine.from, n: mine.n, screen: mine.screen })
  }

  _tellLines() {
    this.options.onLines(Object.fromEntries([...this.spokes].map(([n, { state }]) => [n, state])))
  }

  // Рассылает, только если что-то изменилось: новый участник — тоже изменение, ему ещё ничего не говорили
  _tellVoices() {
    const quiet = [...this.spokes].filter(([, { muted }]) => muted).map(([n]) => n)
    const voices = { speaking: this.speaking, muted: this.muted ? [OWN, ...quiet] : quiet }
    const text = JSON.stringify([voices, [...this.spokes].map(([n, { session }]) => [n, session])])
    if (text === this.told) return
    this.told = text
    this.options.onVoices(voices)
    for (const n of this.spokes.keys()) this.options.onSignal(n, { type: 'voices', ...voices, video: true }, true)
  }
}

module.exports = { Hub }
