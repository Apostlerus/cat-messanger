import { t } from '@/shared/lang'

// Полоса над лентой: сколько сообщений звали человека, пока чат был закрыт
export const missedText = (count: number) => (count === 1 ? t('Вас здесь звали') : t('Вас здесь звали, сообщений: {count}', { count }))
