import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type Ref
} from 'react'
import { REFOCUS } from '@/shared/ui'
import { emojiSpans, type EmojiPicture } from './parse'
import s from './EmojiField.module.css'

// Поле ввода, в котором смайлики сразу картинки, как в старой аське: набрали «:)» — в поле уже смайлик.
// Само значение — по-прежнему текст: у картинки в нём её код или знак Юникода, его и отправляют.
//
// Устроено на редактируемом блоке (contenteditable). В нём только текст (переводы строк — тоже текстом, «\n»)
// и картинки <img data-code="…">. Картинки ставятся и снимаются командами правки браузера (execCommand),
// поэтому Ctrl+Z работает как в обычном поле: первое нажатие возвращает «:)» текстом.
// Если в блок всё же попало что-то чужое (жирный шрифт, абзацы), он пересобирается из значения

export interface EmojiFieldHandle {
  // Поставить курсор в поле: туда, где он был, иначе в конец
  focus: () => void
  // Вставить кусок на место курсора (заменяя выделенное). spaced — отделить пробелами от соседнего текста:
  // так код «:)» узнаётся смайликом
  insert: (piece: string, spaced?: boolean) => void
  // Поставить кусок на место [start, end) значения; курсор — за ним
  replace: (start: number, end: number, piece: string) => void
}

interface Props {
  value: string
  onChange: (value: string) => void
  // Нажат Enter без Shift
  onSubmit: () => void
  // Сначала зовётся это; если оно отменило нажатие (preventDefault), поле само его не обрабатывает
  onKeyDown?: (evt: KeyboardEvent<HTMLDivElement>) => void
  // Так же: отменило вставку — значит, вставили файл или картинку, текста не будет
  onPaste?: (evt: ClipboardEvent<HTMLDivElement>) => void
  // Курсор сдвинулся: какое сейчас значение и где он в нём; null — его в поле нет или выделен кусок
  onCaret?: (value: string, caret: number | null) => void
  disabled?: boolean
  placeholder?: string
  className?: string
  ref?: Ref<EmojiFieldHandle>
  'data-testid'?: string
}

const BLOCKS = new Set(['DIV', 'P', 'LI'])
// После этих правок смайлики ищутся во вставленном куске
const TYPED = new Set(['insertText', 'insertReplacementText', 'insertCompositionText'])
const DROPPED = new Set(['insertFromPaste', 'insertFromDrop', 'insertFromYank'])

// Больше картинок в поле не ставим, дальше — знаки и коды текстом: вставка тысяч смайликов останавливала бы окно. То же
// число — у поля на телефоне (EmojiArt.kt)
const MANY = 200
const spansOf = (value: string) => emojiSpans(value, MANY)

const codeOf = (node: Node) => (node instanceof HTMLImageElement && node.dataset.code !== undefined ? node.dataset.code : null)

// Текст узла: картинка — её код, <br> — перевод строки, блок (div, p) — с новой строки
function textOf(node: Node): string {
  let out = ''
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) out += (child as Text).data
    else if (child.nodeName === 'BR') out += '\n'
    else {
      const code = codeOf(child)
      if (code !== null) out += code
      else if (child.nodeType === Node.ELEMENT_NODE) {
        if (BLOCKS.has(child.nodeName) && out !== '' && !out.endsWith('\n')) out += '\n'
        out += textOf(child)
      }
    }
  }
  return out
}

// Значение поля. Последний перевод строки служебный: Chromium держит его, чтобы под курсором была пустая строка
function valueOf(root: HTMLElement) {
  const text = textOf(root)
  return text.endsWith('\n') ? text.slice(0, -1) : text
}

// В блоке только текст и наши картинки
const canonical = (root: HTMLElement) => [...root.childNodes].every((node) => node.nodeType === Node.TEXT_NODE || codeOf(node) !== null)

function pictureNode(picture: EmojiPicture) {
  const img = document.createElement('img')
  img.className = picture.size === null ? s.picture : s.pixel
  img.src = picture.url
  img.alt = picture.text
  img.dataset.code = picture.text
  img.draggable = false
  if (picture.title !== '') img.title = picture.title
  if (picture.size !== null) img.style.cssText = `--w: ${picture.size.width}; --h: ${picture.size.height}`
  return img
}

// Кусок значения [from, to) узлами. Смайлики узнаются по всему значению: так же, как их потом узнает лента
function nodesOf(value: string, from = 0, to = value.length): Node[] {
  const out: Node[] = []
  let last = from
  const text = (end: number) => {
    if (end > last) out.push(document.createTextNode(value.slice(last, end)))
  }
  for (const span of spansOf(value)) {
    if (span.start < from || span.end > to) continue
    text(span.start)
    out.push(pictureNode(span))
    last = span.end
  }
  text(to)
  return out
}

function htmlOf(nodes: Node[]) {
  const box = document.createElement('div')
  box.append(...nodes)
  return box.innerHTML
}

// Пересобрать блок из значения
function render(root: HTMLElement, value: string) {
  const nodes = nodesOf(value)
  if (value.endsWith('\n')) nodes.push(document.createTextNode('\n'))
  root.replaceChildren(...nodes)
}

// Сколько знаков значения стоит до точки (node, offset) внутри поля
function offsetAt(root: HTMLElement, node: Node, offset: number) {
  const range = document.createRange()
  range.setStart(root, 0)
  range.setEnd(node, offset)
  return textOf(range.cloneContents()).length
}

// Точка в блоке для места в значении. Место внутри кода картинки — перед ней или после неё
function pointAt(root: HTMLElement, offset: number, after: boolean): [Node, number] {
  let left = offset
  const children = [...root.childNodes]
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (child.nodeType === Node.TEXT_NODE) {
      const length = (child as Text).length
      if (left <= length) return [child, left]
      left -= length
      continue
    }
    const length = (codeOf(child) ?? '').length
    if (left === 0) return [root, i]
    if (left < length) return [root, after ? i + 1 : i]
    left -= length
  }
  return [root, children.length]
}

function select(root: HTMLElement, start: number, end = start) {
  const selection = getSelection()
  if (selection === null) return
  const range = document.createRange()
  range.setStart(...pointAt(root, start, false))
  range.setEnd(...pointAt(root, end, true))
  selection.removeAllRanges()
  selection.addRange(range)
}

// Где выделение в значении; null — оно не в поле
function selectionIn(root: HTMLElement, length: number) {
  const selection = getSelection()
  if (selection === null || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null
  const start = Math.min(offsetAt(root, range.startContainer, range.startOffset), length)
  const end = Math.min(offsetAt(root, range.endContainer, range.endOffset), length)
  return { start, end }
}

// Картинки в блоке и их места в значении
function picturesIn(root: HTMLElement) {
  const out: { start: number; end: number }[] = []
  let at = 0
  for (const node of root.childNodes) {
    const code = codeOf(node)
    if (code === null) at += node.textContent?.length ?? 0
    else {
      out.push({ start: at, end: at + code.length })
      at += code.length
    }
  }
  return out
}

export function EmojiField({
  value,
  onChange,
  onSubmit,
  onKeyDown,
  onPaste,
  onCaret,
  disabled = false,
  placeholder,
  className,
  ref,
  'data-testid': testId
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  // Значение, которое сейчас в блоке: сравнивая с ним value, поле узнаёт, что текст поменяли снаружи
  const shown = useRef<string | null>(null)
  // Где было выделение, пока поле в работе: панель смайликов вставляет туда, даже если фокус ушёл
  const saved = useRef<{ start: number; end: number } | null>(null)
  // Поле само правит блок командами: событие input от этих правок не разбирается заново
  const busy = useRef(false)
  // Где набирали, пока смайлики ещё не расставлены, и таймер, который их расставит
  const pending = useRef<{ from: number; to: number } | null>(null)
  const timer = useRef<number | null>(null)
  const caretMoved = useRef(onCaret)
  caretMoved.current = onCaret

  // Значение — наружу и в атрибуты: data-value читают проверки, data-empty показывает подсказку
  const report = (root: HTMLElement) => {
    const next = valueOf(root)
    root.dataset.value = next
    root.toggleAttribute('data-empty', next === '')
    if (next === shown.current) return
    shown.current = next
    onChange(next)
  }

  // Правка командой браузера: попадает в историю Ctrl+Z
  const edit = (root: HTMLElement, start: number, end: number, html: string) => {
    select(root, start, end)
    busy.current = true
    try {
      if (html === '') document.execCommand('delete')
      else document.execCommand('insertHTML', false, html)
    } finally {
      busy.current = false
    }
  }

  // Смайлики в блоке по значению: новые коды в месте правки [from, to] становятся картинками,
  // а картинки, которые перестали быть смайликом (после «xD» дописали «ocument»), — снова текстом.
  // Место курсора в значении от этого не меняется, его и возвращаем
  const sync = (root: HTMLElement, from: number, to: number, caret: number, keep = true) => {
    const text = valueOf(root)
    const spans = spansOf(text)
    const pictures = picturesIn(root)
    const isPicture = (start: number, end: number) => pictures.some((p) => p.start === start && p.end === end)
    const make = spans.filter((span) => span.end > from && span.start < to && !isPicture(span.start, span.end))
    const undo = pictures.filter(
      (p) =>
        !spans.some((span) => span.start === p.start && span.end === p.end) &&
        !make.some((span) => span.start <= p.start && span.end >= p.end)
    )
    if (make.length === 0 && undo.length === 0) return
    // С конца: так места ещё не тронутых кусков не сдвигаются (да они и не сдвинутся — значение то же)
    const work = [
      ...make.map((span) => ({ start: span.start, end: span.end, html: htmlOf(nodesOf(text, span.start, span.end)) })),
      ...undo.map((p) => ({ start: p.start, end: p.end, html: htmlOf([document.createTextNode(text.slice(p.start, p.end))]) }))
    ].sort((a, b) => b.start - a.start)
    for (const { start, end, html } of work) edit(root, start, end, html)
    if (!canonical(root) || valueOf(root) !== text) render(root, text)
    if (keep) select(root, caret)
  }

  // Расставить смайлики там, где набирали. Не прямо в событии input, а следующим шагом: если набор сам шёл
  // командой браузера (вставка из панели ввода Windows, проверки), вторую команду внутри первой Chromium не выполнит.
  // Значение от этого не меняется, только вид
  const flush = () => {
    timer.current = null
    const root = box.current
    const region = pending.current
    pending.current = null
    if (root === null || region === null) return
    const text = valueOf(root)
    const at = selectionIn(root, text.length)
    sync(root, Math.min(region.from, text.length), Math.min(region.to, text.length), at?.end ?? text.length, at !== null)
    report(root)
  }
  const later = (from: number, to: number) => {
    const was = pending.current
    pending.current = was === null ? { from, to } : { from: Math.min(was.from, from), to: Math.max(was.to, to) }
    if (timer.current === null) timer.current = window.setTimeout(flush, 0)
  }

  // Поставить текст на место [start, end) одной правкой, смайлики — сразу картинками
  const put = (root: HTMLElement, start: number, end: number, piece: string) => {
    const before = valueOf(root)
    const next = before.slice(0, start) + piece + before.slice(end)
    const nodes = nodesOf(next, start, start + piece.length)
    // Перевод строки в самом конце: нужен ещё один, служебный, иначе курсору негде встать
    if (piece.endsWith('\n') && end >= before.length) nodes.push(document.createTextNode('\n'))
    edit(root, start, end, htmlOf(nodes))
    if (!canonical(root) || valueOf(root) !== next) render(root, next)
    const caret = start + piece.length
    select(root, caret)
    sync(root, start, caret, caret)
    report(root)
  }

  // Текст поменяли снаружи (отправили — поле пустое, взялись исправить сообщение): блок собирается заново
  useLayoutEffect(() => {
    const root = box.current
    if (root === null || value === shown.current) return
    render(root, value)
    pending.current = null
    shown.current = value
    root.dataset.value = value
    root.toggleAttribute('data-empty', value === '')
    saved.current = null
    if (document.activeElement === root) select(root, value.length)
  }, [value])

  // Запомнить выделение в поле. Жирный шрифт и прочее оформление в поле не нужно: такие правки отменяются
  useEffect(() => {
    const root = box.current
    if (root === null) return
    const remember = () => {
      const now = valueOf(root)
      const at = selectionIn(root, now.length)
      if (at !== null) saved.current = at
      const here = at !== null && at.start === at.end && document.activeElement === root
      caretMoved.current?.(now, here ? at.end : null)
    }
    const before = (evt: InputEvent) => {
      if (evt.inputType.startsWith('format') || evt.inputType === 'insertParagraph') evt.preventDefault()
    }
    document.addEventListener('selectionchange', remember)
    root.addEventListener('focus', remember)
    root.addEventListener('blur', remember)
    // Окно или меню закрылось, и фокус возвращается сюда: курсор встаёт, где стоял, а не в начало
    const back = (evt: Event) => {
      evt.preventDefault()
      comeBack()
    }
    root.addEventListener('beforeinput', before)
    root.addEventListener(REFOCUS, back)
    return () => {
      document.removeEventListener('selectionchange', remember)
      root.removeEventListener('focus', remember)
      root.removeEventListener('blur', remember)
      root.removeEventListener('beforeinput', before)
      root.removeEventListener(REFOCUS, back)
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [])

  // Поставить курсор в поле: туда, где он был, иначе в конец
  const comeBack = () => {
    const root = box.current
    if (root === null) return
    root.focus()
    const length = valueOf(root).length
    const at = saved.current ?? { start: length, end: length }
    select(root, Math.min(at.start, length), Math.min(at.end, length))
  }

  useImperativeHandle(ref, () => ({
    focus: comeBack,
    insert: (piece, spaced = false) => {
      const root = box.current
      if (root === null || disabled) return
      const text = valueOf(root)
      const at = selectionIn(root, text.length) ?? saved.current ?? { start: text.length, end: text.length }
      root.focus()
      const before = text.slice(0, at.start)
      const after = text.slice(at.end)
      const padded = !spaced ? piece : (before === '' || /\s$/.test(before) ? '' : ' ') + piece + (/^\s/.test(after) ? '' : ' ')
      put(root, at.start, at.end, padded)
    },
    replace: (start, end, piece) => {
      const root = box.current
      if (root === null || disabled) return
      root.focus()
      put(root, start, end, piece)
    }
  }))

  const input = (evt: FormEvent<HTMLDivElement>) => {
    const root = evt.currentTarget
    const native = evt.nativeEvent as InputEvent
    if (busy.current) return
    if (native.isComposing) {
      report(root)
      return
    }
    const text = valueOf(root)
    const caret = selectionIn(root, text.length)?.end ?? text.length
    if (!canonical(root)) {
      render(root, text)
      select(root, caret)
    } else if (native.inputType === 'historyUndo' || native.inputType === 'historyRedo') {
      // Отмена возвращает и выделение, какое было перед правкой. Перед заменой кода на картинку поле само выделило код:
      // после Ctrl+Z он стоял бы выделенным, и следующая буква его стёрла бы. Курсор — в конец возвращённого
      const selection = getSelection()
      if (selection !== null && !selection.isCollapsed) selection.collapseToEnd()
    } else {
      // Набранное ищется на смайлики, вставленное мышью — целиком, после удаления — нигде (только проверить старые)
      const typed = TYPED.has(native.inputType) ? (native.data ?? '').length : DROPPED.has(native.inputType) ? caret : 0
      later(caret - typed, caret)
    }
    report(root)
  }

  const keyDown = (evt: KeyboardEvent<HTMLDivElement>) => {
    if (onKeyDown !== undefined) onKeyDown(evt)
    if (evt.defaultPrevented || evt.key !== 'Enter' || evt.nativeEvent.isComposing) return
    evt.preventDefault()
    if (!evt.shiftKey) {
      onSubmit()
      return
    }
    // Shift+Enter — новая строка. При white-space: pre-wrap Chromium ставит её текстом «\n»
    document.execCommand('insertLineBreak')
  }

  const paste = (evt: ClipboardEvent<HTMLDivElement>) => {
    if (onPaste !== undefined) onPaste(evt)
    if (evt.defaultPrevented) return
    evt.preventDefault()
    const root = evt.currentTarget
    const piece = evt.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    const text = valueOf(root)
    const at = selectionIn(root, text.length) ?? { start: text.length, end: text.length }
    if (piece !== '' || at.start !== at.end) put(root, at.start, at.end, piece)
  }

  // Копируется текст с кодами смайликов: картинка в буфер попадает своим «:)»
  const copy = (evt: ClipboardEvent<HTMLDivElement>) => {
    const selection = getSelection()
    if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return
    evt.preventDefault()
    evt.clipboardData.setData('text/plain', textOf(selection.getRangeAt(0).cloneContents()))
  }
  const cut = (evt: ClipboardEvent<HTMLDivElement>) => {
    copy(evt)
    if (evt.defaultPrevented) document.execCommand('delete')
  }

  return (
    <div
      ref={box}
      className={className === undefined ? s.root : s.root + ' ' + className}
      contentEditable={!disabled}
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-disabled={disabled}
      aria-placeholder={placeholder}
      aria-label={placeholder}
      data-placeholder={placeholder}
      data-testid={testId}
      spellCheck
      onInput={input}
      onKeyDown={keyDown}
      onPaste={paste}
      onCopy={copy}
      onCut={cut}
    />
  )
}
