// Обновление Kot на телефоне. Найти выпуск, поверить ему и скачать блоки — как на компьютере (core/updates.js),
// а собирается здесь не папка, а файл APK: что не изменилось — из APK, который стоит, остальное — по сети
// (core/apk.js). Ставит его сам Android (mobile/modules/kot-core, Installer.kt), и только когда человек попросит.
//
//   root/kot.part.apk       собирается сейчас
//   root/kot-<версия>.apk   готов и ждёт человека
//   root/kot.skip           версия, которую решили пропустить
//   root/kot.bad            версия, которую этот телефон не примет: второй раз её не собираем
//
// По мобильной сети сам Kot обновление не качает: говорит, сколько в нём, и ждёт Wi-Fi или согласия человека.
const path = require('path')
const fs = require('fs')
const { Updates, readVersion, writeText } = require('./updates')
const { newer, eachChunk, hashPart, blocksOf } = require('./releases')
const { cutApk } = require('./apk')

const PART = 'kot.part.apk'
const APK = /^kot-(\d+\.\d+\.\d+)\.apk$/
// Как часто во время загрузки смотрим, не ушёл ли телефон с Wi-Fi
const LOOK_AROUND = 5000

class ApkUpdates extends Updates {
  // apk       APK, который сейчас стоит
  // metered   платная ли сеть, в которой телефон: мобильная или точка доступа с другого телефона
  // fit       примет ли Android этот файл: путь -> true или false
  constructor({ apk, metered = async () => false, fit = async () => true, lookAround = LOOK_AROUND, ...options }) {
    super(options)
    this.apk = apk
    this.metered = metered
    this.fit = fit
    this.lookAround = lookAround
    // Какую версию человек разрешил качать и по мобильной сети
    this.allowed = null
    fs.mkdirSync(this.root, { recursive: true })
  }

  // Готовый файл или null: его могли и стереть
  file() {
    const version = this._staged()
    return version !== null && version === this.current.version ? path.join(this.root, 'kot-' + version + '.apk') : null
  }

  // Качать, не дожидаясь Wi-Fi
  fetch() {
    if (this.target !== null) this.allowed = this.target.version
    return this.look()
  }

  // Android сказал, что файл испорчен: соберём заново
  redo() {
    this._drop()
    return this.look()
  }

  _staged() {
    for (const name of fs.readdirSync(this.root)) if (APK.test(name)) return APK.exec(name)[1]
    return null
  }

  _drop() {
    for (const name of fs.readdirSync(this.root)) if (name === PART || APK.test(name)) fs.rmSync(path.join(this.root, name), { force: true })
  }

  async _check() {
    const release = await this._latest()
    if (release === undefined) return
    if (release === null || !newer(release.version, this.version)) {
      this._drop()
      return this._set('none')
    }
    this.target = release
    if (this._staged() === release.version && release.version !== this.skipped) return this._set('ready', release)
    this._drop()
    if (release.version === this.skipped) return this._set('skipped', release)
    if (readVersion(this.root, 'kot.bad') === release.version) return this._set('manual', release)
    if (await this._follow(true)) {
      this.again = true
      return
    }
    try {
      if (await this._build(release)) this._set('ready', release)
    } catch (err) {
      // Места нет: так и скажем, а потом попробуем ещё раз — его могли освободить
      if (err.code === 'ENOSPC') {
        err.blocked = true
        this._later()
      }
      throw err
    }
  }

  // Где в стоящем APK лежат куски нового: отпечаток -> место
  async _own(release) {
    const own = new Map()
    const sizes = new Set(release.files.map(({ size }) => size))
    try {
      for (const { start, size } of await cutApk(this.apk)) if (sizes.has(size)) own.set(await hashPart(this.apk, start, size), start)
    } catch {
      // Не прочитался — скачаем всё
    }
    return own
  }

  // Собирает APK. Отвечает, готов ли он: false — ждём Wi-Fi, файл не годится или Kot закрывают
  async _build(release) {
    const files = await this._openFiles(release)
    const own = await this._own(release)
    const wanted = release.files.filter(({ hash }) => !own.has(hash))
    const progress = await this._progress(release, files, wanted.map(({ at, size }) => ({ at, blocks: blocksOf(size), bytes: size })))
    const free = async () => this.allowed === release.version || !(await this.metered())
    if (progress.left() > 0 && !(await free())) {
      progress.stop()
      this._set('waiting', release, progress.state())
      this._later()
      return false
    }

    progress.tell()
    // Ушли с Wi-Fi посреди загрузки: бросаем и смотрим заново, скачанное не пропадает
    const around = setInterval(() => {
      if (progress.left() === 0) return
      free().then(
        (on) => {
          if (on || this.closed) return
          this.again = true
          this._interrupt()
        },
        () => {}
      )
    }, this.lookAround)
    const part = path.join(this.root, PART)
    try {
      for (const { at, size } of wanted) this._range(files, at, blocksOf(size))
      const handle = await fs.promises.open(part, 'w')
      try {
        for (const piece of release.files) {
          if (this.closed) return false
          const start = own.get(piece.hash)
          await this._pour(handle, piece, async (onchunk) => {
            if (start !== undefined) return eachChunk(this.apk, onchunk, start, piece.size)
            for await (const chunk of this._blocks(files, piece, blocksOf(piece.size), true)) await onchunk(chunk)
          })
        }
      } finally {
        await handle.close()
      }
      if (this.closed) return false
      if (!(await this.fit(part))) {
        writeText(this.root, 'kot.bad', release.version)
        this._set('manual', release)
        return false
      }
      // Пока собирали, версию пропустили
      if (this.skipped === release.version) {
        this.again = true
        return false
      }
      fs.renameSync(part, path.join(this.root, 'kot-' + release.version + '.apk'))
      await this._trim(release)
      return true
    } finally {
      clearInterval(around)
      progress.stop()
      this._stopRanges()
      fs.rmSync(part, { force: true })
    }
  }

  // Сборка стоит и ждёт блока из сети. Закрытый журнал файлов её отпускает
  _interrupt() {
    if (this.files !== null) this.files.close().catch(() => {})
    this.files = null
  }
}

module.exports = { ApkUpdates }
