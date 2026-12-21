// Всё, кроме внешнего вида. Отсюда срез берёт окно для телефона (mobile): внешний вид у него свой
export { type Ask, type Guest, type GuestsState } from './model/types'
export { useGuests } from './model/useGuests'
export { acceptGuest, cancelAsk, declineGuest, fetchGuests, makeKotInvite, stopKotInvite } from './api/guestApi'
export { askNote, guestName, guestNote, inviteMessage } from './lib/text'
