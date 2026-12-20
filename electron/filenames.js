// Имена файлов из сообщений на диске: какими их записать и какие нельзя открывать. Имя придумал отправитель, и ему
// не доверяем. Нужно и компьютеру (electron/files.js), и телефону (phone/files.js), поэтому здесь нет ничего от Electron.

// Расширение файла картинки по её виду. Других картинок в чатах не бывает (IMAGE_TYPES в core/chat.js)
const PICTURE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif' }

// Что система запускает, а не открывает. Список с запасом и общий для Windows и Linux: лишнее просто откроется через папку
const RUNNABLE = new Set(
  (
    'exe com scr pif bat cmd btm msi msp mst msc cpl ps1 ps1xml ps2 psc1 psd1 psm1 vbs vbe js jse wsf wsh ws hta jar lnk url ' +
    'reg inf scf appref-ms application gadget vb sct shs diagcab msix msixbundle appx appxbundle chm dll sys drv ocx xll ' +
    'sh bash zsh fish csh ksh run desktop appimage deb rpm snap flatpak flatpakref py pyw pyz pl rb'
  ).split(' ')
)

// Расширение маленькими буквами, без точки: «Отчёт.PDF» — «pdf»
function extension(name) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

const runnable = (name) => RUNNABLE.has(extension(name))

// Имя, под которым файл ляжет на диск: без знаков, запрещённых в Windows, и не из зарезервированных
function diskName(name) {
  let clean = String(name || 'файл')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/, '')
  if (clean === '') clean = 'файл'
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(clean)) clean = '_' + clean
  return clean
}

module.exports = { PICTURE_EXT, extension, runnable, diskName }
