// Свои стикеры (с 0.30.0): коллекция (core/collection.js), из которой стикер отправляют одним нажатием. Пополняют её
// файлом или стикером, который прислали.
//
// Стикер уходит собеседнику картинкой с подписью «🐱 Свой стикер» (core/stickertext.js). По ней окно и узнаёт его:
// рисует без пузыря, а подпись не показывает. Лишних полей в записи нет, поэтому сборка до 0.30.0 покажет картинку
// с этой подписью, а после обновления — стикер.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const { IMAGE_TYPES } = require('./chat')
const { Collection } = require('./collection')
const { OWN, isOwn } = require('./stickertext')
const { t } = require('./lang')

const MAX_STICKERS = 200
// Окно уменьшает рисунок до 512 точек, это десятки килобайт; запас — для GIF, который уходит как есть
const MAX_STICKER_BYTES = 2 * 1024 * 1024

const WORDS = {
  absent: () => t('Такого стикера нет'),
  wrong: () => t('Это не стикер'),
  coming: () => t('Стикер ещё не скачался'),
  away: () => t('Стикер ещё не скачался на это устройство'),
  heavy: (max) => t('Стикер больше {max} МБ', { max }),
  sides: () => t('Неверные размеры стикера'),
  twice: () => t('Этот стикер у вас уже есть'),
  full: (max) => t('Стикеров уже {max}: уберите те, что не нужны', { max }),
  failed: () => t('Стикер не удалось записать')
}

class Stickers extends Collection {
  constructor(messenger) {
    super(messenger, { kind: 'sticker', mimes: IMAGE_TYPES, bytes: MAX_STICKER_BYTES, limit: MAX_STICKERS, caption: OWN, words: WORDS })
  }

  // Из переписки берут только стикеры, а не любую картинку
  suits(entry) {
    return isOwn(entry.text, entry.image !== undefined) && super.suits(entry)
  }
}

module.exports = { Stickers, MAX_STICKERS, MAX_STICKER_BYTES }
