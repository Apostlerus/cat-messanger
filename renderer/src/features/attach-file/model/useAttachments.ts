import { useEffect, useRef, useState } from 'react'
import { t } from '@/shared/lang'

interface Options<S, A> {
  // Столько вложений уходит за раз
  most: number
  // Подготовить выбранное к отправке: уменьшить картинку, узнать размер файла. Отказ — словами для человека
  prepare: (source: S) => Promise<A>
  // Выбранное больше не нужно: не поместилось, его убрали или ушли из чата. Телефон отпускает файл, а окну
  // на компьютере отпускать нечего
  forget?: (one: S | A) => void
  // Как выбранное называется. Телефон узнаёт имя, только подготовив файл, поэтому в отказе его не говорит
  nameOf?: (source: S) => string
  // Отказ словами для человека; null снимает прежний
  onError: (message: string | null) => void
  // Первое из выбранного готово
  onReady?: () => void
}

// Столько имён называется в отказе, остальные — числом
const NAMED = 3

function listed(names: string[]) {
  const some = names.slice(0, NAMED).join(', ')
  return names.length <= NAMED ? some : t('{some} и ещё {more}', { some, more: names.length - NAMED })
}

// Картинки и файлы, выбранные к отправке. Уходят по нажатию «Отправить», каждое своим сообщением, текст поля — подписью
// к первому (useSendMessage). Правила одни для окна и телефона; чем выбранное подготовить и отпустить, знают они сами
export function useAttachments<S, A>(options: Options<S, A>) {
  const now = useRef(options)
  now.current = options
  const { most, onError } = options
  const forget = (one: S | A) => now.current.forget?.(one)

  const [list, setList] = useState<A[]>([])
  // Сколько из выбранного ещё готовится
  const [waiting, setWaiting] = useState(0)
  // Сколько из приложенного сейчас заменяется дорисованным
  const [replacing, setReplacing] = useState(0)
  // То же, но не дожидаясь отрисовки: по этому считается, сколько ещё поместится
  const held = useRef<A[]>([])
  const coming = useRef(0)
  const change = (next: (now: A[]) => A[]) => {
    held.current = next(held.current)
    setList(held.current)
  }
  const expect = (count: number) => {
    coming.current += count
    setWaiting(coming.current)
  }

  // От выбранного отказались или ушли из чата: то, что ещё выбирают и готовят, тоже больше не нужно.
  // begin() запоминает нынешний заход и потом отвечает, продолжается ли он
  const round = useRef(0)
  const begin = () => {
    const mine = round.current
    return () => round.current === mine
  }
  const quit = useRef(() => {})
  quit.current = () => {
    round.current++
    held.current.forEach(forget)
  }
  useEffect(() => () => quit.current(), [])

  // Готовится выбранное по одному и в том порядке, в каком выбрано, даже если следующее выбрали, не дождавшись
  const line = useRef(Promise.resolve())

  // Приложить. Большое фото готовится долго, поэтому каждое встаёт в полоску сразу, как готово, а не когда готовы все.
  // left — сколько лишнего уже осталось за дверью; over — принять и сверх предела: нарисованное терять нельзя
  const take = async (sources: S[], { left = 0, over = false }: { left?: number; over?: boolean } = {}) => {
    const wanted = begin()
    const fits = over ? sources : sources.slice(0, Math.max(0, most - held.current.length - coming.current))
    sources.slice(fits.length).forEach(forget)
    expect(fits.length)
    const refused: { source: S; why: string }[] = []
    let ready = 0
    line.current = line.current.then(async () => {
      for (const source of fits) {
        if (!wanted()) {
          forget(source)
          continue
        }
        try {
          const one = await now.current.prepare(source)
          if (!wanted()) {
            forget(one)
            continue
          }
          change((before) => [...before, one])
          if (ready++ === 0) now.current.onReady?.()
        } catch (err) {
          if (!wanted()) continue
          refused.push({ source, why: (err as Error).message })
        }
        expect(-1)
      }
    })
    await line.current
    if (!wanted()) return

    const words: string[] = []
    if (refused.length > 0) {
      const { nameOf } = now.current
      const reasons = [...new Set(refused.map(({ why }) => why))]
      if (sources.length === 1) words.push(reasons[0])
      else if (nameOf === undefined) words.push(t('Приложено не всё: {refusals}.', { refusals: reasons.join('; ') }))
      else words.push(t('Не приложено: {names}. {reasons}.', { names: listed(refused.map(({ source }) => nameOf(source))), reasons: reasons.join('. ') }))
    }
    if (left > 0 || fits.length < sources.length) words.push(t('За раз уходит не больше {most} вложений, лишние не приложены.', { most }))
    if (words.length > 0) onError(words.join(' '))
  }

  // Поставить новое на место приложенного: его дорисовали. Прежнее остаётся на виду, пока новое готовится
  const replace = async (was: A, source: S) => {
    const wanted = begin()
    setReplacing((count) => count + 1)
    try {
      const one = await now.current.prepare(source)
      if (!wanted()) return forget(one)
      change((before) => (before.includes(was) ? before.map((old) => (old === was ? one : old)) : [...before, one]))
      forget(was)
      now.current.onReady?.()
    } catch (err) {
      if (wanted()) onError((err as Error).message)
    } finally {
      setReplacing((count) => count - 1)
    }
  }

  return {
    // Готово к отправке, по порядку
    list,
    change,
    waiting,
    // Что-то ещё готовится: отправлять рано
    preparing: waiting > 0 || replacing > 0,
    begin,
    take,
    replace,
    // Убрать одно или всё
    remove: (one: A) => {
      forget(one)
      change((before) => before.filter((other) => other !== one))
    },
    clear: () => {
      quit.current()
      change(() => [])
      expect(-coming.current)
    }
  }
}
