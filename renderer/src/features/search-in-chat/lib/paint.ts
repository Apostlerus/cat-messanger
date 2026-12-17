import { FOUND_HIGHLIGHT } from '@/shared/ui'
import { fold } from './terms'

// Где в сообщении искать слова: текст и имя файла. Цитату, имя автора и время не подсвечиваем
const PARTS = '[data-testid="message-text"], [data-testid="file-name"]'

function registry() {
  return typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null
}

// Подсвечивает слова terms в найденных сообщениях ленты root (positions — их места), в сообщении current — ярче.
// Разметку ленты не трогает: подсветка лежит поверх текста. Слово, разорванное смайликом-картинкой, не подсветится
export function paintFound(root: HTMLElement | null, terms: string[], positions: Set<number>, current: number | null) {
  const highlights = registry()
  if (highlights === null) return
  clearFound()
  if (root === null || terms.length === 0 || positions.size === 0) return
  const all: Range[] = []
  const now: Range[] = []
  for (const message of root.querySelectorAll<HTMLElement>('[data-pos]')) {
    const pos = Number(message.dataset.pos)
    if (!positions.has(pos)) continue
    for (const part of message.querySelectorAll(PARTS)) {
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const folded = fold(node.nodeValue ?? '')
        for (const term of terms) {
          for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + term.length)) {
            const range = new Range()
            range.setStart(node, at)
            range.setEnd(node, at + term.length)
            ;(pos === current ? now : all).push(range)
          }
        }
      }
    }
  }
  highlights.set(FOUND_HIGHLIGHT.all, new Highlight(...all))
  const strong = new Highlight(...now)
  // Ярче там, где места пересекаются
  strong.priority = 1
  highlights.set(FOUND_HIGHLIGHT.current, strong)
}

export function clearFound() {
  const highlights = registry()
  if (highlights === null) return
  highlights.delete(FOUND_HIGHLIGHT.all)
  highlights.delete(FOUND_HIGHLIGHT.current)
}
