import { type CollectionKind } from '@/entities/message'
import { t } from '@/shared/lang'
import { GIF_TYPES, readGif, readSticker, STICKER_TYPES, type ReadPicture } from '../lib/readPicture'

// Чем отличаются в панели две свои коллекции: гифки и стикеры
interface CollectionLook {
  // Метка data-testid
  mark: (part: string) => string
  // Какие файлы подходят и как их прочесть
  accept: string
  read: (file: File) => Promise<ReadPicture>
  empty: string
  title: string
  // Подписи плитки: добавить, отправить, убрать
  add: string
  send: string
  remove: string
  // Вопрос перед тем, как убрать
  question: string
  // Строка над полем ввода после того, как взяли картинку из переписки
  added: string
  open: string
}

export const LOOKS: Record<CollectionKind, CollectionLook> = {
  gifs: {
    mark: (part) => 'gif-' + part,
    accept: GIF_TYPES,
    read: readGif,
    empty: t('Гифок пока нет. Добавьте файл GIF или нажмите на гифку в переписке правой кнопкой: «В гифки»'),
    title: t('Ваши гифки: нажатие сразу отправляет'),
    add: t('Добавить гифку из файла'),
    send: t('Отправить гифку'),
    remove: t('Убрать из гифок'),
    question: t('Убрать гифку из ваших гифок?'),
    added: t('Гифка добавлена в ваши'),
    open: t('Открыть гифки')
  },
  stickers: {
    mark: (part) => 'own-sticker-' + part,
    accept: STICKER_TYPES,
    read: readSticker,
    empty: t('Своих стикеров пока нет. Добавьте картинку из файла или нажмите в переписке на стикер, который вам прислали'),
    title: t('Ваши стикеры: нажатие сразу отправляет'),
    add: t('Добавить стикер из файла'),
    send: t('Отправить стикер'),
    remove: t('Убрать из стикеров'),
    question: t('Убрать стикер из ваших стикеров?'),
    added: t('Стикер добавлен в ваши'),
    open: t('Открыть стикеры')
  }
}
