// Нужно самопроверке окна (scripts/selftest.js) и звонкам в эмуляторе (scripts/androidcalls.js).
//
// Подсматривает за звонком изнутри страницы, ничего в нём не меняя: запоминает соединения WebRTC, включённые
// микрофоны (mics), камеры (cams) и показы экрана (screens). deny и denyCamera — имя ошибки, с которой микрофон или камера «не включится»; dead — вместо микрофона ровная тишина, как от
// выключенного кнопкой; plug — что «подключено» к компьютеру: меняет список микрофонов и сообщает об этом странице
const SPY = `(() => {
  if (window.callSpy) return true
  const spy = (window.callSpy = { lines: [], mics: [], cams: [], screens: [], deny: null, denyCamera: null, dead: false })
  const Real = window.RTCPeerConnection
  window.RTCPeerConnection = class extends Real {
    constructor(...args) {
      super(...args)
      spy.lines.push(this)
    }
  }
  const media = navigator.mediaDevices
  spy.real = media.getUserMedia.bind(media)
  media.getUserMedia = async (want) => {
    if (want.video) {
      if (spy.denyCamera !== null) throw new DOMException('проверка', spy.denyCamera)
      const picture = await spy.real(want)
      spy.cams.push(picture)
      return picture
    }
    if (spy.deny !== null) throw new DOMException('проверка', spy.deny)
    const stream = spy.dead ? new AudioContext().createMediaStreamDestination().stream : await spy.real(want)
    spy.mics.push(stream)
    return stream
  }
  const display = media.getDisplayMedia.bind(media)
  media.getDisplayMedia = async (want) => {
    const screen = await display(want)
    spy.screens.push(screen)
    return screen
  }
  const list = media.enumerateDevices.bind(media)
  spy.plug = (change) => {
    media.enumerateDevices = async () => change((await list()).map((device) => device.toJSON()))
    media.dispatchEvent(new Event('devicechange'))
  }
  return true
})()`

module.exports = { SPY }
