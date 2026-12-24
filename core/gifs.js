// Свои гифки (с 0.26.0): коллекция (core/collection.js), из которой гифку отправляют одним нажатием. Пополняют её
// гифкой из переписки («В гифки») или файлом. Поиска гифок нет: Tenor закрыл доступ другим программам 30.06.2026,
// а другие такие службы видели бы, что и когда человек ищет.
//
// Сборка до 0.26.0 показала бы гифку в «Сохранённых» с подписью «🎬 Гифка из ваших гифок».
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const { MAX_IMAGE_BYTES } = require('./chat')
const { Collection } = require('./collection')
const { t } = require('./lang')

const MAX_GIFS = 200

const WORDS = {
  absent: () => t('Такой гифки нет'),
  wrong: () => t('Это не гифка'),
  coming: () => t('Гифка ещё не скачалась'),
  away: () => t('Гифка ещё не скачалась на это устройство'),
  heavy: (maxImageBytes) => t('Гифка больше {maxImageBytes} МБ', { maxImageBytes }),
  sides: () => t('Неверные размеры гифки'),
  twice: () => t('Эта гифка уже есть в ваших гифках'),
  full: (maxGifs) => t('Гифок уже {maxGifs}: уберите те, что не нужны', { maxGifs }),
  failed: () => t('Гифку не удалось записать')
}

class Gifs extends Collection {
  constructor(messenger) {
    super(messenger, { kind: 'gif', mimes: ['image/gif'], bytes: MAX_IMAGE_BYTES, limit: MAX_GIFS, words: WORDS })
  }
}

module.exports = { Gifs, MAX_GIFS }
