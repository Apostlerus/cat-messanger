import { createContext } from 'react'

// Стоит ли пункт в меню у места нажатия (ContextMenu): там по пунктам ходят стрелками, и для чтения с экрана это
// пункты меню, а не кнопки
export const InMenu = createContext(false)
