// То же, что pictures.ts, для телефона (mobile): рисунки лежат в самом приложении (mobile/modules/kot-core/emoji), и
// вместо адреса у них имя. По нему их рисует EmojiSpan.kt
import { emojiNames } from '~/shared/native'

const NAMES = new Set(emojiNames())

export const fluentPicture = (name: string): string | undefined => (NAMES.has(name) ? name : undefined)
export const icqPicture = (id: string): string => 'icq/' + id
