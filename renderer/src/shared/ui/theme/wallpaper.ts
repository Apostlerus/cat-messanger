// Фон под лентой чата: свой у каждой темы («Как у темы»), один из готовых или своя картинка. Один на все чаты.
// Выбор запоминается на этом устройстве, в хранилище страницы, как тема; в ядро и собеседникам он не уходит.
// Цвета готовых фонов лежат в tokens.css: у каждого светлый и тёмный вид, по теме окна

export type WallpaperId = 'theme' | 'sea' | 'sunset' | 'lavender' | 'mint' | 'night' | 'paws' | 'plain' | 'custom'

export const WALLPAPERS: { id: Exclude<WallpaperId, 'custom'>; title: string }[] = [
  { id: 'theme', title: 'Как у темы' },
  { id: 'sea', title: 'Море' },
  { id: 'sunset', title: 'Закат' },
  { id: 'lavender', title: 'Лаванда' },
  { id: 'mint', title: 'Мята' },
  { id: 'night', title: 'Ночь' },
  { id: 'paws', title: 'Лапки' },
  { id: 'plain', title: 'Без узора' }
]

const KEY = 'kot.wallpaper'
const IMAGE_KEY = 'kot.wallpaper.image'

const known = (value: unknown): value is WallpaperId => value === 'custom' || WALLPAPERS.some(({ id }) => id === value)

// Своя картинка: строка data:… Её ужимает тот, кто кладёт, — хранилище страницы маленькое
export function wallpaperImage(): string | null {
  try {
    return localStorage.getItem(IMAGE_KEY)
  } catch {
    return null
  }
}

export function currentWallpaper(): WallpaperId {
  try {
    const value = localStorage.getItem(KEY)
    if (value === 'custom' && wallpaperImage() === null) return 'theme'
    return known(value) ? value : 'theme'
  } catch {
    return 'theme'
  }
}

// Фон читают токены и обои (Wallpaper): по признаку data-wallpaper у корня страницы. Своя картинка — переменной
export function applyWallpaper(id: WallpaperId = currentWallpaper()) {
  const root = document.documentElement
  const image = id === 'custom' ? wallpaperImage() : null
  if (id === 'theme' || (id === 'custom' && image === null)) delete root.dataset.wallpaper
  else root.dataset.wallpaper = id
  if (image === null) root.style.removeProperty('--wallpaper-image')
  else root.style.setProperty('--wallpaper-image', 'url("' + image + '")')
}

export function saveWallpaper(id: WallpaperId) {
  try {
    if (id === 'theme') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, id)
  } catch {
    // Хранилище недоступно: фон продержится до закрытия окна
  }
  applyWallpaper(id)
}

// Кладёт свою картинку и ставит её фоном. Не влезла в хранилище — ошибка, прежний фон остаётся
export function saveWallpaperImage(image: string) {
  try {
    localStorage.setItem(IMAGE_KEY, image)
  } catch {
    throw new Error('Картинка не поместилась в хранилище окна. Выберите картинку поменьше')
  }
  saveWallpaper('custom')
}
