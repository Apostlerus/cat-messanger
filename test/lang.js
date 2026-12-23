// Проверка «Два языка» (core/lang.js): что ядро говорит человеку по-английски, а что остаётся русским всегда.
//
// Русским остаётся записанное в журнал чата: по этим словам записи узнают сборки до появления ответов, карточек
// и файлов, и собеседник с другим языком. Переведены ли все надписи, проверяет npm run lang.
const fs = require('fs')
const path = require('path')
const attach = require('../core/attach')
const cards = require('../core/cards')
const notes = require('../core/notes')
const { t, pick, setLanguage, getLanguage } = require('../core/lang')
const { Notices } = require('../core/notices')
const { Language } = require('../electron/language')
const h = require('./helpers')

const ID = 'a'.repeat(64) + ':3'
const ME = 'b'.repeat(64)

module.exports = async function langCheck(report) {
  try {
    // ---------------------------------------------------------------
    report.step('1. Какой язык')
    const chosen = [pick('ru', 'en-US'), pick('en', 'ru-RU'), pick('system', 'ru-RU'), pick('system', 'RU'), pick('system', 'uk-UA'), pick('system', 'en-GB'), pick('system', undefined), pick(undefined, 'ru')]
    report.check('выбор человека главнее, в русской системе — русский, в любой другой — английский', chosen.join() === 'ru,en,ru,ru,en,en,en,ru', chosen.join())
    report.check('язык системы, который только начинается на «ru», — не русский', pick('system', 'run-BI') === 'en')
    report.check('сначала русский, незнакомый — тоже русский', getLanguage() === 'ru' && (setLanguage('de'), getLanguage()) === 'ru')
    report.check('по-русски текст тот же, что в коде', t('Такого чата нет') === 'Такого чата нет' && t('Файл: {text}', { text: 'план.pdf' }) === 'Файл: план.pdf')

    // ---------------------------------------------------------------
    report.step('2. По-английски')
    setLanguage('en')
    report.check('надпись, подстановка и пробелы по краям', t('Картинка') === 'Picture' && t('Файл: {text}', { text: 'план.pdf' }) === 'File: план.pdf' && t(' Картинка ') === ' Picture ')
    report.check('подстановка со знаком доллара и скобками остаётся как есть', t('Файл: {text}', { text: '$& {title}' }) === 'File: $& {title}')
    report.check('перевода нет — остаётся русский текст', t('Такой надписи в Kot нет') === 'Такой надписи в Kot нет')

    // ---------------------------------------------------------------
    report.step('3. Уведомления')
    const start = Date.now()
    const talk = (id, news, more = {}) => ({ id, state: 'ready', group: null, peer: ME, peerName: 'Вера', contactName: '', unread: 1, notify: 'all', waits: 1, news: { at: start + 5, mine: false, history: false, voice: false, file: null, image: false, text: '', author: ME, ...news }, ...more })
    const say = async (list, { guests = [], locked = false } = {}) => {
      const shown = []
      const notices = new Notices({ list: async () => list, guests: async () => guests, ask: async (what, params) => void (what === 'notice.show' && shown.push(params.title + ' | ' + params.text)), hidden: () => true, locked: () => locked, onerror: (err) => shown.push(err.stack) })
      await notices.begin(start)
      return shown.join(' ; ')
    }
    const called = await say([talk('a', { voice: true }), talk('b', { file: 'план.pdf' }), talk('c', { image: true }), talk('d', { text: '🐱 Стикер: Привет' }), talk('e', { text: 'Привет' })])
    report.check('голосовое, файл, картинка и стикер названы по-английски, слова человека не тронуты', called === 'Вера | Voice message ; Вера | File: план.pdf ; Вера | Picture ; Вера | 🐱 Sticker: Hi ; Вера | Привет', called)
    const group = { title: 'Дача', people: [], askedAt: start + 5, by: { address: ME, name: 'Вера', contactName: '' } }
    const asked = await say([talk('g', {}, { state: 'invited', group, news: null })], { guests: [{ address: ME, name: 'Олег', at: start + 5 }] })
    report.check('просьба о чате и приглашение в группу', !/[а-я]/i.test(asked.replace(/Дача|Вера|Олег/g, '')) && /Олег/.test(asked) && /Дача \| Вера/.test(asked), asked)
    const closed = await say([talk('a', { text: 'Привет' })], { locked: true })
    report.check('под код-паролем — ни имени, ни слов', closed.startsWith('Kot | ') && !/[а-я]/i.test(closed), closed)

    // ---------------------------------------------------------------
    report.step('4. То, что уходит собеседнику, — русское всегда')
    const target = { id: ID, identity: ME, text: 'В шесть?', ts: 1 }
    const file = { hash: 'c'.repeat(64), name: 'план.pdf', byteLength: 69632 }
    const todo = { kind: 'todo', title: 'Дача', items: [{ id: '1', text: 'Краска', done: false }] }
    const written = () => {
      const all = [notes.reply(target, 'Да'), notes.edit(target, 'В семь?'), notes.drop(target, 'all'), notes.react(target, 'like'), notes.attached({ file }, 'Смотри'), notes.linked('https://a.ru', { url: 'https://a.ru/', title: 'А' }), notes.carding(todo)]
      return JSON.stringify([...all.map(({ text }) => text), cards.textOf(todo), attach.VOICE_LABEL, attach.fileText(file)])
    }
    const english = written()
    setLanguage('ru')
    report.check('тексты записей не зависят от языка', english === written() && /Исправлено/.test(english) && /Реакция/.test(english), english)

    // ---------------------------------------------------------------
    report.step('4. Выбор на компьютере')
    const saved = path.join(h.tmpRoot('lang'), 'language.json')
    let ringing = true
    let used = false
    const changes = []
    const boot = (system) => {
      const one = new Language({ file: saved, system: () => system, used: () => used, busy: () => ringing, onchange: (now) => changes.push(now) })
      one.start()
      return one
    }
    const stored = () => JSON.parse(fs.readFileSync(saved, 'utf8')).language
    const refusal = (one, choice) => {
      try {
        one.choose(choice)
        return ''
      } catch (err) {
        return err.message
      }
    }
    let computer = boot('ru-RU')
    // Страница загружается заново, и звонок бы оборвался
    const told = refusal(computer, 'en')
    report.check('во время звонка язык не меняется', told === 'Сменить язык можно после звонка' && computer.state().now === 'ru' && stored() === 'system' && changes.length === 0, told)
    report.check('тот же язык выбрать можно и во время звонка: окно не загружается', refusal(computer, 'ru') === '' && computer.state().choice === 'ru' && changes.length === 0)
    ringing = false
    computer.choose('en')
    report.check('после звонка язык меняется', computer.state().now === 'en' && getLanguage() === 'en' && changes.join() === 'en')
    report.check('чужого языка нет', refusal(computer, 'de') === 'There is no such language' && computer.state().choice === 'en')
    computer = boot('ru-RU')
    report.check('выбор переживает перезапуск', computer.state().now === 'en' && computer.state().choice === 'en')
    // Прежние версии языка не спрашивали, файла после них нет
    fs.rmSync(saved)
    computer = boot('en-US')
    report.check('новый Kot в английской системе — английский', computer.state().now === 'en' && stored() === 'system')
    used = true
    computer = boot('en-US')
    report.check('и при втором запуске, уже с личностью, тоже', computer.state().now === 'en' && computer.state().choice === 'system')
    fs.rmSync(saved)
    computer = boot('en-US')
    report.check('кто пользовался Kot раньше, остаётся с русским', computer.state().now === 'ru' && computer.state().choice === 'ru' && stored() === 'ru')
    fs.writeFileSync(saved, '{')
    computer = boot('ru-RU')
    report.check('файл испорчен — язык системы', computer.state().now === 'ru' && computer.state().choice === 'system')
  } finally {
    setLanguage('ru')
  }
}
