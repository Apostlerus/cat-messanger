import { t } from '@/shared/lang'
import { shortAddress } from '@/shared/lib'
import { type Ask, type Guest } from '../model/types'

// Страница, откуда новый человек скачает Kot: установщики для Windows и Linux, APK для телефона. Файлы для неё готовит
// npm run installers
const KOT_PAGE = 'https://github.com/Apostlerus/cat-messanger/releases/latest'

// Сообщение с приглашением: его пересылают как есть. Приглашение внутри него Kot находит сам (core/codec.js)
export const inviteMessage = (invite: string) =>
  [
    t('Приглашаю в Kot. Это мессенджер, в котором сообщения идут напрямую между нашими устройствами и зашифрованы.'),
    '',
    // После адреса — ни точки, ни скобки: не всякая программа поймёт, что они не его часть
    t('1. Установите Kot: {kotPage}', { kotPage: KOT_PAGE }),
    t('2. В Kot выберите «Войти по приглашению» и вставьте это сообщение целиком.'),
    '',
    invite
  ].join('\n')

// Кто просит о чате: имя, а если гость не назвался — короткий адрес
export const guestName = (guest: Guest) => guest.name || shortAddress(guest.address)

// Что сказать о госте рядом с именем: имени без адреса верить нельзя
export const guestNote = (guest: Guest) => (guest.name === '' ? t('Гость не назвал себя.') : t('Адрес {address}. Имя гость выбрал сам.', { address: shortAddress(guest.address) }))

export const askNote = (ask: Ask) => (ask.told ? t('Просьба дошла. Чат появится здесь, когда вас примут.') : t('Просьба дойдёт, когда этот человек будет в сети.'))
