// Имена файлов из сообщений на диске: какими их записать и какие нельзя открывать. Имя придумал отправитель, и ему
// не доверяем. Нужно и компьютеру (electron/files.js), и телефону (phone/files.js), поэтому здесь нет ничего от Electron.

// Расширение файла картинки по её виду. Других картинок в чатах не бывает (IMAGE_TYPES в core/chat.js)
const { t } = require('../core/lang')

const PICTURE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif' }

// Что Kot открывает сам: текст, документы, картинки, звук, видео, архивы, чертежи. Остальное он только показывает
// в папке. До 0.24.2 было наоборот, список того, чего не открывать, — но всех видов файлов, которые система
// запускает, не перечислить: у Windows их сотни, и программы добавляют свои. Здесь нет и того, что открывается,
// но умеет больше, чем показать: документов с макросами (docm, xlsm), страниц (html, svg), образов дисков (iso)
const OPENABLE = new Set(
  (
    'txt md log csv tsv pdf djvu epub fb2 mobi azw3 rtf doc docx odt xls xlsx ods ppt pptx odp pages numbers key ' +
    'jpg jpeg jfif png gif webp bmp tif tiff heic heif avif ico psd ai cdr raw cr2 cr3 nef arw dng fig sketch xd ' +
    'mp3 m4a aac ogg oga opus wav flac wma aiff mid midi amr mp4 m4v mov avi mkv webm wmv flv mpg mpeg 3gp ts srt ass vtt ' +
    'zip rar 7z tar gz bz2 xz dwg dxf stl obj step stp 3mf json xml yaml yml ttf otf'
  ).split(' ')
)

// Расширение маленькими буквами, без точки: «Отчёт.PDF» — «pdf». Имя из одного расширения («.cmd») — это тоже
// расширение: Windows такой файл запускает
function extension(name) {
  const dot = name.lastIndexOf('.')
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase()
}

const openable = (name) => OPENABLE.has(extension(name))

// Имя, под которым файл ляжет на диск: без знаков, запрещённых в Windows, и не из зарезервированных
function diskName(name) {
  let clean = String(name || t('файл'))
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/, '')
  if (clean === '') clean = t('файл')
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(clean)) clean = '_' + clean
  return clean
}

module.exports = { PICTURE_EXT, extension, openable, diskName }
