// UI kit: всё, из чего собран вид окна. Срезы выше берут компоненты только отсюда
// и не пишут у себя ни цветов, ни шрифтов, ни своих кнопок и полей.
//
// Как устроен набор и как его подменить, написано в README.md рядом.
import './theme/tokens.css'
import './theme/base.css'

export { applyTheme, currentChoice, currentTheme, saveTheme, themeOf, THEMES, watchSystem, type Theme, type ThemeChoice } from './theme/theme'
export {
  applyWallpaper,
  currentWallpaper,
  saveWallpaper,
  saveWallpaperImage,
  wallpaperImage,
  WALLPAPERS,
  type WallpaperId
} from './theme/wallpaper'
export { cx } from './lib/cx'
export { REFOCUS } from './lib/layers'

export { Attachment, AttachmentAction, Waveform } from './Attachment/Attachment'
export { Avatar, PresenceDot } from './Avatar/Avatar'
export { Badge, Counter } from './Badge/Badge'
export { Bubble, BubbleAuthor, BubbleMeta, BubbleReactions, BubbleText, BubbleTicks, Quote, Reaction } from './Bubble/Bubble'
export { Button, Choice, type ButtonProps } from './Button/Button'
export { CheckItem, CheckLine } from './CheckItem/CheckItem'
export { Clickable, TileButton } from './Clickable/Clickable'
export { ColorPick, ColorSwatch } from './ColorSwatch/ColorSwatch'
export { Disclosure } from './Disclosure/Disclosure'
export { Dialog, DialogActions } from './Dialog/Dialog'
export { Drawer, MenuItem, MenuMark } from './Drawer/Drawer'
export { Field } from './Field/Field'
export { IconButton, type IconButtonProps } from './IconButton/IconButton'
export { Input, Select, TextArea, type InputProps, type SelectProps, type TextAreaProps } from './Input/Input'
export { Lightbox } from './Lightbox/Lightbox'
export { Link, LinkCard, Mention } from './Link/Link'
export { ContextMenu, MenuTiles } from './Menu/ContextMenu'
export { ImageFrame, ImageFrameNote, LiveVideo, Thumbnail } from './Media/Media'
export { ListHeading, ListItem, ListItemAccent, ListItemIcon, ListItemMark, ListItemNote } from './ListItem/ListItem'
export { Meter } from './Meter/Meter'
export { SearchField } from './SearchField/SearchField'
export { SectionHeading, Sections, SectionTab } from './Sections/Sections'
export { Slider } from './Slider/Slider'
export { Banner, Bar, Card, Code, Middle, Notice, Pill, Popover, Row, Stage, Wallpaper } from './Surface/Surface'
export { Switch, SwitchItem } from './Switch/Switch'
export { Tab, Tabs } from './Tabs/Tabs'
export { FOUND_HIGHLIGHT } from './highlight'
export { ThemeSwatch } from './ThemeSwatch/ThemeSwatch'
export { WallpaperSwatch } from './WallpaperSwatch/WallpaperSwatch'
export { ErrorText, Label, Text, type TextProps } from './Text/Text'

export {
  AttachIcon,
  CheckIcon,
  CloseIcon,
  DevicesIcon,
  DoubleCheckIcon,
  InfoIcon,
  InviteIcon,
  LockIcon,
  MenuIcon,
  MoonIcon,
  PaletteIcon,
  NewChatIcon,
  PencilIcon,
  PersonIcon,
  SearchIcon,
  SendIcon,
  SmileIcon,
  PhoneIcon,
  HangUpIcon,
  MicIcon,
  MicOffIcon,
  CameraIcon,
  CameraOffIcon,
  ExpandIcon,
  CollapseIcon,
  SettingsIcon,
  GroupIcon,
  AddPersonIcon,
  ScreenShareIcon,
  ScreenStopIcon,
  FullscreenIcon,
  FullscreenExitIcon,
  ReplyIcon,
  CopyIcon,
  TrashIcon,
  BellOffIcon,
  SoundIcon,
  PlayIcon,
  StopIcon,
  ImageIcon,
  PauseIcon,
  FileIcon,
  DownloadIcon,
  FolderIcon,
  BrushIcon,
  EraserIcon,
  FillIcon,
  UndoIcon,
  RedoIcon,
  PinIcon,
  MailIcon,
  UnpinIcon,
  LeaveIcon,
  ChevronUpIcon,
  PlusIcon,
  TabsIcon,
  NewTabIcon,
  HideIcon,
  BookmarkIcon,
  GifIcon,
  StickerIcon,
  ChecklistIcon,
  BellIcon,
  GlobeIcon,
  KeyIcon,
  ShowIcon,
  ChevronDownIcon,
  QrIcon
} from './icons'
