// Что известно о новой версии приложения
export interface UpdateInfo {
  // none — новее ничего нет; loading — скачивается; ready — скачана, встанет при перезапуске;
  // manual — сама не встанет, нужна полная сборка; blocked — в папку программы нельзя писать
  state: 'none' | 'loading' | 'ready' | 'manual' | 'blocked'
  // null, когда новее ничего нет
  version: string | null
  // Что нового, словами того, кто выпустил; может быть пустой строкой
  notes: string
}
