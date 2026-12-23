import { t } from '@/shared/lang'
import { shortAddress } from '@/shared/lib'
import { type Ask, type Guest } from '../model/types'

// Страница, откуда новый человек скачает Kot. Пока установщики на неё не выложены — null, и сообщение отправляет
// за ними к тому, кто пригласил
const KOT_PAGE: string | null = null

// Сообщение с приглашением: его пересылают как есть. Приглашение внутри него Kot находит сам (core/codec.js)
export const inviteMessage = (invite: string) =>
  [
    t('Приглашаю в Kot. Это мессенджер, в котором сообщения идут напрямую между нашими устройствами и зашифрованы.'),
    '',
    t('1. Установите Kot: {kotPage}.', { kotPage: KOT_PAGE ?? t('где его взять, спросите у меня') }),
    t('2. В Kot выберите «Войти по приглашению» и вставьте это сообщение целиком.'),
    '',
    invite
  ].join('\n')

// Кто просит о чате: имя, а если гость не назвался — короткий адрес
export const guestName = (guest: Guest) => guest.name || shortAddress(guest.address)

// Что сказать о госте рядом с именем: имени без адреса верить нельзя
export const guestNote = (guest: Guest) => (guest.name === '' ? t('Гость не назвал себя.') : t('Адрес {address}. Имя гость выбрал сам.', { address: shortAddress(guest.address) }))

export const askNote = (ask: Ask) => (ask.told ? t('Просьба дошла. Чат появится здесь, когда вас примут.') : t('Просьба дойдёт, когда этот человек будет в сети.'))
