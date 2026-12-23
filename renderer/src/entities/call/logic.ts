// Всё, кроме внешнего вида. Отсюда срез берёт окно для телефона (mobile): внешний вид у него свой, а сам звонок
// там ведёт ядро (phone/calls.js)
export { type CallInfo, type CallMember, type CallProgress, type GoingCall, type Reach, type RoomReach } from './model/types'
export { fetchReach, fetchRoomReach } from './api/callApi'
export { callEnded } from './lib/ended'
