// «Пригласить в Kot»: одно приглашение на всех, и чат только с согласия (core/guests.js)

// Кто просит начать чат по нашему приглашению. Имя гость выбрал сам, пусто — не назвался
export interface Guest {
  address: string
  name: string
  at: number
}

// Кого о чате попросили мы. told — просьба до него дошла; что ответили, ядро не говорит
export interface Ask {
  address: string
  at: number
  told: boolean
}

export interface GuestsState {
  // Включённое приглашение; null — его нет
  invite: string | null
  guests: Guest[]
  asks: Ask[]
}
