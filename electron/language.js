// На каком языке говорит Kot на этом компьютере. Выбор человека лежит файлом в папке данных, а не у страницы:
// язык нужен уведомлениям, меню в трее и ошибкам ядра, а они бывают и без окна.
// Пока не выбрано — как в системе: русский, если он в ней первый, иначе английский.
// До 0.27.0 Kot говорил только по-русски, и файла с выбором не было. Кто им уже пользовался, остаётся с русским,
// даже если Windows у него английская. Поэтому и «как в системе» записывается в файл при первом же запуске.
const fs = require('fs')
const { pick, setLanguage, t } = require('../core/lang')

const CHOICES = ['system', 'ru', 'en']

class Language {
  // file     где лежит выбор
  // system   () — язык системы: «ru», «en-US»…
  // used     () — есть ли на этом компьютере личность: Kot здесь уже пользовались
  // busy     () — идёт ли звонок: страница загрузится заново, и он бы оборвался
  // onchange язык стал другим: сказать ядру, поменять меню в трее, загрузить страницу
  constructor({ file, system, used, busy, onchange }) {
    Object.assign(this, { file, system, used, busy, onchange })
    this.choice = 'system'
  }

  // Система называет свой язык не раньше, чем приложение готово
  start() {
    try {
      const { language } = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (CHOICES.includes(language)) this.choice = language
    } catch (err) {
      // Файл испорчен — как в системе. Файла нет — это первый запуск версии с двумя языками
      if (err.code === 'ENOENT') this.first()
    }
    this.now = pick(this.choice, this.system())
    setLanguage(this.now)
  }

  first() {
    this.choice = this.used() ? 'ru' : 'system'
    try {
      this.save(this.choice)
    } catch {
      // Диск полон: запишем в следующий раз
    }
  }

  save(choice) {
    fs.writeFileSync(this.file, JSON.stringify({ language: choice }))
  }

  state() {
    return { now: this.now, choice: this.choice }
  }

  choose(choice) {
    if (!CHOICES.includes(choice)) throw new Error(t('Такого языка нет'))
    const next = pick(choice, this.system())
    if (next !== this.now && this.busy()) throw new Error(t('Сменить язык можно после звонка'))
    this.save(choice)
    this.choice = choice
    if (next !== this.now) {
      this.now = next
      setLanguage(next)
      this.onchange(next)
    }
    return this.state()
  }
}

module.exports = { Language }
