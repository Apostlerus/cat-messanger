// Значки: простые линии в квадрате 24×24, цвет берут у текста вокруг.
// Нарисованы здесь же, из сети и из чужих наборов ничего не берётся.
// Чтобы сменить набор, достаточно заменить рисунки в этом файле: имена значков остаются
import { type ReactNode } from 'react'
import s from './icons.module.css'

function Icon({ children, size = 24, filled = false }: { children: ReactNode; size?: number; filled?: boolean }) {
  return (
    <svg
      className={s.icon}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

type Props = { size?: number }

export const MenuIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Icon>
)

// Вернуться на прежний экран: на компьютере такой кнопки нет, значок для телефона (mobile)
export const BackIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M19 12H5.5M11.5 5.5L5 12l6.5 6.5" />
  </Icon>
)

export const SearchIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </Icon>
)

export const CloseIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
)

// Скрепка: приложить картинку
export const AttachIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M20.5 11.5l-8.6 8.6a5.4 5.4 0 0 1-7.6-7.6l9-9a3.6 3.6 0 0 1 5.1 5.1l-8.9 8.9a1.8 1.8 0 0 1-2.6-2.6l8.2-8.2" />
  </Icon>
)

export const SmileIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8.3 14.2c1 1.4 2.3 2.1 3.7 2.1s2.7-.7 3.7-2.1" />
    <path d="M9 9.6v.6M15 9.6v.6" />
  </Icon>
)

// Вместо панели смайликов снова клавиатура: на компьютере она всегда под рукой, значок для телефона (mobile)
export const KeyboardIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="2.5" y="5.5" width="19" height="13" rx="2.5" />
    <path d="M6.4 9.4v.4M10.1 9.4v.4M13.9 9.4v.4M17.6 9.4v.4M8.3 14.4h7.4" />
  </Icon>
)

// Стереть знак перед курсором: тоже для телефона
export const BackspaceIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M8.9 5.5h10.3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8.9a2 2 0 0 1-1.5-.7l-4.2-4.9a1.4 1.4 0 0 1 0-1.8l4.2-4.9a2 2 0 0 1 1.5-.7Z" />
    <path d="M11.4 9.6l4.8 4.8M16.2 9.6l-4.8 4.8" />
  </Icon>
)

// Бумажный самолётик: отправить
export const SendIcon = ({ size }: Props) => (
  <Icon size={size} filled>
    <path d="M3.6 20.3l17.2-7.4a1 1 0 0 0 0-1.8L3.6 3.7a.8.8 0 0 0-1.1.9L4.3 11l9.7 1-9.7 1-1.8 6.4a.8.8 0 0 0 1.1.9z" />
  </Icon>
)

// Одна галочка: сообщение записано. Две: порядок закреплён большинством устройств чата
export const CheckIcon = ({ size = 16 }: Props) => (
  <svg className={s.icon} width={size} height={size} viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 8.5l3.5 3.5L15.5 4" />
  </svg>
)

export const DoubleCheckIcon = ({ size = 16 }: Props) => (
  <svg className={s.icon} width={size} height={size} viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M1.5 8.5L5 12l7-8" />
    <path d="M9.5 10.5L11 12l7.5-8" />
  </svg>
)

// Лист с карандашом: новый чат
export const NewChatIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M12 5H6.5A2.5 2.5 0 0 0 4 7.5v10A2.5 2.5 0 0 0 6.5 20h10a2.5 2.5 0 0 0 2.5-2.5V12" />
    <path d="M17.6 3.9a1.8 1.8 0 0 1 2.5 2.5L12.5 14l-3.3.8.8-3.3z" />
  </Icon>
)

// Ключ: войти по приглашению
export const InviteIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="8" cy="15" r="4" />
    <path d="M11 12l8.5-8.5M16.5 6.5l2.5 2.5M14 9l2 2" />
  </Icon>
)

// Замок: код-пароль и блокировка
export const LockIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8 10.5V7.6a4 4 0 0 1 8 0v2.9M12 14.4v2.2" />
  </Icon>
)

export const PersonIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="12" cy="8" r="3.8" />
    <path d="M4.5 20c.8-3.6 3.7-5.6 7.5-5.6s6.7 2 7.5 5.6" />
  </Icon>
)

// Экран и телефон: мои устройства
export const DevicesIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M13 16H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2V8" />
    <path d="M7 19.5h5" />
    <rect x="15" y="10.5" width="6" height="10" rx="1.5" />
  </Icon>
)

export const MoonIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z" />
  </Icon>
)

// Палитра: пункт «Тема»
export const PaletteIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.3 0 1.9-.8 1.9-1.7 0-1.1-.9-1.5-.9-2.5 0-1 .8-1.7 1.8-1.7h2c2.1 0 3.7-1.6 3.7-3.8C20.5 6.9 16.7 3.5 12 3.5z" />
    <circle cx="7.8" cy="11" r="1.1" />
    <circle cx="10.5" cy="7.3" r="1.1" />
    <circle cx="15" cy="7.6" r="1.1" />
  </Icon>
)

export const InfoIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.6v.3" />
  </Icon>
)

export const PencilIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M16.5 4.3a2 2 0 0 1 3.2 3.2L8.5 18.7 4.5 19.5l.8-4z" />
  </Icon>
)

// Трубка: позвонить, ответить
const HANDSET =
  'M6.2 3.8h2.6l1.6 4.4-2 1.6a12.5 12.5 0 0 0 5.8 5.8l1.6-2 4.4 1.6v2.6a2 2 0 0 1-2.2 2A16.4 16.4 0 0 1 4.2 6a2 2 0 0 1 2-2.2z'

export const PhoneIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d={HANDSET} />
  </Icon>
)

// Та же трубка, положенная: завершить, отклонить
export const HangUpIcon = ({ size }: Props) => (
  <Icon size={size} filled>
    <path d={HANDSET} transform="rotate(135 12 12)" />
  </Icon>
)

export const MicIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="9" y="3.2" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.8" />
  </Icon>
)

// Микрофон перечёркнут: собеседник вас не слышит
export const MicOffIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M15 10.5V6.2a3 3 0 0 0-5.8-1M9 9.5v1.7a3 3 0 0 0 4.6 2.5" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 10.3 5.3M18.5 11.5a6.5 6.5 0 0 1-.6 2.7M12 18v2.8" />
    <path d="M4 4l16 16" />
  </Icon>
)

// Наушники: звук звонка идёт в них. Как и поворот камеры, значок для телефона (mobile)
export const HeadphonesIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4.5 14.5V12a7.5 7.5 0 0 1 15 0v2.5" />
    <rect x="3.5" y="13.5" width="4.2" height="6.2" rx="1.8" />
    <rect x="16.3" y="13.5" width="4.2" height="6.2" rx="1.8" />
  </Icon>
)

// Повернуть камеру: другая сторона телефона
export const FlipIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4.5 11a7.6 7.6 0 0 1 13.6-3.6M19.5 13a7.6 7.6 0 0 1-13.6 3.6" />
    <path d="M18.6 3.6v4.2h-4.2M5.4 20.4v-4.2h4.2" />
  </Icon>
)

export const CameraIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="6.5" width="12.5" height="11" rx="2.5" />
    <path d="M15.5 10.8l5-3v8.4l-5-3" />
  </Icon>
)

// Камера перечёркнута: собеседник вас не видит
export const CameraOffIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9.5 6.5H13a2.5 2.5 0 0 1 2.5 2.5v3.3M15.5 10.8l5-3v8.4l-2-1.2" />
    <path d="M15.3 16.1a2.5 2.5 0 0 1-2.3 1.4H5.5A2.5 2.5 0 0 1 3 15V9a2.5 2.5 0 0 1 2.2-2.5" />
    <path d="M4 4l16 16" />
  </Icon>
)

// Во всё место переписки
export const ExpandIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5L13.5 10.5M4.5 19.5l6-6" />
  </Icon>
)

// Обратно в плашку
export const CollapseIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M19 10.5h-5.5V5M5 13.5h5.5V19M13.5 10.5L20 4M10.5 13.5L4 20" />
  </Icon>
)

// Ползунки: выбор микрофона и камеры
export const SettingsIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 8h8.5M17.5 8H20M4 16h2.5M11.5 16H20" />
    <circle cx="15" cy="8" r="2.5" />
    <circle cx="9" cy="16" r="2.5" />
  </Icon>
)

// Шестерёнка: настройки Kot на телефоне. Там у кнопки нет надписи, а ползунки рядом с лупой читаются как фильтр поиска
export const GearIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9.75 5.48L10.21 2.77A9.4 9.4 0 0 1 13.79 2.77L14.25 5.48A6.9 6.9 0 0 1 16.53 6.79L19.09 5.83A9.4 9.4 0 0 1 20.89 8.94L18.77 10.68A6.9 6.9 0 0 1 18.77 13.32L20.89 15.06A9.4 9.4 0 0 1 19.09 18.17L16.53 17.21A6.9 6.9 0 0 1 14.25 18.52L13.79 21.23A9.4 9.4 0 0 1 10.21 21.23L9.75 18.52A6.9 6.9 0 0 1 7.47 17.21L4.91 18.17A9.4 9.4 0 0 1 3.11 15.06L5.23 13.32A6.9 6.9 0 0 1 5.23 10.68L3.11 8.94A9.4 9.4 0 0 1 4.91 5.83L7.47 6.79A6.9 6.9 0 0 1 9.75 5.48z" />
    <circle cx="12" cy="12" r="2.9" />
  </Icon>
)

// Несколько человек: групповой звонок
export const GroupIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="9" cy="8.5" r="3.3" />
    <path d="M3 19c.3-3.4 2.7-5.3 6-5.3s5.7 1.9 6 5.3" />
    <path d="M15.4 5.6a3.1 3.1 0 0 1 0 5.8M17.6 14.3c2 .7 3.2 2.3 3.4 4.7" />
  </Icon>
)

// Человек с плюсом: позвать ещё кого-то
export const AddPersonIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="10" cy="8.5" r="3.5" />
    <path d="M3.5 19.5c.3-3.7 2.9-5.7 6.5-5.7 1.2 0 2.3.2 3.2.7" />
    <path d="M18 13.5v6M15 16.5h6" />
  </Icon>
)

// Монитор со стрелкой вверх: показать собеседнику свой экран
export const ScreenShareIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="4.5" width="18" height="12" rx="2" />
    <path d="M9 20h6M12 16.5V20M12 13.5V8M9.5 10.3L12 7.8l2.5 2.5" />
  </Icon>
)

// Монитор с крестом: перестать показывать экран
export const ScreenStopIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="4.5" width="18" height="12" rx="2" />
    <path d="M9 20h6M12 16.5V20M9.8 8.3l4.4 4.4M14.2 8.3l-4.4 4.4" />
  </Icon>
)

// Уголки наружу: на весь монитор
export const FullscreenIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </Icon>
)

// Уголки внутрь: обратно в окно
export const FullscreenExitIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />
  </Icon>
)

// Стрелка назад и вниз: ответить на сообщение
export const ReplyIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9.5 6.5 4.5 11.5l5 5" />
    <path d="M4.5 11.5h9a6 6 0 0 1 6 6v1" />
  </Icon>
)

// Два листка: скопировать
export const CopyIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
  </Icon>
)

// Корзина: удалить
export const TrashIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4.5 6.5h15M9.5 6.5v-2h5v2" />
    <path d="M6.5 6.5l1 13h9l1-13" />
    <path d="M10.3 10.5v5.5M13.7 10.5v5.5" />
  </Icon>
)

// Динамик со звуком: звуки и громкость
export const SoundIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Icon>
)

// Колокольчик перечёркнутый: уведомлений нет
export const BellOffIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z" />
    <path d="M10.3 20.5a2 2 0 0 0 3.4 0M12 5.5V3.8M4 4l16 16" />
  </Icon>
)

// Треугольник: послушать
export const PlayIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M8 5.5v13l10.5-6.5z" />
  </Icon>
)

// Квадрат: остановить
export const StopIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />
  </Icon>
)

// Картинка с горами: фон, своя картинка
export const ImageIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4" />
  </Icon>
)

// Фотоаппарат: снять и отправить. На компьютере такой кнопки нет, значок для телефона (mobile)
export const PhotoIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M8.5 6.5l1.2-2h4.6l1.2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" />
    <circle cx="12" cy="13" r="3.4" />
  </Icon>
)

// Три точки, соединённые линиями: отдать другой программе. Тоже только для телефона
export const ShareIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="17.5" cy="5.5" r="2.5" />
    <circle cx="6.5" cy="12" r="2.5" />
    <circle cx="17.5" cy="18.5" r="2.5" />
    <path d="M8.7 10.7l6.6-3.9M8.7 13.3l6.6 3.9" />
  </Icon>
)

// QR-код: три угловых квадрата и точки
export const QrIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="4" y="4" width="6" height="6" rx="1" />
    <rect x="14" y="4" width="6" height="6" rx="1" />
    <rect x="4" y="14" width="6" height="6" rx="1" />
    <path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 19.5h1M19.5 14v1" />
  </Icon>
)

// Две черты: пауза
export const PauseIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9 6v12M15 6v12" />
  </Icon>
)

// Лист с загнутым углом: файл
export const FileIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z" />
    <path d="M14 3.5V8h4.5" />
  </Icon>
)

// Стрелка вниз в лоток: скачать
export const DownloadIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />
  </Icon>
)

// Папка: показать в папке
export const FolderIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
  </Icon>
)

// Кисть: нарисовать
export const BrushIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M19.8 4.2l-8.4 8.4" />
    <path d="M11.4 12.6c-1.3-1.3-3.4-1.2-4.5.2-.9 1.1-.7 2.4-1.3 3.5-.5.9-1.4 1.4-2.2 1.6 1.4 1.7 4 2.2 6 1.2 2.4-1.2 3.4-4.1 2-6.5z" />
  </Icon>
)

// Ластик: стереть нарисованное
export const EraserIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4.7 14.4l8.7-8.7a1.8 1.8 0 0 1 2.5 0l3.4 3.4a1.8 1.8 0 0 1 0 2.5l-7.6 7.6H8.6l-3.9-3.9a.9.9 0 0 1 0-1.3z" />
    <path d="M9.1 10l5.9 5.9M12.4 19.2h7.1" />
  </Icon>
)

// Залить: лист целиком выбранным цветом
export const FillIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4.9 11.6l6.4-6.4 7 7-6.4 6.4a1.4 1.4 0 0 1-2 0l-5-5a1.4 1.4 0 0 1 0-2z" />
    <path d="M8.3 3.8l3 3M4.6 12.4h13.4" />
    <path d="M20.3 15.6c.8 1.1 1.2 1.9 1.2 2.6a1.2 1.2 0 0 1-2.4 0c0-.7.4-1.5 1.2-2.6z" />
  </Icon>
)

// Стрелка назад: отменить
export const UndoIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M8.5 6.5l-4 4 4 4" />
    <path d="M4.5 10.5H14a5 5 0 0 1 0 10h-3" />
  </Icon>
)

// Стрелка вперёд: вернуть отменённое
export const RedoIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M15.5 6.5l4 4-4 4" />
    <path d="M19.5 10.5H10a5 5 0 0 0 0 10h3" />
  </Icon>
)

// Конверт: пришло новое. Залитый, клапан прорезан — так он читается и в 12 точках
export const MailIcon = ({ size }: Props) => (
  <Icon size={size} filled>
    <path fillRule="evenodd" d="M3.5 5h17A1.5 1.5 0 0 1 22 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 17.5v-11A1.5 1.5 0 0 1 3.5 5Zm.6 2.2v2.1L12 14.6l7.9-5.3V7.2L12 12.5Z" />
  </Icon>
)

// Булавка: закрепить чат сверху списка
export const PinIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9 4h6M10 4.5l-.5 5L6.5 13h11l-3-3.5-.5-5" />
    <path d="M12 13v7" />
  </Icon>
)

// Булавка перечёркнутая: открепить
export const UnpinIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9 4h6M10 4.5l-.5 5L6.5 13h11l-3-3.5-.5-5" />
    <path d="M12 13v7M4 4l16 16" />
  </Icon>
)

// Дверь и стрелка наружу: выйти из группы
export const LeaveIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M13.5 4.5h-7v15h7" />
    <path d="M10.5 12h10M17.5 9l3 3-3 3" />
  </Icon>
)

// Галочка вверх: к более раннему найденному
export const ChevronUpIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M6.5 14.5l5.5-5.5 5.5 5.5" />
  </Icon>
)

// Галочка вниз: к более позднему найденному
export const ChevronDownIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M6.5 9.5l5.5 5.5 5.5-5.5" />
  </Icon>
)

// Плюс: новая вкладка
export const PlusIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
)

// Страница с ярлычками вкладок слева: свои вкладки над списком чатов. Ярлычок посередине делал из неё портфель
export const TabsIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3.5 10.5V7A1.5 1.5 0 0 1 5 5.5h4.5A1.5 1.5 0 0 1 11 7v3.5" />
    <path d="M11 7.5h4.5A1.5 1.5 0 0 1 17 9v1.5" />
    <path d="M3.5 10.5h17V18a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z" />
  </Icon>
)

// Страница с одним ярлычком и плюсом: новая вкладка. Просто плюс читался как «новый чат»
export const NewTabIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3.5 9V6.5A1.5 1.5 0 0 1 5 5h5a1.5 1.5 0 0 1 1.5 1.5V9" />
    <path d="M3.5 9H19a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z" />
    <path d="M12 11.6v5.3M9.35 14.25h5.3" />
  </Icon>
)

// Перечёркнутый глаз: спрятать вкладку
export const HideIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M4.5 4.5l15 15" />
  </Icon>
)

// Стикер: лист с отогнутым уголком
export const StickerIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M5.5 3.5h13a2 2 0 0 1 2 2v8.4l-6.6 6.6H5.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" />
    <path d="M20.3 14h-4.1a2.2 2.2 0 0 0-2.2 2.2v4.1" />
  </Icon>
)

// Гифка: буквы GIF в рамке
export const GifIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="2.5" y="5.5" width="19" height="13" rx="2.5" />
    <path d="M10.4 9.5H7.8a1.3 1.3 0 0 0-1.3 1.3v2.4a1.3 1.3 0 0 0 1.3 1.3h1.3a1.3 1.3 0 0 0 1.3-1.3v-1H8.6M13 9.5v5M15.6 14.5v-5h2.9M15.6 12h2.3" />
  </Icon>
)

// Закладка: чат «Сохранённые»
export const BookmarkIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M7 4.5h10v15l-5-4-5 4z" />
  </Icon>
)

// Список с галочками: список дел
export const ChecklistIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3.5 7l1.8 1.8L8.8 5M3.5 16l1.8 1.8 3.5-3.8" />
    <path d="M12.5 7.5h8M12.5 16.5h8" />
  </Icon>
)

// Колокольчик: напоминание
export const BellIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z" />
    <path d="M10.3 20.5a2 2 0 0 0 3.4 0M12 5.5V3.8" />
  </Icon>
)

// Глобус: язык
export const GlobeIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9s1.3-6.4 3.8-9Z" />
  </Icon>
)

// Ключ: пароль
export const KeyIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="8" cy="15.5" r="4" />
    <path d="M11 12.5l8.5-8.5M16 7.5l3 3M13.5 10l2 2" />
  </Icon>
)

// Глаз: показать пароль
export const ShowIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z" />
    <circle cx="12" cy="12" r="2.5" />
  </Icon>
)
