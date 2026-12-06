// Склеивает имена классов, пропуская пустое: cx(s.root, selected && s.selected, className)
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')
