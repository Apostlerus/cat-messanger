// Личность на этом устройстве: есть ли она и как появляется (создаётся заново или подключается с другого устройства)
export { type SetupState } from './model/types'
export { cancelPairing, createIdentity, fetchSetupState, finishPairing, startPairing } from './api/identityApi'
