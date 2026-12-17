import text from '@docs/release-notes.md?raw'
import { parseNotes } from '../lib/notes'

// Заметки о выпусках, встроенные в эту сборку: первыми новые. Источник — docs/release-notes.md,
// тот же документ, что получает тестировщик; править заметки надо там
export const RELEASE_NOTES = parseNotes(text)
