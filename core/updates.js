// Обновление приложения по той же сети, что и переписка.
//
// Что выпущено, записано в журнале выпусков (core/releases.js). Приложение держит его открытым на всех
// соединениях: и с тем, кто выпускает, и с собеседниками. Поэтому новая версия приходит от любого, у кого
// она уже есть, а общего места, где видно всех пользователей Kot, в сети нет: приложение ищет раздающего,
// но само себя не объявляет.
//
// Увидев версию новее своей, приложение собирает её целиком в соседней папке: неизменившиеся файлы
// берёт у себя, остальные скачивает и сверяет каждый с отпечатком из подписанной записи. Готовую папку
// ставит на место запускатель (launcher/main.js) при следующем запуске.
//
// Рядом с папкой кода (root/kot):
//   root/kot.part   собирается сейчас
//   root/kot.next   готова и ждёт запуска
//   root/kot.skip   версия, которую человек решил пропустить: её не ставим и о ней не напоминаем.
//                   Запускатель про этот файл не знает: пропущенную версию мы просто не держим в kot.next
//
// Выпуск мог принести и новый Electron (с 0.23.0). Он собирается так же, только весь: у себя взять нечего.
//   root/shell.part   собирается сейчас
//   root/shell.next   готов, проверен пробным запуском и ждёт. Ставит его код Kot (electron/shell.js),
//                     а не запускатель: тот обновлениями не меняется и про Electron не знает
//   root/shell.bad    версия Electron, которая на этом компьютере не заработала: второй раз её не берём
//
// Запасной ключ (с 0.23.0). Рядом с журналом выпусков открыт журнал запасного ключа, обычно пустой. Появилась
// в нём запись — верим только тому журналу выпусков, который она называет, а собранное из прежнего выбрасываем:
// от него могли отказаться как раз потому, что ключ украли.
const crypto = require('hypercore-crypto')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const { newer, fits, parseRelease, parseSwitch, Digest, eachChunk, hashFile, blocksOf, FILE_BLOCK, WINDOWS } = require('./releases')
const { t } = require('./lang')

// Через столько ещё раз пробуем то, что не вышло из-за диска: нет места, файл занят
const RETRY = 10 * 60 * 1000
// Столько раз пробуем запустить новый Electron, прежде чем от него отказаться, и столько ждём между попытками
const PROBES = 3
const PROBE_PAUSE = 5000
// Столько ждём, не скажут ли те, кто на связи, о записи запасного ключа, прежде чем брать новую версию
const RESERVE_WAIT = 3000
// Дольше этого человек не ждёт ответа на «Проверить сейчас»
const LOOK = 5000
// Не чаще этого говорим окну, сколько скачано
const PROGRESS_STEP = 500

// Сказать окну нечего: новее ничего нет. Есть перевод слов о версии — рядом с notes появится notesEn, а какой текст
// показать, решает окно
const NOTHING = { state: 'none', version: null, notes: '', shell: false, done: 0, total: 0 }

class Updates {
  // store     хранилище журналов (Corestore) этого устройства
  // swarm     сеть, в которой искать раздающего
  // key       адрес журнала выпусков (hex)
  // reserve   адрес журнала запасного ключа (hex); null — запасного ключа у этой сборки нет
  // root      папка, где лежит kot; version и electron — что работает сейчас; platform — в какой системе
  // bad       версия, от которой запускатель уже отказался: её не ставим
  // unpack    разжать файл Electron: получает перебор блоков, отдаёт перебор кусков. Ядро работает и в Bare,
  //           а сжатие есть только в Node, поэтому его даёт worker/main.js
  // probe     попробовать собранный Electron: получает его папку, отвечает, работает ли он на этом компьютере
  // onchange  вызывается, когда меняется state()
  constructor({ store, swarm, key, reserve = null, root, version, electron, platform = WINDOWS, bad = null, retry = RETRY, unpack = (blocks) => blocks, probe = async () => true, probePause = PROBE_PAUSE, onchange }) {
    this.store = store.namespace('updates')
    this.swarm = swarm
    this.key = key
    this.reserveKey = reserve
    this.unpack = unpack
    this.probe = probe
    this.probePause = probePause
    this.root = root
    this.version = version
    this.electron = electron
    this.platform = platform
    this.bad = bad
    this.retry = retry
    this.onchange = onchange

    this.target = null // выпуск, которым сейчас занимаемся
    this.log = null
    this.reserve = null // журнал запасного ключа
    this.files = null // журнал файлов выпуска, который скачиваем
    this.topics = [] // по каким адресам ищем раздающего
    this.hosts = new Set() // соединения с ними
    this.shared = new Set() // что на них видно: журналы выпусков, открытые сейчас или открываемые
    this.discovery = null
    this.ranges = new Set()
    this.looking = new Set() // кто ждёт ответа, есть ли новая версия
    this.timer = null
    this.running = null
    this.again = false
    this.closed = false
    // none     новее ничего нет
    // loading  скачивается
    // ready    собрана, встанет при следующем запуске
    // manual   в этом Electron не работает, а взять вместе с ней новый нельзя: нужна полная сборка
    // blocked  в папку программы нельзя писать
    // skipped  человек решил эту версию пропустить; следующая придёт как обычно
    // shell        код этой версии уже работает, ждёт только новый Electron
    // done, total  сколько байтов Electron скачано и сколько всего; total 0 — скачивается один код, он маленький
    this.current = { ...NOTHING }
    this.skipped = readVersion(root, 'kot.skip')
  }

  // Нашлось ли соединение только ради обновлений: на том конце раздающий, а не собеседник
  isService({ topics }) {
    return topics.length > 0 && topics.every((topic) => this.topics.some((own) => b4a.equals(topic, own)))
  }

  // На таком соединении только журналы выпусков: остальные раздающему называть незачем, а объявить себя раздающим
  // может кто угодно
  serve(connection) {
    this.hosts.add(connection)
    connection.on('close', () => this.hosts.delete(connection))
    for (const core of this.shared) core.replicate(connection)
  }

  _share(core) {
    this.shared.add(core)
    core.on('close', () => this.shared.delete(core))
    for (const connection of this.hosts) core.replicate(connection)
    return core
  }

  state() {
    return this.current
  }

  async open() {
    let key = this.key
    if (this.reserveKey !== null) {
      this.reserve = this._share(this.store.get({ key: b4a.from(this.reserveKey, 'hex') }))
      await this.reserve.ready()
      // Ключ могли сменить ещё при прошлом запуске
      key = (await this._appointed()) || key
      this.reserve.on('append', () => {
        // То, что качается по прежнему журналу, бросаем сразу
        if (this.files !== null) this.files.close().catch(() => {})
        this.files = null
        this.check()
      })
    }
    // По адресу, с которым собрано приложение, ищем всегда: раздающий после смены ключа объявляет себя и на нём
    this._find(this.key)
    await this._openLog(key)
    this.check()
  }

  async _openLog(key) {
    const log = this._share(this.store.get({ key: b4a.from(key, 'hex') }))
    await log.ready()
    log.on('append', () => this.check())
    this.log = log
    this._find(key)
  }

  // Только ищем. Объявить себя (server: true) значило бы показать адрес этого компьютера любому, кто знает журнал
  _find(key) {
    const topic = crypto.discoveryKey(b4a.from(key, 'hex'))
    if (this.topics.some((own) => b4a.equals(topic, own))) return
    this.topics.push(topic)
    this.discovery = this.swarm.join(topic, { server: false, client: true })
  }

  // Какой ключ выпуска назначил запасной. null — никакой: верим тому, с которым собраны
  async _appointed() {
    if (this.reserve === null || this.reserve.length === 0) return null
    const block = await this.reserve.get(0, { timeout: RESERVE_WAIT }).catch(() => null)
    return block === null ? null : parseSwitch(block)
  }

  // Переходит на ключ, который назначил запасной. Отвечает, пришлось ли.
  // ask — сначала спросить тех, кто на связи, нет ли такой записи: она важнее новой версии
  async _follow(ask) {
    if (this.reserve === null) return false
    if (ask && this.reserve.length === 0) await Promise.race([this.reserve.update({ wait: true }).catch(() => {}), pause(RESERVE_WAIT)])
    const key = await this._appointed()
    if (key === null || this.closed || key === b4a.toString(this.log.key, 'hex')) return false
    await this.log.close().catch(() => {})
    this._drop()
    await this._openLog(key)
    return true
  }

  // Выбросить собранное
  _drop() {
    for (const name of ['kot.next', 'shell.next']) removeDir(path.join(this.root, name))
  }

  // Смотрит последний выпуск. Вызовы идут по одному; пришедшее по ходу изменение даёт ещё один проход
  check() {
    if (this.closed) return Promise.resolve()
    this.again = true
    if (this.running === null) {
      this.running = this._loop().finally(() => {
        this.running = null
      })
    }
    return this.running
  }

  // То же по просьбе человека. Отвечает, как только видно, есть ли новая: конца скачивания не ждёт, оно может
  // идти и минуты, и часы, а за этим ответом в главном процессе стоят другие действия, даже «Заблокировать»
  async look() {
    let answer = null
    const started = new Promise((resolve) => (answer = resolve))
    this.looking.add(answer)
    const timer = setTimeout(answer, LOOK)
    await Promise.race([this.check(), started])
    clearTimeout(timer)
    this.looking.delete(answer)
  }

  async _loop() {
    while (this.again && !this.closed) {
      this.again = false
      try {
        await this._check()
      } catch (err) {
        if (this.closed) return
        // Вышло что-то новее, пока качали это: смотрим заново, скачанное не пропадает
        if (err.stale || this.again) continue
        this._set(err.blocked ? 'blocked' : 'none', this.target)
        if (!err.blocked) this._later()
      }
    }
  }

  _later() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.check(), this.retry)
  }

  _set(state, release = null, progress = null) {
    const next = { ...NOTHING, state }
    if (state !== 'none' && release !== null) Object.assign(next, { version: release.version, notes: release.notes, ...(release.notesEn !== '' && { notesEn: release.notesEn }), shell: release.version === this.version }, progress)
    if (JSON.stringify(next) === JSON.stringify(this.current)) return
    this.current = next
    this.onchange(next)
    if (state === 'loading') for (const answer of this.looking) answer()
  }

  // Последний выпуск. null — для этой системы его нет, undefined — журнала мы ещё не видели
  async _latest() {
    this.target = null
    await this._follow(false)
    if (this.closed || this.log.length === 0) return undefined
    const block = await this.log.get(this.log.length - 1)
    return block === null ? undefined : parseRelease(block, this.platform)
  }

  async _check() {
    const release = await this._latest()
    if (release === undefined) return
    const code = release !== null && newer(release.version, this.version) && release.version !== this.bad
    // Electron меняем и тогда, когда код этой версии уже работает: он мог прийти раньше
    const current = code || (release !== null && release.version === this.version)
    const shell = current && release.shell !== null && release.shell.version !== this.electron && release.shell.version !== readVersion(this.root, 'shell.bad') ? release.shell : null
    const next = path.join(this.root, 'shell.next')
    if (shell === null) removeDir(next)
    if (!code && shell === null) return this._set('none')
    this.target = release
    if (release.version === this.skipped) {
      // Собранная раньше пропущенная версия не должна встать при следующем запуске
      if (this._staged() === release.version) removeDir(path.join(this.root, 'kot.next'))
      removeDir(next)
      return this._set('skipped', release)
    }

    const works = fits(release, this.electron)
    if (!works && shell === null) return this._set('manual', release)
    const steps = []
    if (code && this._staged() !== release.version) steps.push(() => this._stage(release))
    if (shell !== null && readVersion(next, 'version') !== shell.version) steps.push(() => this._stageShell(release))
    if (steps.length > 0) {
      if (await this._follow(true)) {
        this.again = true
        return
      }
      this._set('loading', release)
      // Код маленький и приходит первым. Но если в нынешнем Electron он не работает, без нового он не нужен
      if (!works) steps.reverse()
      for (const step of steps) {
        await step()
        // Пока собирали, вышла ещё одна: собранная останется, если новую не успеем
        if (this.closed) return
      }
      await this._trim(release)
    }
    this._set('ready', release)
  }

  // Пропустить версию (version) или передумать (null). Решение переживает перезапуск: оно в root/kot.skip
  skip(version) {
    if (version === null) fs.rmSync(path.join(this.root, 'kot.skip'), { force: true })
    else writeText(this.root, 'kot.skip', String(version))
    this.skipped = version
    return this.look()
  }

  // Какая версия уже собрана и ждёт запуска
  _staged() {
    try {
      return JSON.parse(b4a.toString(fs.readFileSync(path.join(this.root, 'kot.next', 'package.json')))).version
    } catch {
      return null
    }
  }

  // Пустая папка, в которой собираем. Нельзя писать — так и скажем: ошибка с blocked
  _emptyDir(dir) {
    try {
      removeDir(dir)
      // Без recursive: с ним Bare на запрет записи отвечает «нет такой папки», и причина теряется
      fs.mkdirSync(dir)
    } catch (err) {
      err.blocked = ['EACCES', 'EPERM', 'EROFS'].includes(err.code)
      throw err
    }
  }

  async _openFiles(release) {
    const key = b4a.from(release.store, 'hex')
    if (this.files !== null && !b4a.equals(this.files.key, key)) {
      await this.files.close()
      this.files = null
    }
    if (this.files === null) {
      const files = this._share(this.store.get({ key }))
      await files.ready()
      this.files = files
    }
    return this.files
  }

  // Блоки файла один за другим; недостающие приходят по сети
  async *_blocks(files, file, count, limit) {
    for (let i = 0; i < count; i++) {
      if (limit && this.again) throw Object.assign(new Error(t('Вышла версия новее')), { stale: true })
      const chunk = await files.get(file.at + i)
      if (chunk === null || chunk.byteLength > FILE_BLOCK) throw new Error(t('Файл выпуска повреждён: {path}', { path: file.path }))
      yield chunk
    }
  }

  // Ход загрузки: сколько байтов из этих мест журнала уже есть и сколько ещё скачать. spans — [{ at, blocks, bytes }]
  async _progress(release, files, spans) {
    const total = spans.reduce((sum, { bytes }) => sum + bytes, 0)
    const missing = new Map()
    let left = 0
    for (const { at, blocks, bytes } of spans) {
      for (let i = 0; i < blocks; i++) {
        if (missing.has(at + i) || (await files.has(at + i))) continue
        missing.set(at + i, Math.min(FILE_BLOCK, bytes - i * FILE_BLOCK))
        left += missing.get(at + i)
      }
    }
    let told = 0
    const state = () => ({ done: total - left, total })
    const tell = () => this._set('loading', release, state())
    const onblock = (index) => {
      if (!missing.has(index)) return
      left -= missing.get(index)
      missing.delete(index)
      if (Date.now() - told < PROGRESS_STEP && left > 0) return
      told = Date.now()
      tell()
    }
    files.on('download', onblock)
    return { left: () => left, state, tell, stop: () => files.off('download', onblock) }
  }

  // Собирает новый Electron целиком. Не заработал на этом компьютере — запоминаем и больше не берём
  async _stageShell(release) {
    const { shell } = release
    const part = path.join(this.root, 'shell.part')
    const next = path.join(this.root, 'shell.next')
    this._emptyDir(part)
    const files = await this._openFiles(release)
    const progress = await this._progress(release, files, shell.files)
    progress.tell()
    try {
      for (const file of shell.files) this._range(files, file.at, file.blocks)
      for (const file of shell.files) {
        if (this.closed) return
        const to = path.join(part, ...file.path.split('/'))
        fs.mkdirSync(path.dirname(to), { recursive: true })
        await this._write(to, file, async (onchunk) => {
          for await (const chunk of this.unpack(this._blocks(files, file, file.blocks, true))) await onchunk(chunk)
        })
      }
      if (this.closed) return
      let works = false
      for (let i = 0; i < PROBES && !works && !this.closed; i++) {
        if (i > 0) await pause(this.probePause)
        works = await this.probe(part)
      }
      if (this.closed) return
      if (!works) {
        writeText(this.root, 'shell.bad', shell.version)
        throw Object.assign(new Error(t('Electron {version} на этом компьютере не запустился', { version: shell.version })), { stale: true })
      }
      removeDir(next)
      await this._rename(part, next)
      // Пока собирали, версию пропустили: собранное не должно встать при запуске
      if (this.skipped === release.version) removeDir(next)
    } catch (err) {
      // Распакованный Electron велик: недоделанный на диске не оставляем. Скачанное лежит в журнале
      removeDir(part)
      if (err.stale) this.again = true
      throw err
    } finally {
      progress.stop()
      this._stopRanges()
    }
  }

  _stopRanges() {
    for (const range of this.ranges) range.destroy()
    this.ranges.clear()
  }

  // Выбрасывает из журнала файлов то, чего в этом выпуске уже нет: один Electron занимает 130 МБ, и копить
  // прежние незачем. То, что в выпуске есть, остаётся: отсюда его возьмут собеседники
  async _trim(release) {
    const files = this.files
    if (files === null) return
    const used = [...release.files.map((file) => [file.at, file.at + blocksOf(file.size)]), ...(release.shell === null ? [] : release.shell.files.map((file) => [file.at, file.at + file.blocks]))]
    used.sort((a, b) => a[0] - b[0])
    let free = 0
    for (const [start, end] of [...used, [files.length, files.length]]) {
      if (start > free) await files.clear(free, start)
      free = Math.max(free, end)
    }
  }

  async _stage(release) {
    const part = path.join(this.root, 'kot.part')
    const next = path.join(this.root, 'kot.next')
    const remove = removeDir
    this._emptyDir(part)
    await this._openFiles(release)

    // Сначала просим всё недостающее сразу, потом собираем по одному файлу
    const wanted = []
    for (const file of release.files) {
      if (this.closed) return
      const own = path.join(this.root, 'kot', ...file.path.split('/'))
      const to = path.join(part, ...file.path.split('/'))
      fs.mkdirSync(path.dirname(to), { recursive: true })
      if (await this._same(own, file)) await this._write(to, file, (onchunk) => eachChunk(own, onchunk))
      else {
        wanted.push({ file, to })
        this._range(this.files, file.at, blocksOf(file.size))
      }
    }
    for (const { file, to } of wanted) {
      await this._write(to, file, async (onchunk) => {
        for await (const chunk of this._blocks(this.files, file, blocksOf(file.size), false)) await onchunk(chunk)
      })
      if (this.closed) return
    }
    this._stopRanges()
    // Папка появляется под этим именем, только когда в ней всё
    remove(next)
    await this._rename(part, next)
    // Пока собирали, версию пропустили: собранное не должно встать при запуске
    if (this.skipped === release.version) remove(next)
  }

  // Только что записанную папку может держать антивирус: пробуем ещё несколько секунд
  async _rename(from, to) {
    for (let left = 20; ; left--) {
      try {
        return fs.renameSync(from, to)
      } catch (err) {
        if (left === 0 || this.closed) throw err
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
    }
  }

  // Просит сразу все блоки с этого места
  _range(files, at, blocks) {
    if (blocks > 0) this.ranges.add(files.download({ start: at, end: at + blocks }))
  }

  // Такой ли файл уже есть в работающей версии
  async _same(own, file) {
    try {
      if (fs.statSync(own).size !== file.size) return false
      return (await hashFile(own)) === file.hash
    } catch {
      return false
    }
  }

  // Дописывает в открытый файл то, что даёт source, и сверяет это с размером и отпечатком. Отвечает первым куском
  async _pour(handle, { path: name = 'APK', size: wanted, hash }, source) {
    const digest = new Digest()
    let size = 0
    let first = null
    await source(async (chunk) => {
      if (first === null) first = chunk
      digest.update(chunk)
      size += chunk.byteLength
      if (size > wanted) throw new Error(t('Файл выпуска больше обещанного: {name}', { name }))
      for (let done = 0; done < chunk.byteLength; ) {
        const { bytesWritten } = await handle.write(chunk, done, chunk.byteLength - done)
        done += bytesWritten
      }
    })
    if (size !== wanted || digest.final() !== hash) throw new Error(t('Файл выпуска не сошёлся с отпечатком: {name}', { name }))
    return first
  }

  // Записывает файл целиком
  async _write(to, file, source) {
    const handle = await fs.promises.open(to, 'w')
    let program = false
    try {
      const first = await this._pour(handle, file, source)
      program = first !== null && isProgram(first)
    } finally {
      await handle.close()
    }
    // В Linux программу запустят, только если файл помечен исполняемым. В записи выпуска такой пометки нет:
    // она ни к чему, программу и так видно по началу файла
    if (program) fs.chmodSync(to, 0o755)
  }

  async close() {
    this.closed = true
    clearTimeout(this.timer)
    this._stopRanges()
    // Закрытый журнал отпускает тех, кто ждёт его блоков
    for (const core of [this.files, this.reserve, this.log]) if (core !== null) await core.close().catch(() => {})
    if (this.running !== null) await this.running.catch(() => {})
    await this.store.close().catch(() => {})
  }
}

// Программа или библиотека Linux (ELF)
const isProgram = (chunk) => chunk.byteLength > 4 && chunk[0] === 0x7f && chunk[1] === 0x45 && chunk[2] === 0x4c && chunk[3] === 0x46

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true })
}

// Версия, записанная в файле одной строкой: null, если файла нет или в нём не версия
function readVersion(dir, name) {
  try {
    const text = b4a.toString(fs.readFileSync(path.join(dir, name))).trim()
    return /^\d+\.\d+\.\d+$/.test(text) ? text : null
  } catch {
    return null
  }
}

function writeText(dir, name, text) {
  const file = path.join(dir, name)
  fs.writeFileSync(file + '.tmp', text)
  fs.renameSync(file + '.tmp', file)
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

module.exports = { Updates, readVersion, writeText }
