// Всё, кроме внешнего вида. Отсюда срез берёт окно для телефона (mobile): внешний вид у него свой
export { type Profile } from './model/types'
export { clearAvatar, fetchPeers, fetchProfile, renameSelf, updateProfile, uploadAvatar, type AvatarUpload } from './api/viewerApi'
