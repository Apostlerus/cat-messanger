// Звонок на телефоне: то же, чем на компьютере занято окно (renderer/src/features/call/model/callSession.ts).
// Живёт в ядре, а не в окне: окно можно свернуть и закрыть, а разговор продолжится. Кто кому звонит, решает
// core/calls.js; звук, камеру, мелодию и уведомление о звонке держит система (KotCall.kt); здесь — что когда включить
// и что показать. Окно только рисует состояние (событие talk) и присылает нажатия (канал call).
//
// С системой говорим просьбами. Каждому соединению даём номер line:
//   call.open { video }                    включить микрофон, а за ним, если звонят с видео, камеру
//   call.line { line, offer, group, video } новое соединение; offer — договариваться начинаем мы
//   call.take { line, data }               сообщение окна собеседника
//   call.send { line, from, screen }       чью картинку ему слать: 'own' — свою камеру, номер — картинку другого, null
//   call.limit { line }                    картинка этому соединению теперь скромнее: разговор стал групповым
//   call.host { on }                       голоса сводим мы: каждый слышит нас и всех остальных
//   call.stage { line }                    чью картинку показать крупно; call.drop { line } — соединение больше не нужно
//   call.mute { on }, call.camera { on }, call.flip, call.route { to }
//   call.show { stage, … }                 что сейчас со звонком: уведомление, мелодия, гудки, экран поверх замка
//   call.close                             всё выключить
// Вести от неё — media(весть): см. ниже
const { Hub } = require('./hub')
const { titleOf } = require('../core/notices')
const { t } = require('../core/lang')

// Сколько ждать звука после ответа. Прямой путь либо находится за секунды, либо не находится вовсе
const CONNECT_TIME = 30000
// Звук с держащим звонка из группы пропал: он мог пропасть совсем, и тогда звонок возьмёт на себя другой.
// Ждём ещё немного и спрашиваем ядро
const ADRIFT_TIME = 3000
// Сколько показывать итог звонка
const RESULT_TIME = 4000
// Человек сам так решил, здесь или на другом своём устройстве: показывать нечего
const SILENT = ['cancelled', 'elsewhere']
// Итог, который человек мог не увидеть или должен прочесть: остаётся, пока его не закроют
const KEPT = ['missed', 'failed', 'lost', 'nobody', 'removed', 'full']

const NO_CAMERA = { on: false, opening: false, front: true }
const NO_VOICES = { speaking: [], muted: [] }

// Всё, что кончается вместе со звонком. Что значит каждое поле — CallSessionState в callSession.ts. Здесь picture —
// есть ли картинка собеседника (рисует её система), route и routes — куда идёт звук и куда можно, silent — микрофон
// включён, а Android отдаёт из него тишину
const IDLE = () => ({
  chatId: null,
  hosting: false,
  call: null,
  opening: false,
  line: 'none',
  since: null,
  lasted: null,
  muted: false,
  silent: false,
  error: null,
  camera: NO_CAMERA,
  picture: false,
  pictureScreen: false,
  pictureFrom: null,
  canVideo: null,
  voices: NO_VOICES,
  lines: {},
  videoDropped: false,
  route: null,
  routes: []
})

// Звонок из группы: тот, кто его держит, может смениться
const isRoom = (call) => call !== null && call.group !== null && call.group.room
const isOver = (call) => call === null || call.stage === 'ended'
// Список номеров из сообщения чужого окна: там может оказаться что угодно
const numbers = (list) => (Array.isArray(list) ? list.filter((one) => Number.isInteger(one)) : [])

class PhoneCalls {
  // call    (команда, параметры) — ядро
  // ask     (что, параметры) — просьба к системе
  // tell    (состояние) — показать окну
  // locked  () — Kot закрыт кодом: в уведомлении не видно, кто звонит
  // front   () — Kot открыт на экране: входящий виден в нём, и уведомление не нужно
  // times   пределы ожидания, для проверок
  constructor({ call, ask, tell, locked, front, log, times = {} }) {
    this.core = call
    this.ask = ask
    this.tell = tell
    this.locked = locked
    this.front = front
    this.log = log
    this.times = { connect: CONNECT_TIME, adrift: ADRIFT_TIME, result: RESULT_TIME, ...times }
    this.state = { ...IDLE(), going: [], offer: null }
    this.line = null
    this.nextLine = 1
    this.hub = null
    // Что собеседник сейчас показывает: нужно тому, кто перенимает соединение
    this.seen = { picture: false, screen: false }
    // Разговор становится групповым не у всех разом. Что собеседник сказал о себе (able, mic) раньше, чем мы стали
    // держащим, ждёт здесь; а сами мы повторяем своё, когда держащий отзовётся
    this.early = {}
    this.told = false
    // В какие звонки больше не звать: человек их уже видел на экране и закрыл
    this.hushed = new Set()
    this.timer = null
    this.adrift = null
    this.mic = false
    // Номер попытки включить микрофон. Если за время ожидания всё отменилось, номер уже другой
    this.attempt = 0
    this.shown = ''
    this.showing = Promise.resolve()
  }

  // Нажатие в окне
  async action(method, params = {}) {
    switch (method) {
      case 'state':
        return this.state
      case 'start':
        await this.start(params.chatId, params.video === true)
        break
      case 'accept':
        await this.accept(params.video === true)
        break
      case 'gather':
        await this.gather(params.chats)
        break
      case 'room':
        await this.startRoom(params.chatId, params.people)
        break
      case 'join':
        await this.join(params)
        break
      case 'end':
        this.end()
        break
      case 'dismiss':
        this.dismiss()
        break
      case 'mute':
        this.toggleMute()
        break
      case 'camera':
        await this.toggleCamera()
        break
      case 'flip':
        await this._try(() => this.ask('call.flip', {}))
        break
      case 'route':
        await this._try(() => this.ask('call.route', { to: String(params.to) }))
        break
      case 'remove':
        await this.remove(params.member)
        break
      case 'again':
        await this.callAgain(params.member)
        break
      case 'decline':
        this.declineOffer()
        break
      default:
        throw new Error(t('Неизвестная команда: {method}', { method }))
    }
    return null
  }

  // ---------------------------------------------------------------- действия человека

  // Позвонить, голосом или с видео. Не включилась камера — не звоним: человек хотел видео, пусть решит сам
  async start(chatId, video) {
    if (this.state.opening || !isOver(this.state.call)) return
    await this._begin({ chatId }, () => this.core('call.start', { id: chatId, video }), video)
  }

  // Собрать групповой звонок, а если разговор уже идёт — позвать в него ещё людей. Отказ получает тот, кто зовёт:
  // звонок, который идёт, от него не меняется
  async gather(chats) {
    if (!isOver(this.state.call)) return void (await this.core('call.gather', { chats }))
    if (!this.state.opening) await this._begin({ hosting: true }, () => this.core('call.gather', { chats }))
  }

  // Позвонить из группы этим её участникам (адреса). Если звонок из группы держим мы, зовём их в него.
  // Если в группе звонок уже идёт, ядро впустит в него, а не начнёт второй
  async startRoom(chatId, people) {
    if (!isOver(this.state.call)) return void (await this.core('call.room', { id: chatId, people }))
    if (!this.state.opening) await this._begin({ chatId }, () => this.core('call.room', { id: chatId, people }))
  }

  // Войти в групповой звонок, который идёт без нас
  async join({ call, chatId }) {
    if (this.state.opening || !isOver(this.state.call)) return
    await this._begin({ chatId }, () => this.core('call.join', { call }))
  }

  // Ответить на входящий, голосом или с видео
  async accept(video) {
    const { call, opening } = this.state
    if (call === null || call.stage !== 'incoming' || opening) return
    const { attempt } = this
    this._set({ opening: true, error: null })
    try {
      await this._open(video)
      if (attempt !== this.attempt) return
      await this.core('call.accept', { call: call.id })
    } catch (err) {
      if (attempt === this.attempt) this._fail(err)
    }
  }

  // Отменить, отказаться или положить трубку
  end() {
    const { call } = this.state
    if (isOver(call)) return this.dismiss()
    this.attempt++
    this._hangup(call.id)
  }

  // Убрать с экрана
  dismiss() {
    if (this.state.call !== null) this.hushed.add(this.state.call.id)
    this._release()
    this._set(IDLE())
  }

  // Выключить микрофон или включить обратно
  toggleMute() {
    if (!this.mic) return
    const muted = !this.state.muted
    this._later('call.mute', { on: muted })
    this._set({ muted })
    if (this.hub !== null) this.hub.mute(muted)
    else this._tellMic()
  }

  // Выключить камеру или включить: до ответа на свой звонок и в разговоре
  async toggleCamera() {
    const { call, camera, canVideo } = this.state
    if (camera.on) return this._closeCamera()
    if (isOver(call) || call.stage === 'incoming' || camera.opening || canVideo === false) return
    // В групповом звонке камера нужна, только если держащий умеет видео в группе: это известно не сразу
    if (call.group !== null && (call.stage !== 'active' || canVideo !== true)) return
    const { attempt } = this
    await this._try(async () => {
      this._set({ camera: { ...this.state.camera, opening: true } })
      try {
        const { front } = await this.ask('call.camera', { on: true })
        if (attempt !== this.attempt) return
        this._set({ camera: { on: true, opening: false, front } })
        this._sendVideo()
      } catch (err) {
        if (attempt === this.attempt) this._set({ camera: NO_CAMERA })
        throw err
      }
    })
  }

  // Убрать человека из группового звонка или перестать его звать
  remove(member) {
    const { call } = this.state
    if (!isOver(call)) return this._try(() => this.core('call.end', { call: call.id, reason: 'removed', member }))
  }

  // Позвать ещё раз того, кто не ответил или вышел. В звонок из меню зовут по чату, в звонок из группы — по адресу
  callAgain(n) {
    const { call } = this.state
    if (isOver(call) || call.group === null) return
    const member = call.group.members.find((one) => one.n === n)
    if (member === undefined) return
    if (isRoom(call) && call.chatId !== null && member.address !== null) return this._try(() => this.startRoom(call.chatId, [member.address]))
    if (member.chatId !== null) return this._try(() => this.gather([member.chatId]))
  }

  // Больше не предлагать войти в этот звонок. Войти всё равно можно: из чата с организатором
  declineOffer() {
    if (this.state.offer !== null) this.hushed.add(this.state.offer.call)
    this._set({})
  }

  // ---------------------------------------------------------------- ядро

  onCall(call) {
    const { call: before, since } = this.state
    if (call.stage === 'ended') {
      if (before === null || before.id !== call.id) return
      this._release()
      // Отказались мы сами, или отказ пришёл на наш звонок: второе человеку надо показать
      if (SILENT.includes(call.reason) || (call.reason === 'declined' && !call.outgoing)) return this._set(IDLE())
      this._set({ ...IDLE(), chatId: call.chatId, call, lasted: since === null ? null : Date.now() - since })
      if (!KEPT.includes(call.reason)) this.timer = setTimeout(() => this.dismiss(), this.times.result)
      return
    }

    // Звонок из группы сменил держащего или слился с другим в той же группе: разговор для человека тот же
    const moved =
      !isOver(before) &&
      isRoom(before) &&
      isRoom(call) &&
      before.chatId === call.chatId &&
      (before.id !== call.id || before.group.term !== call.group.term || before.group.host !== call.group.host)
    // В групповой звонок могут позвать снова, и номер у него тот же
    const fresh = !moved && (before === null || before.id !== call.id || before.stage === 'ended')
    // Прежний звонок ещё на экране, а начался новый
    if (fresh) clearTimeout(this.timer)
    const kept = fresh ? { ...IDLE(), opening: this.state.opening, camera: this.state.camera, muted: this.state.muted, silent: this.state.silent, route: this.state.route, routes: this.state.routes } : {}
    this._set({ ...kept, chatId: call.chatId, hosting: call.group !== null && call.group.host, call, ...(call.stage !== 'incoming' && { opening: false }) })
    if (moved && call.stage === 'active') this._rewire()
    const grouped = call.group !== null && call.stage === 'active' && (fresh || before.group === null)
    if (call.group !== null && call.group.host) this._host(call)
    else if (call.stage === 'active' && this.line === null) this._connect(call)
    // Разговор вдвоём стал групповым, и держим его не мы: соединение то же, картинка теперь пойдёт всем через держащего
    else if (grouped && this.line !== null) {
      this._later('call.limit', { line: this.line })
      this._tellAble()
    }
    // Держащий про наш выключенный микрофон ещё не знает
    if ((grouped || moved) && this.state.muted) this._tellMic()
  }

  onSignal({ call, member, data }) {
    if (this.state.call === null || this.state.call.id !== call) return
    if (this.hub !== null) this.hub.take(member, data)
    else if (data.type === 'voices') this._onVoices(data)
    else if (data.type === 'stage') this._set({ pictureFrom: Number.isInteger(data.n) ? data.n : null })
    else if (data.type === 'able' || data.type === 'mic') this.early[data.type] = data
    else if (this.line !== null) this._later('call.take', { line: this.line, data })
  }

  onGoing(going) {
    this._set({ going })
  }

  // Kot закрыли кодом или открыли, окно свернули или показали: уведомление о звонке меняется
  onWindow() {
    this._show()
  }

  // ---------------------------------------------------------------- вести системы

  //   { line, signal }            сообщение окну собеседника
  //   { line, state }             talking — звук идёт; lost — пропал, путь ищется заново; failed — путь не найден
  //   { line, video }             умеет ли собеседник видео: известно, когда окна договорились
  //   { line, picture, screen }   есть ли у него картинка и экран ли это
  //   { speaking, own }           кто говорит: номера соединений и мы сами. Только у держащего групповой звонок
  //   { camera }                  камеру отобрала другая программа (null) или она сменилась: { front }
  //   { route, routes }           куда идёт звук и куда можно
  //   { mic }                     false — микрофон отобрали, true — вернули
  //   { silent }                  микрофон включён, а слышно ли из него хоть что-то (Hush.kt)
  //   { press }                   кнопка в уведомлении или на экране поверх замка: accept, decline, hangup, mute, speaker
  media(news) {
    const { line } = news
    if (line !== undefined && this.hub !== null) {
      if (news.signal !== undefined) this.hub.onSignal(line, news.signal)
      else if (news.state !== undefined) this.hub.onState(line, news.state)
      else if (news.picture !== undefined) this.hub.setPicture(line, news.picture, news.screen === true)
    } else if (line !== undefined) {
      if (line !== this.line || isOver(this.state.call)) return
      const { call } = this.state
      if (news.signal !== undefined) this._signal(call.id, news.signal)
      else if (news.state !== undefined) this._onLine(news.state)
      else if (news.video !== undefined) this._onVideo(news.video)
      else if (news.picture !== undefined) {
        this.seen = { picture: news.picture, screen: news.screen === true }
        this._later('call.stage', { line: news.picture ? line : null })
        this._set({ picture: news.picture, pictureScreen: news.picture && news.screen === true })
      }
    } else if (news.speaking !== undefined) {
      if (this.hub !== null) this.hub.onSpeaking(news.speaking, news.own === true)
    } else if (news.camera !== undefined) {
      if (!this.state.camera.on) return
      if (news.camera !== null) return this._set({ camera: { ...this.state.camera, front: news.camera.front } })
      this._closeCamera()
      this._set({ error: t('Камера отключилась: собеседник вас не видит') })
    } else if (news.route !== undefined) this._set({ route: news.route, routes: news.routes })
    else if (news.silent !== undefined) this._set({ silent: news.silent === true })
    else if (news.mic !== undefined) {
      const lost = t('Микрофон отключился: вас не слышно')
      if (!news.mic) this._set({ error: lost })
      else if (this.state.error === lost) this._set({ error: null })
    } else if (news.press !== undefined) this._press(news.press)
  }

  _press(button) {
    if (button === 'decline' || button === 'hangup') this.end()
    else if (button === 'mute') this.toggleMute()
    else if (button === 'speaker') this._later('call.route', { to: this.state.route === 'speaker' ? 'ear' : 'speaker' })
    // Под код-паролем отвечают только из самого Kot
    else if (button === 'accept' && !this.locked()) this.accept(false).catch((err) => this.log('звонок: ' + err.message))
  }

  // ---------------------------------------------------------------- звук и видео

  // Включить, что нужно для звонка, и начать его. Передумали, пока ядро отвечало, — отменяем
  async _begin(show, start, video = false) {
    this._release()
    const { attempt } = this
    this._set({ ...IDLE(), ...show, opening: true })
    try {
      await this._open(video)
      if (attempt !== this.attempt) return
      const call = await start()
      if (attempt !== this.attempt) this.core('call.end', { call: call.id, reason: 'hangup' }).catch(() => {})
    } catch (err) {
      if (attempt === this.attempt) this._fail(err)
    }
  }

  async _open(video) {
    const { attempt } = this
    const { front = true } = (await this.ask('call.open', { video })) || {}
    if (attempt !== this.attempt) return
    this.mic = true
    this._set({ camera: video ? { on: true, opening: false, front } : NO_CAMERA })
  }

  // Звук группового звонка, который держим мы. Разговор вдвоём, из которого он вырос, не прерывается
  _host(call) {
    const { group } = call
    if (!this.mic) return this._hangup(call.id, 'failed')
    if (this.hub === null) {
      this._later('call.host', { on: true })
      this.hub = new Hub(this.times.connect, {
        open: () => this._newLine({ offer: true, group: true, video: false }),
        ask: (what, params) => this._later(what, params),
        onSignal: (member, data, latest) => this._signal(call.id, data, { member, latest }),
        onLines: (lines) => this._onLines(lines),
        onVoices: (voices) => this._set({ voices }),
        onStage: ({ line, n, screen }) => {
          this._later('call.stage', { line })
          this._set({ picture: line !== null, pictureScreen: screen, pictureFrom: n })
        },
        onLost: (member, reason) => this.core('call.end', { call: call.id, reason, member }).catch(() => {})
      })
      this.hub.mute(this.state.muted)
      // Своя камера остаётся: теперь её увидят все
      this._set({ canVideo: true, videoDropped: false })
      this.hub.setVideo(this.state.camera.on)
      const peer = group.members.find(({ me }) => !me)
      if (this.line !== null && peer !== undefined) {
        clearTimeout(this.timer)
        const { line } = this.state
        this.hub.adopt(peer.n, peer.session, this.line, line === 'none' ? 'connecting' : line, this.seen)
        for (const data of Object.values(this.early)) this.hub.take(peer.n, data)
        this.line = null
      }
    }
    this.hub.sync(group.members)
  }

  // Звонок из группы держит теперь другой, или его держим мы: прежние соединения больше не нужны.
  // Микрофон и время разговора остаются
  _rewire() {
    this._cut()
    this._set({ line: 'connecting', lines: {}, voices: NO_VOICES, picture: false, pictureScreen: false, pictureFrom: null })
  }

  // Звук с держащим звонка из группы пропал совсем. Звонок от этого не кончается: ядро входит к держащему снова
  // или ищет, кто возьмёт звонок на себя, а мы готовим новое соединение и ждём
  _reconnect() {
    const { call } = this.state
    this._dropLine()
    if (isOver(call) || call.stage !== 'active' || call.group === null || call.group.host) return
    this._connect(call)
    this._set({ line: 'lost', picture: false, pictureScreen: false, pictureFrom: null })
  }

  // Звонок у держащего держится, пока на связи хоть кто-то
  _onLines(lines) {
    const states = Object.values(lines)
    const line = states.includes('talking') ? 'talking' : states.includes('lost') ? 'lost' : states.length > 0 ? 'connecting' : 'none'
    this._set({ lines, line, since: this.state.since ?? (line === 'talking' ? Date.now() : null) })
  }

  _newLine(options) {
    const line = this.nextLine++
    this._later('call.line', { line, ...options })
    return line
  }

  _connect(call) {
    if (!this.mic) return this._hangup(call.id, 'failed')
    this.seen = { picture: false, screen: false }
    this.line = this._newLine({ offer: call.outgoing, group: call.group !== null, video: this.state.camera.on })
    this._set({ line: 'connecting' })
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this._onLine('failed'), this.times.connect)
  }

  _onLine(state) {
    const { since, call } = this.state
    if (isOver(call)) return
    if (state === 'failed') {
      this._hangup(call.id, since === null ? 'failed' : 'lost')
      if (isRoom(call)) this._reconnect()
      return
    }
    if (state === 'talking') {
      clearTimeout(this.timer)
      // Держащий звонка из группы мог смениться: новому тоже надо сказать
      this._tellAble()
    }
    clearTimeout(this.adrift)
    if (state === 'lost' && isRoom(call) && !call.group.host) this.adrift = setTimeout(() => this._onLine('failed'), this.times.adrift)
    this._set({ line: state, since: since ?? Date.now() })
  }

  _onVideo(canVideo) {
    if (this.state.call.group !== null) return
    this._set({ canVideo })
    if (!canVideo && this.state.camera.on) this._closeCamera()
  }

  // Держащий звонок говорит, кто говорит и у кого выключен микрофон, а заодно — умеет ли он видео в группе.
  // Сборка до 0.11.0 об этом молчит: своя камера тогда выключается, и экран это объясняет
  _onVoices(data) {
    this._set({ voices: { speaking: numbers(data.speaking), muted: numbers(data.muted) } })
    if (data.video === true) {
      if (this.state.canVideo !== true) this._set({ canVideo: true, videoDropped: false })
      // Держащий мог не знать о нас, когда мы сказали в первый раз: скажем ещё
      if (!this.told) this._tellAble()
      this.told = true
      return
    }
    if (this.state.canVideo === false) return
    const seen = this.state.camera.on || this.state.camera.opening || this.state.picture
    if (this.state.camera.on) this._closeCamera()
    this._later('call.stage', { line: null })
    this._set({ canVideo: false, picture: false, pictureScreen: false, pictureFrom: null, videoDropped: seen })
  }

  _closeCamera() {
    this._later('call.camera', { on: false })
    this._set({ camera: NO_CAMERA })
    this._sendVideo()
  }

  _sendVideo() {
    const { on } = this.state.camera
    if (this.hub !== null) this.hub.setVideo(on)
    else if (this.line !== null) this._later('call.send', { line: this.line, from: on ? 'own' : null, screen: false })
  }

  // Участник говорит держащему, что видео в группе умеет: только тогда тот шлёт ему картинку
  _tellAble() {
    this._tellHost({ type: 'able', video: true })
  }

  // Участник говорит держащему, включён ли у него микрофон: по звуку это от тишины не отличить
  _tellMic() {
    this._tellHost({ type: 'mic', on: !this.state.muted })
  }

  _tellHost(data) {
    const { call } = this.state
    if (isOver(call) || call.group === null || call.group.host || call.stage !== 'active') return
    this._signal(call.id, data, { latest: true })
  }

  // ---------------------------------------------------------------- внутри

  _signal(call, data, { member = 0, latest = false } = {}) {
    this.core('call.signal', { call, data, member, latest }).catch(() => {})
  }

  // Остальное сделает весть ядра об окончании. Не ответило ядро — убираем звонок сами
  _hangup(id, reason = 'hangup') {
    this.core('call.end', { call: id, reason }).catch(() => this.dismiss())
  }

  // Просьба, ответа которой не ждём
  _later(what, params) {
    this.ask(what, params).catch((err) => this.log('звонок: ' + err.message))
  }

  // Действие посреди звонка: не получилось — объясняем, звонок идёт дальше
  async _try(step) {
    const { attempt } = this
    this._set({ error: null })
    try {
      await step()
    } catch (err) {
      if (attempt === this.attempt) this._set({ error: err.message })
    }
  }

  _fail(err) {
    this.mic = false
    this._later('call.close', {})
    this._set({ opening: false, error: err.message, camera: NO_CAMERA })
  }

  _dropLine() {
    clearTimeout(this.timer)
    clearTimeout(this.adrift)
    if (this.line !== null) this._later('call.drop', { line: this.line })
    this.line = null
    this.early = {}
    this.told = false
  }

  _cut() {
    this._dropLine()
    if (this.hub === null) return
    this.hub.close()
    this.hub = null
    this._later('call.host', { on: false })
  }

  // Выключить всё, что работало на звонок
  _release() {
    this.attempt++
    this._cut()
    if (this.mic || this.state.opening) this._later('call.close', {})
    this.mic = false
  }

  _set(change) {
    this.state = { ...this.state, ...change }
    // Пока на экране свой звонок, в чужой не зовём
    const { call, opening, going, error } = this.state
    const free = call === null && !opening && error === null
    this.state.offer = free ? (going.find((one) => !one.quiet && !this.hushed.has(one.call)) ?? null) : null
    this.tell(this.state)
    this._show()
  }

  // Уведомление, мелодия и гудки. Просьбы идут по очереди, и только когда что-то изменилось: имя чата узнаётся не сразу
  _show() {
    const { call, chatId, since, camera, muted, route } = this.state
    const stage = call === null ? null : call.stage === 'ended' ? (call.reason === 'missed' ? 'missed' : null) : call.stage
    const secret = this.locked()
    const about = { stage, id: call === null ? null : call.id, video: call !== null && call.video, camera: camera.on, muted, route, since, secret, front: !secret && this.front() }
    const key = JSON.stringify(about)
    if (key === this.shown) return
    this.shown = key
    this.showing = this.showing.then(async () => {
      const title = stage === null || secret ? '' : await this._title(chatId)
      // Пока узнавали имя, звонок мог кончиться: то, что устарело, не показываем
      if (this.shown === key) await this.ask('call.show', { ...about, title })
    }).catch((err) => this.log('звонок: ' + err.message))
  }

  async _title(chatId) {
    const chat = chatId === null ? undefined : (await this.core('chats.list')).find(({ id }) => id === chatId)
    return chat === undefined ? t('Групповой звонок') : titleOf(chat)
  }

  // Идёт звонок или вот-вот начнётся: закрывать Kot кодом сейчас нельзя
  get busy() {
    return this.state.opening || !isOver(this.state.call)
  }

  // Данные Kot стёрты
  reset() {
    this._release()
    this._set({ ...IDLE(), going: [] })
  }

  close() {
    this._release()
  }
}

module.exports = { PhoneCalls }
