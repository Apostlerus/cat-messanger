// Оба набора встроены в приложение в виде готовых WebP.
//
// Собеседнику уходит обычное сообщение с текстом вида «🐱 Стикер: Привет», а рисунок подставляет окно. Поэтому
// ядро о стикерах не знает, а сборка без них или без нового стикера покажет понятные слова.
//
// title — часть этого текста, поэтому названия во всех наборах разные. Переименовать или убрать стикер нельзя:
// уже отправленные перестанут узнаваться и превратятся в слова. Добавлять новые можно.

import { t } from '@/shared/lang'
import { STICKER_FILES } from './files'

export type StickerSet = 'manul' | 'busya'

export interface Sticker {
  id: string
  title: string
  // Как он назван на языке окна
  label: string
  url: string
  set: StickerSet
}

// Наборы в том порядке, в каком их вкладки стоят в панели
export const STICKER_SETS: { id: StickerSet; title: string }[] = [
  { id: 'manul', title: t('Манул') },
  { id: 'busya', title: t('Буся') }
]

const sticker = (id: string, title: string, set: StickerSet = 'manul'): Sticker => ({
  id, title, label: t(title), url: STICKER_FILES[`./stickers/${id}.webp`], set
})
const busya = (id: string, title: string) => sticker('busya-' + id, title, 'busya')

export const STICKERS: Sticker[] = [
  sticker('hello', 'Привет'),
  sticker('love', 'Люблю'),
  sticker('laugh', 'Смешно'),
  sticker('cry', 'Плачу'),
  sticker('sleep', 'Сплю'),
  sticker('box', 'В коробке'),
  sticker('angry', 'Злюсь'),
  sticker('like', 'Лайк'),
  sticker('hug', 'Обнимаю'),
  sticker('think', 'Думаю'),
  sticker('hooray', 'Ура'),
  sticker('fish', 'Ем рыбку'),
  sticker('work', 'Работаю'),
  sticker('call', 'Звоню'),
  sticker('shock', 'Шок'),
  sticker('bye', 'Пока'),
  sticker('warm-paws', 'Грею лапы на хвосте'),
  sticker('round', 'Сферический манул'),
  sticker('watch', 'Всё вижу'),
  sticker('hiss', 'Шиплю'),
  sticker('branch', 'Свисаю с ветки'),
  sticker('stalk', 'Крадусь'),
  sticker('lick', 'Облизываюсь'),
  sticker('den', 'Меня нет дома'),
  sticker('carry', 'Всё, мы уходим'),
  sticker('cub', 'Сели на голову'),
  sticker('stretch', 'Что там наверху?'),
  sticker('judge', 'Осуждаю'),

  // С 0.14.0. Сборки до неё покажут их словами: «🐱 Стикер: Буся спит»
  busya('hello', 'Буся здоровается'),
  busya('love', 'Буся любит'),
  busya('laugh', 'Буся смеётся'),
  busya('cry', 'Буся плачет'),
  busya('sleep', 'Буся спит'),
  busya('angry', 'Буся злится'),
  busya('like', 'Буся одобряет'),
  busya('hug', 'Буся обнимает'),
  busya('think', 'Буся думает'),
  busya('hooray', 'Буся радуется'),
  busya('shock', 'Буся в шоке'),
  busya('bye', 'Буся прощается'),
  busya('sink', 'Буся в раковине'),
  busya('belly', 'Буся показывает пузо'),
  busya('paw', 'Буся даёт лапу'),
  busya('loaf', 'Буся-буханка'),
  // 0.14.1: ещё шестнадцать, по новым фото
  busya('shy', 'Буся стесняется'),
  busya('peek', 'Буся подглядывает'),
  busya('listen', 'Буся слушает'),
  busya('night', 'Буся не спит'),
  busya('blanket', 'Буся под одеялом'),
  busya('tree', 'Буся и ёлка'),
  busya('box', 'Буся в коробке'),
  busya('beans', 'Буся показывает подушечки'),
  busya('kitten', 'Буся-малыш'),
  busya('sneak', 'Буся крадётся'),
  busya('dream', 'Буся мечтает'),
  busya('bliss', 'Буся блаженствует'),
  busya('washer', 'Буся в стиралке'),
  busya('blep', 'Буся показывает язык'),
  busya('offended', 'Буся обиделась'),
  busya('suspect', 'Буся подозревает'),
  // С 0.17.0: её привычки. Сборки до неё покажут их словами
  busya('mop', 'Буся и швабра'),
  busya('dumb', 'Буся тупит'),
  busya('frown', 'Буся насупилась'),
  busya('grumpy', 'Буся недовольна'),
  busya('bulldog', 'Буся-бульдог'),
  busya('nohold', 'Буся не даётся на руки'),
  busya('roll', 'Буся валяется'),
  busya('claws', 'Буся цепляется когтями'),
  busya('pinky', 'Буся лайкает мизинцем'),
  busya('scratch', 'Буся, когда чешут пузо'),
  busya('mirror', 'Буся пугается зеркала'),
  busya('wait', 'Буся ждёт, когда встанут'),
  busya('meow', 'Буся будит мяуканием'),
  busya('bed', 'Буся будит когтем')
]
