// Всё, кроме внешнего вида. Отсюда срез берёт окно для телефона (mobile): внешний вид у него свой
export { type ChatInfo, type ChatState, type GroupInfo, type GroupInvite, type GroupPerson, type NotifyLevel, type PeerProfile, type Person, type ReachState } from './model/types'
export { useReach } from './model/useReach'
export { changeChatKey, createChat, fetchChats, fetchInvite, joinChat, markChatRead, pinChat, renameContact, setChatNotify } from './api/chatApi'
export {
  answerInvite,
  cancelInvite,
  createGroup,
  eraseGroup,
  fetchCandidates,
  GROUP_LIMIT,
  handGroup,
  helpInGroup,
  inviteToGroup,
  leaveGroup,
  stayInGroup,
  removeFromGroup,
  renameGroup,
  takeOverGroup
} from './api/groupApi'
export { chatName, chatTitle, twinFinder } from './lib/name'
export { eventText, membersOf, personName, personOf } from './lib/person'
export { personPresence, presenceText, STATE_TITLES } from './lib/presence'
export { chatKeyState, chatStatus } from './lib/summary'
export { useKeyNotice } from './lib/keyNotice'
export { NOTIFY_HINT, notifyLevel, notifyOptions, notifyTitle, type NotifyOption } from './lib/notify'
export { isGroup, isSaved, SAVED_HINT, SAVED_TITLE } from './lib/saved'
export { canCallIn, canEraseIn, canWriteIn, chatKnown } from './lib/abilities'
export { addressesOf, candidatesOf, NOBODY_TO_INVITE, presentIn, REACH_TEXTS } from './lib/reach'
export {
  BUILT_IN_TABS,
  chatFresh,
  chatsInTab,
  emptyTabText,
  inTabByFlag,
  inTabByHand,
  leaveTab,
  MAX_TAB_NAME,
  MAX_TABS,
  moveTab,
  TAB_ALL,
  tabRow,
  tabUnread,
  type TabEntry,
  type TabParting
} from './lib/tabs'
export { type CustomTab, type TabDraft, type TabLayout } from './model/tabs'
export { arrangeTabs, fetchTabs, removeTab, saveTab } from './api/tabApi'
export { chatPreview, chatWhen, unreadLabel } from './lib/summary'
