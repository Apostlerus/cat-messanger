import { type TodoCard } from '@/entities/message'

// Сколько дел в списке сделано: число и строка под списком
export function describeTodo({ items }: TodoCard) {
  const done = items.filter((item) => item.done).length
  return { done, text: done === items.length ? 'Всё сделано' : 'Сделано ' + done + ' из ' + items.length }
}
