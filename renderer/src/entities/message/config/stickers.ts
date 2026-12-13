// Стикеры с манулом. Рисунки встроены в приложение (scripts/stickers.js), из сети ничего не загружается.
//
// Собеседнику уходит обычное сообщение с текстом вида «🐱 Стикер: Привет», а рисунок подставляет окно. Поэтому
// ядро о стикерах не знает, а сборка без них или без нового стикера покажет понятные слова.
//
// title — часть этого текста. Переименовать или убрать стикер нельзя: уже отправленные перестанут
// узнаваться и превратятся в слова. Добавлять новые можно.

export interface Sticker {
  id: string
  title: string
  url: string
}

const FILES = import.meta.glob<string>('./stickers/*.svg', { eager: true, query: '?url', import: 'default' })

const sticker = (id: string, title: string): Sticker => ({ id, title, url: FILES['./stickers/' + id + '.svg'] })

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
  sticker('bye', 'Пока')
]
