// Фон под лентой чата: свой у каждой темы («Как у темы»), один из готовых или своя картинка. Один на все чаты.
// Выбор запоминается на этом устройстве, в хранилище страницы, как тема; в ядро и собеседникам он не уходит.
// Цвета готовых фонов лежат в tokens.css: у каждого светлый и тёмный вид, по теме окна

import { t } from '@/shared/lang'

export type WallpaperId = 'theme' | 'sea' | 'sunset' | 'lavender' | 'mint' | 'night' | 'paws' | 'plain' | 'custom'

export const WALLPAPERS: { id: Exclude<WallpaperId, 'custom'>; title: string }[] = [
  { id: 'theme', title: t('Как у темы') },
  { id: 'sea', title: t('Море') },
  { id: 'sunset', title: t('Закат') },
  { id: 'lavender', title: t('Лаванда') },
  { id: 'mint', title: t('Мята') },
  { id: 'night', title: t('Ночь') },
  { id: 'paws', title: t('Лапки') },
  { id: 'plain', title: t('Без узора') }
]

const KEY = 'kot.wallpaper'
const IMAGE_KEY = 'kot.wallpaper.image'
// До скольких точек по стороне ужимается край картинки, чтобы взять его средний цвет
const SAMPLE = 8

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

// Средний цвет правого края своей картинки: зачем он, сказано в tokens.css. Прозрачных мест в ней нет (shrink.ts)
async function edgeOf(image: string): Promise<string> {
  const img = new Image()
  img.src = image
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SAMPLE
  const context = canvas.getContext('2d')
  if (context === null) return ''
  const strip = Math.max(1, img.naturalWidth / 8)
  context.drawImage(img, img.naturalWidth - strip, 0, strip, img.naturalHeight, 0, 0, SAMPLE, SAMPLE)
  const { data } = context.getImageData(0, 0, SAMPLE, SAMPLE)
  const sum = [0, 0, 0]
  data.forEach((value, i) => {
    if (i % 4 < 3) sum[i % 4]! += value
  })
  return 'rgb(' + sum.map((value) => Math.round(value / (SAMPLE * SAMPLE))).join(' ') + ')'
}

// Фон читают токены и обои (Wallpaper): по признаку data-wallpaper у корня страницы. Своя картинка — переменной
export function applyWallpaper(id: WallpaperId = currentWallpaper()) {
  const root = document.documentElement
  const image = id === 'custom' ? wallpaperImage() : null
  if (id === 'theme' || (id === 'custom' && image === null)) delete root.dataset.wallpaper
  else root.dataset.wallpaper = id
  root.style.removeProperty('--wallpaper-image-edge')
  if (image === null) return void root.style.removeProperty('--wallpaper-image')
  const shown = 'url("' + image + '")'
  root.style.setProperty('--wallpaper-image', shown)
  // Пока цвет считали, могли выбрать другой фон. Картинка не раскодировалась — край останется цвета темы
  edgeOf(image).then(
    (edge) => root.style.getPropertyValue('--wallpaper-image') === shown && root.style.setProperty('--wallpaper-image-edge', edge),
    () => {}
  )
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
    throw new Error(t('Картинка не поместилась в хранилище окна. Выберите картинку поменьше'))
  }
  saveWallpaper('custom')
}
