// Свои вкладки над списком чатов (core/tabs.js). Одинаковы на всех своих устройствах, собеседники их не видят

export interface CustomTab {
  // t и 16 знаков hex
  id: string
  name: string
  // Чаты, отмеченные вручную: их имена (ChatInfo.key)
  chats: string[]
  // Галочки: все чаты на двоих, все группы, только чаты с новым
  personal: boolean
  groups: boolean
  unread: boolean
}

// Что ядро говорит о вкладках: свои, их порядок вместе с готовыми и какие готовые спрятаны.
// «Все» всегда первая и в order не входит
export interface TabLayout {
  tabs: CustomTab[]
  order: string[]
  hidden: string[]
}

// Вкладка без id — новая
export type TabDraft = Omit<CustomTab, 'id'> & { id: string | null }
