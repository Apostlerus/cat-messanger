// То, что нужно многим срезам и ничего не знает о мессенджере: как показать время и размер, что считать смайликом,
// как выполнить действие с отказом
export { dayKey, formatDay, formatDevices, formatDuration, formatMoment, formatPeople, formatSeen, formatSize, formatSpan, formatTime, formatWhen, formatWritten, shortAddress } from './format'
export { emojiOnly } from './emoji'
export { hostOf, linkSpans, type LinkSpan } from './links'
export { closeCamera, listCameras, openCamera, saveCamera, savedCamera, type CameraInfo } from './camera'
export { cleanName, closeMicrophone, listMicrophones, openMicrophone, saveMicrophone, savedMicrophone, SYSTEM, type MicrophoneInfo } from './microphone'
export { useAction, type RunAction } from './useAction'
export { isWatching, onWatching } from './watching'
