// То же на телефоне (mobile): рисунки там готовыми точками (scripts/phoneart.js), и вместо адреса — номер
// картинки в приложении. Показывает их только код телефона, он об этом знает
import * as art from '~/shared/art/files'

export const STICKER_FILES = art.STICKER_FILES as unknown as Record<string, string>
export const REACTION_FILES = art.REACTION_FILES as unknown as Record<string, string>
