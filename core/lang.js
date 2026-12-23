// Перевод того, что ядро, главный процесс и телефон без окна говорят человеку: отказы, уведомления, меню в трее.
// У окна свой такой же файл, renderer/src/shared/lang/t.ts.
//
// Текст в коде написан по-русски, он же и ключ: t('Такого чата нет'). Перевод лежит в en.json рядом, а чего
// в нём не хватает, говорит npm run lang. Язык меняется на ходу (setLanguage), поэтому t зовут, когда текст
// нужен, а не один раз при запуске.
//
// Не переводится то, что уходит собеседнику внутри записи: метки и тексты для старых сборок (core/notes.js,
// core/cards.js, core/attach.js) узнаются по русским словам. Журнал неполадок тоже остаётся русским
const EN = require('./en.json')

let language = 'ru'

// Какой язык показать: выбор человека, а system — русский, если он в системе первый, иначе английский
const pick = (choice, system) => (choice === 'ru' || choice === 'en' ? choice : /^ru\b/i.test(String(system || '')) ? 'ru' : 'en')

function setLanguage(value) {
  language = value === 'en' ? 'en' : 'ru'
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, name) => (Object.hasOwn(values, name) ? String(values[name]) : all))

function translated(text) {
  if (language === 'ru') return text
  const key = text.trim()
  if (!Object.hasOwn(EN, key)) return text
  const at = text.indexOf(key)
  return text.slice(0, at) + EN[key] + text.slice(at + key.length)
}

const t = (text, values) => (values === undefined ? translated(text) : fill(translated(text), values))

module.exports = { t, setLanguage, getLanguage: () => language, pick }
