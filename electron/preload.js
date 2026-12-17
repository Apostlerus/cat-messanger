// Единственная связь окна с главным процессом. У страницы есть эти функции и больше ничего.
// Страница работает с ограничениями обычного браузера: ни диска, ни сети, ни Node у неё нет.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('bridge', {
  // Имя экземпляра и версия приложения
  info: () => ipcRenderer.invoke('info'),
  // Первый запуск: есть ли на устройстве личность и как её завести.
  // action: state, create, pair, finish, cancel. Возвращает { ok: true, result } или { ok: false, error }
  setup: (action, payload) => ipcRenderer.invoke('setup', action, payload),
  // Код-пароль и блокировка. action: state, set, change, remove, autolock, lock, unlock, erase. Ответ такой же
  lock: (action, payload) => ipcRenderer.invoke('lock', action, payload),
  // Обновление приложения. action: state, restart. Ответ такой же
  update: (action) => ipcRenderer.invoke('update', action),
  // Запрос к ядру. Возвращает { ok: true, result } или { ok: false, error }
  request: (method, params) => ipcRenderer.invoke('rpc', method, params),
  // Подписка на события ядра. Возвращает функцию, которая отменяет подписку
  onEvent: (listener) => {
    const wrap = (evt, message) => listener(message)
    ipcRenderer.on('event', wrap)
    return () => ipcRenderer.removeListener('event', wrap)
  },
  copy: (text) => ipcRenderer.invoke('copy', text),
  // Сколько непрочитанных во всех чатах: от этого зависит значок в трее
  unread: (count) => ipcRenderer.send('unread', count),
  // Показ экрана в звонке. action: sources, choose. Ответ такой же
  screen: (action, payload) => ipcRenderer.invoke('screen', action, payload)
})
