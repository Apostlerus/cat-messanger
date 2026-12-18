// Личность на этом устройстве: есть ли она, как появляется (создаётся заново или подключается с другого устройства)
// и чем закрыта (код-пароль)
export { type LockSettings, type Ring, type SetupState } from './model/types'
export { cancelPairing, createIdentity, fetchSetupState, finishPairing, setFirstPasscode, startPairing } from './api/identityApi'
export { PASSCODE_HINT, PasscodeFields } from './ui/PasscodeFields'
export { changePasscode, eraseDevice, fetchLock, lockNow, removePasscode, setAutoLock, setPasscode, unlock } from './api/lockApi'
