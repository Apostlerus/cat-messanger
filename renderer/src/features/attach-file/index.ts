// Приложить к сообщению картинки и файлы: выбрать скрепкой, вставить из буфера обмена или бросить на чат мышью,
// подготовить и показать над полем ввода
export { useAttachments } from './logic'
export { filesFromClipboard, type PreparedPicture } from './lib/prepare'
export { useAttachDraft, type AttachDraft } from './model/useAttachDraft'
export { AttachButton } from './ui/AttachButton'
export { AttachDraftBar } from './ui/AttachDraftBar'
export { AttachDropZone } from './ui/AttachDropZone'
