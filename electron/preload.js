// Единственная связь окна с главным процессом. У страницы есть эти функции и больше ничего.
// Страница работает с ограничениями обычного браузера: ни диска, ни сети, ни Node у неё нет.
const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('bridge', {
  // Имя экземпляра и версия приложения
  info: () => ipcRenderer.invoke('info'),
  // Первый запуск: есть ли на устройстве личность и как её завести.
  // action: state, passcode, create, pair, finish, cancel. Возвращает { ok: true, result } или { ok: false, error }
  setup: (action, payload) => ipcRenderer.invoke('setup', action, payload),
  // Код-пароль и блокировка. action: state, set, change, remove, autolock, lock, unlock, erase. Ответ такой же
  lock: (action, payload) => ipcRenderer.invoke('lock', action, payload),
  // Пароли чата «Сохранённые». action: state, open, read, copy. Ответ такой же
  secret: (action, payload) => ipcRenderer.invoke('secret', action, payload),
  // Обновление приложения. action: state, restart. Ответ такой же
  update: (action) => ipcRenderer.invoke('update', action),
  // Язык: на каком говорит Kot сейчас и что выбрал человек. Окно спрашивает его до первой надписи
  language: ipcRenderer.sendSync('language'),
  // choice: system, ru, en. Ответ такой же; если язык стал другим, страница загрузится заново
  chooseLanguage: (choice) => ipcRenderer.invoke('language', choice),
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
  unread: (count, quiet) => ipcRenderer.send('unread', count, quiet === true),
  // Показ экрана в звонке. action: sources, choose. Ответ такой же
  screen: (action, payload) => ipcRenderer.invoke('screen', action, payload),
  // Файлы сообщений. action: save, open, show; у картинок — savePicture, copyPicture. Ответ такой же
  files: (action, payload) => ipcRenderer.invoke('files', action, payload),
  // Ссылки в сообщениях. action: open — открыть в браузере, preview — что на странице. Ответ такой же
  links: (action, payload) => ipcRenderer.invoke('links', action, payload),
  // Уведомления системы о сообщениях. action: state, set. Ответ такой же
  notices: (action, payload) => ipcRenderer.invoke('notices', action, payload),
  // Файл, который человек выбрал или бросил на окно. Путь к нему знает только этот файл и главный процесс:
  // окно получает ярлык { ticket, name, size }. result null — у файла нет места на диске (его вставили из буфера)
  offerFile: (file) => {
    let where = ''
    try {
      where = webUtils.getPathForFile(file)
    } catch {
      where = ''
    }
    if (!where) return Promise.resolve({ ok: true, result: null })
    return ipcRenderer.invoke('files-offer', where)
  }
})
