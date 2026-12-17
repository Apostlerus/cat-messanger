import { request } from '@/shared/api'
import { type TabDraft, type TabLayout } from '../model/tabs'

// Свои вкладки над списком чатов. Всё, что здесь меняется, дойдёт до всех своих устройств
export const fetchTabs = () => request<TabLayout>('tabs.list')

// Новая вкладка (id: null) или правка своей. Возвращает id
export const saveTab = (tab: TabDraft) => request<string>('tabs.save', { tab })

// Удалить свою вкладку. Чаты из неё никуда не деваются
export const removeTab = (id: string) => request<null>('tabs.remove', { id })

// Порядок всех вкладок, кроме «Все», и какие из готовых спрятаны
export const arrangeTabs = (order: string[], hidden: string[]) => request<null>('tabs.arrange', { order, hidden })
