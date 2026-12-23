import english from '@docs/release-notes.en.md?raw'
import russian from '@docs/release-notes.md?raw'
import { LANG } from '@/shared/lang'
import { parseNotes } from '../lib/notes'

// Заметки о выпусках, встроенные в эту сборку: первыми новые. Источник — docs/release-notes.md и его перевод
// docs/release-notes.en.md; русский текст получает и тестировщик. Править заметки надо там, оба файла сразу:
// что версии в них одни и те же, проверяет npm run lang
export const RELEASE_NOTES = parseNotes(LANG === 'en' ? english : russian)
