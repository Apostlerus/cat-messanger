import { offerFile } from '@/shared/api'
import { type FileDraft } from '@/entities/message'
import { t } from '@/shared/lang'
import { asInFolder, fileToBase64, isPicture, preparePicture, type PreparedPicture } from '../lib/prepare'
import { useAttachments } from './useAttachments'

// Что выбрано к отправке: подготовленная картинка или файл. id отличает его от соседей в полоске
export type AttachDraft = { id: number } & ({ kind: 'picture'; picture: PreparedPicture } | { kind: 'file'; file: FileDraft })

// Столько вложений уходит за раз. На телефоне столько же
const MOST = 30
// Файл без места на диске (вставлен из буфера) окно читает само: такой берём не больше этого
const MAX_PASTED = 20 * 1024 * 1024

let last = 0

async function readFile(file: File): Promise<FileDraft> {
  const offered = await offerFile(file)
  const mime = file.type
  if (offered !== null) return { name: offered.name, size: offered.size, mime, ticket: offered.ticket, data: null }
  if (file.size === 0) throw new Error(t('Файл пустой'))
  if (file.size > MAX_PASTED) throw new Error(t('Такой большой файл вставить из буфера нельзя: перетащите его из папки или выберите скрепкой'))
  return { name: file.name || t('файл'), size: file.size, mime, ticket: null, data: await fileToBase64(file) }
}

// Картинка сначала готовится: окно узнаёт её размеры и при нужде уменьшает. Картинка, которая не готовится (GIF больше
// 8 МБ, слишком большой снимок, испорченный файл), и любой другой файл уходят файлом
async function prepare(file: File): Promise<AttachDraft> {
  const id = ++last
  const picture = isPicture(file) ? await preparePicture(file).catch(() => null) : null
  return picture !== null ? { id, kind: 'picture', picture } : { id, kind: 'file', file: await readFile(file) }
}

interface Options {
  // Отказ текстом для человека; null снимает прежний
  onError: (message: string | null) => void
  // Выбранное готово и встало над полем ввода
  onReady: () => void
}

// Картинки и файлы, выбранные к отправке: полоска над полем ввода
export function useAttachDraft({ onError, onReady }: Options) {
  const { list, change, waiting, preparing, take, replace, remove, clear } = useAttachments<File, AttachDraft>({ most: MOST, prepare, nameOf: (file) => file.name, onError, onReady })
  return {
    drafts: list,
    setDrafts: change,
    // Сколько ещё готовится и готовится ли что-нибудь: пока да, отправлять рано
    waiting,
    preparing,
    // Приложить выбранное, вставленное или брошенное
    attach: (files: File[]) => {
      onError(null)
      return take(asInFolder(files))
    },
    // Рисунок готов: встаёт на место картинки, на которой рисовали (was), или рядом с остальными
    attachDrawing: (file: File, was: AttachDraft | null) => {
      onError(null)
      return was === null ? take([file], { over: true }) : replace(was, file)
    },
    remove,
    clear
  }
}
