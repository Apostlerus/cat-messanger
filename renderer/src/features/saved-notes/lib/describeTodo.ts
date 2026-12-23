import { type TodoCard } from '@/entities/message'
import { t } from '@/shared/lang'

// Сколько дел в списке сделано: число и строка под списком
export function describeTodo({ items }: TodoCard) {
  const done = items.filter((item) => item.done).length
  return { done, text: done === items.length ? t('Всё сделано') : t('Сделано {done} из {count}', { done, count: items.length }) }
}
