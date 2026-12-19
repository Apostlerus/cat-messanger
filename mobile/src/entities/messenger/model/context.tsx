// Всё, что окно знает о мессенджере в целом: кто я, мои чаты, устройства, сколько их на связи. Читает это то же
// место, что на компьютере (useMessenger), а здесь оно одно на все экраны
import { createContext, useContext, type ReactNode } from 'react'
import { useMessenger } from '@/pages/messenger'

type Messenger = ReturnType<typeof useMessenger>
const Context = createContext<Messenger | null>(null)

export function MessengerProvider({ children }: { children: ReactNode }) {
  return <Context.Provider value={useMessenger()}>{children}</Context.Provider>
}

export function useKot(): Messenger {
  const value = useContext(Context)
  if (value === null) throw new Error('Экран открыт вне MessengerProvider')
  return value
}

// Чат по id; он мог смениться: два чата с одним человеком сошлись в один
export function useChat(id: string) {
  return useKot().chats.find((chat) => chat.id === id || chat.formerly.includes(id)) ?? null
}
