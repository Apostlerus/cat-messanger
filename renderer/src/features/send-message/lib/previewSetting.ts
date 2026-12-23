import { t } from '@/shared/lang'

// Показывать ли превью ссылок в своих сообщениях. Выбор запоминается на этом устройстве
const KEY = 'messenger.linkPreviews'

// Подписи в настройках, одни и те же на компьютере и на телефоне
export const PREVIEW_LABEL = t('Прикладывать к ссылкам превью')
export const PREVIEW_HINT =
  t('Когда вы пишете ссылку, Kot открывает страницу и берёт с неё заголовок и картинку. Сайт при этом видит адрес вашей сети. Собеседник на сайт не заходит, пока не нажмёт на ссылку.')

export function previewsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function savePreviews(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Хранилище недоступно: останется как было
  }
}
