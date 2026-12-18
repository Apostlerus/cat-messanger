// Что известно о новой версии приложения
export interface UpdateInfo {
  // none — новее ничего нет; loading — скачивается; ready — скачана, встанет при перезапуске;
  // manual — сама не встанет, нужна полная сборка; blocked — в папку программы нельзя писать;
  // skipped — человек её пропустил: не встанет, о ней не напоминаем
  state: 'none' | 'loading' | 'ready' | 'manual' | 'blocked' | 'skipped'
  // null, когда новее ничего нет
  version: string | null
  // Что нового, словами того, кто выпустил; может быть пустой строкой
  notes: string
  // Версия уже работает, а ждёт только новый Electron — программа, в которой открыто окно Kot
  shell: boolean
  // Сколько байтов Electron скачано и сколько всего. total 0 — скачивается один код Kot, он маленький
  done: number
  total: number
}
