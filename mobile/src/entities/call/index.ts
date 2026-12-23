// Звонок: его состояние из ядра и что с ним можно сделать. Слова о нём — общие с компьютером, @/widgets/call
export { CallProvider, useCall } from './model/context'
export { type PhoneCall, type Route } from './model/types'
export {
  acceptTalk,
  callAgain,
  chooseRoute,
  declineOffer,
  dismissTalk,
  endTalk,
  flipCamera,
  gatherTalk,
  joinTalk,
  removeMember,
  roomTalk,
  startTalk,
  toggleCamera,
  toggleMute
} from './api/callApi'
