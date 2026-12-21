// Рисунки стикеров и реакций: имя файла -> адрес картинки. Адреса даёт сборка окна, Vite
export const STICKER_FILES = import.meta.glob<string>('./stickers/*.{svg,webp}', { eager: true, query: '?url', import: 'default' })
export const REACTION_FILES = import.meta.glob<string>('./reactions/*.svg', { eager: true, query: '?url', import: 'default' })
