// Реакции: шесть котов-манулов (scripts/stickers.js рисует их вместе со стикерами). Рисунки встроены
// в приложение, из сети ничего не загружается.
//
// cat — имя, которое уходит по сети (core/notes.js). Его не меняют: уже поставленные реакции
// перестанут узнаваться. emoji — то же чувство обычным смайликом: так реакцию видят сборки до 0.12.0
import { t } from '@/shared/lang'
import { REACTION_FILES } from './files'

export interface ReactionCat {
  cat: string
  title: string
  emoji: string
  url: string
}

const reaction = (cat: string, title: string, emoji: string): ReactionCat => ({ cat, title, emoji, url: REACTION_FILES['./reactions/' + cat + '.svg'] })

export const REACTIONS: ReactionCat[] = [
  reaction('like', t('Нравится'), '👍'),
  reaction('love', t('Люблю'), '❤️'),
  reaction('laugh', t('Смешно'), '😂'),
  reaction('wow', t('Ого'), '😮'),
  reaction('sad', t('Грустно'), '😢'),
  reaction('pray', t('Спасибо'), '🙏')
]

const BY_CAT = new Map(REACTIONS.map((one) => [one.cat, one]))

// Кот по имени; null — такого в этой сборке нет
export const reactionOf = (cat: string): ReactionCat | null => BY_CAT.get(cat) ?? null
