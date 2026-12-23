// Заметки о выпусках из docs/release-notes.md: раздел «По версиям» (в переводе By version), в нём «### 0.17.0 — 17.12.2026»
// и под ним пункты списка. Остальные разделы документа (для того, у кого 0.1.0, и «Коротко») окну не нужны

export interface ReleaseNote {
  version: string
  date: string
  // Пункты по порядку; paragraph — строка без маркера списка
  lines: { text: string; paragraph: boolean }[]
}

export function parseNotes(markdown: string): ReleaseNote[] {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((line) => /^##\s+(По версиям|By version)\s*$/.test(line))
  if (start === -1) return []
  const notes: ReleaseNote[] = []
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break
    const head = /^###\s+(\d+\.\d+\.\d+)\s*(?:—\s*(.+?))?\s*$/.exec(line)
    if (head !== null) {
      notes.push({ version: head[1], date: head[2] || '', lines: [] })
      continue
    }
    const note = notes[notes.length - 1]
    if (note === undefined || line.trim() === '') continue
    const item = /^\s*[-*]\s+(.*)$/.exec(line)
    note.lines.push(item !== null ? { text: item[1], paragraph: false } : { text: line.trim(), paragraph: true })
  }
  return notes.filter((note) => note.lines.length > 0)
}

// Строка заметки по кускам: обычный текст, **жирный** и `код`
export type NotePiece = { kind: 'text' | 'bold' | 'code'; text: string }

export function pieces(text: string): NotePiece[] {
  const out: NotePiece[] = []
  const pattern = /\*\*(.+?)\*\*|`([^`]+)`/g
  let at = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > at) out.push({ kind: 'text', text: text.slice(at, match.index) })
    out.push(match[1] !== undefined ? { kind: 'bold', text: match[1] } : { kind: 'code', text: match[2] })
    at = match.index + match[0].length
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) })
  return out
}
