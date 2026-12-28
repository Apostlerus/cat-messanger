// Все проверки ядра одной командой: npm run check
// Выборочно: npm run check -- devices feed
// Те же проверки внутри Bare: npm run check:bare
// И в Node, встроенном в Electron, где ядро работает в приложении: npm run check:electron
const { isBare, exit, createReport } = require('./helpers')
if (!isBare) require('../core/guard')

const SUITES = {
  // ступень 1: чат на двоих
  devices: ['Устройства и справки', () => require('./devices')],
  feed: ['Лента по приходу', () => require('./feed')],
  reread: ['Чтение базы после догона', () => require('./reread')],
  moves: ['Переезд базы', () => require('./moves')],
  votes: ['Закрепление порядка', () => require('./votes')],
  messenger: ['Два приложения через Hyperswarm', () => require('./messenger')],
  wake: ['Kot проснулся', () => require('./wake')],
  // ступень 2: несколько устройств одного человека
  account: ['Личная база и сопряжение', () => require('./account')],
  multi: ['Второе устройство через Hyperswarm', () => require('./multi')],
  revoke: ['Отзыв устройства', () => require('./revoke')],
  rekey: ['Смена ключа личной базы', () => require('./rekey')],
  chatkey: ['Смена ключа чата', () => require('./chatkey')],
  reminder: ['Напоминание о молчащих устройствах', () => require('./reminder')],
  // картинки
  pictures: ['Картинки в отдельном журнале', () => require('./pictures')],
  // имена людей и счётчик непрочитанных
  names: ['Имена людей', () => require('./names')],
  unread: ['Счётчик непрочитанных', () => require('./unread')],
  // ответы, правка, удаление и реакции
  notes: ['Ответы, правка, удаление и реакции', () => require('./notes')],
  // превью ссылок
  links: ['Превью ссылок', () => require('./links')],
  // свои гифки
  gifs: ['Свои гифки', () => require('./gifs')],
  stickers: ['Свои стикеры', () => require('./stickers')],
  // упоминания и о чём уведомлять в чате
  mentions: ['Упоминания', () => require('./mentions')],
  // поиск по переписке
  search: ['Поиск по переписке', () => require('./search')],
  // группы
  groupchat: ['Групповой чат', () => require('./groupchat')],
  // помощники ведущего в группе
  grouphelp: ['Помощники в группе', () => require('./grouphelp')],
  // удаление группы, из которой вышли
  erased: ['Удаление группы', () => require('./erased')],
  // кто прочитал
  reads: ['Кто прочитал', () => require('./reads')],
  // звонок
  calls: ['Звонок: сигнализация', () => require('./calls')],
  group: ['Групповой звонок: сигнализация', () => require('./group')],
  room: ['Звонок из группы: сигнализация', () => require('./room')],
  // профиль: аватарка, о себе, состояние, «был в сети»
  profile: ['Профиль', () => require('./profile')],
  files: ['Файлы и голосовые', () => require('./files')],
  // закреплённые чаты
  pins: ['Закреплённые чаты', () => require('./pins')],
  // свои вкладки над списком чатов
  tabs: ['Свои вкладки', () => require('./tabs')],
  // приглашение в Kot, одно на всех
  guests: ['Приглашение в Kot', () => require('./guests')],
  // «Сохранённые»: списки дел, напоминания, пароли
  saved: ['Сохранённые', () => require('./saved')],
  // данные на диске и код-пароль
  vault: ['Шифрование на диске', () => require('./vault')],
  // Kot на телефоне без окна: первый запуск, замок, стирание
  phone: ['Телефон: личность и замок', () => require('./phone')],
  // звонки на телефоне
  phonecalls: ['Телефон: звонки', () => require('./phonecalls')],
  // обновления приложения
  updates: ['Обновления по сети', () => require('./updates')],
  apk: ['Обновления на телефоне', () => require('./apk')],
  // бот: участник группы без окна (bot/). Он работает только в Node, и в Bare этот набор пропускается
  bot: ['Бот', () => (isBare ? (report) => report.note('только в Node') : require('./bot'))],
  // окно тянут за край. Это часть окна, и в Bare набор пропускается
  edge: ['Окно тянут за край', () => (isBare ? (report) => report.note('только в Node') : require('./edge'))],
  // два языка
  lang: ['Два языка', () => require('./lang')],
  // чужие записи в журналах и подделки
  strict: ['Чужие записи в журналах', () => require('./strict')],
  attacks: ['Подделки по сети', () => require('./attacks')]
}

// Набор, который завис, не должен держать проверку вечно. Время своё у каждого: на занятом компьютере
// все вместе идут и дольше четверти часа
const LIMIT = 10 * 60 * 1000

async function main() {
  const argv = isBare ? Bare.argv.slice(2) : process.argv.slice(2)
  const only = argv.filter((name) => SUITES[name])
  const names = only.length > 0 ? only : Object.keys(SUITES)

  const where = isBare ? 'Bare ' + Bare.version : (process.versions.electron ? 'Electron ' + process.versions.electron + ', ' : '') + 'Node ' + process.version
  const report = createReport('Проверки ядра, ' + where)

  for (const name of names) {
    const [title, load] = SUITES[name]
    report.step('--- ' + title + ' ---')
    const timer = setTimeout(() => {
      console.error('\nНабор «' + title + '» не уложился в ' + LIMIT / 60000 + ' минут')
      exit(3)
    }, LIMIT)
    await load()(report)
    clearTimeout(timer)
  }
  exit(report.finish() === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error('\nПроверка упала:', err)
  exit(2)
})
