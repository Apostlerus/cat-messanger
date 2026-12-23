import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { t } from '@/shared/lang'
import { acceptTalk, chooseRoute, endTalk, flipCamera, toggleCamera, toggleMute, type PhoneCall, type Route } from '~/entities/call'
import { OptionRow, RoundButton, Sheet, type IconName } from '~/shared/ui'

const ROUTES: Record<Route, { title: string; icon: IconName }> = {
  ear: { title: t('К уху'), icon: 'Phone' },
  speaker: { title: t('Динамик'), icon: 'Sound' },
  wired: { title: t('Наушники'), icon: 'Headphones' },
  bluetooth: { title: 'Bluetooth', icon: 'Headphones' }
}

// Кнопки звонка. Отвечают голосом или, если звонят с видео, с видео: сама камера не включается никогда. В групповом
// звонке камера есть, когда разговор начался и держащий умеет видео в группе
export function CallControls({ state, onVideo }: { state: PhoneCall; onVideo: boolean }) {
  const [choosing, setChoosing] = useState(false)
  const { call, opening, muted, camera, canVideo, route, routes } = state
  const stage = call === null ? null : call.stage
  const group = call === null ? null : call.group
  const idle = onVideo ? 'scrim' : 'soft'

  if (stage === 'incoming') {
    return (
      <View style={s.row}>
        <RoundButton name="HangUp" label={t('Отклонить')} tone="danger" size={68} onVideo={onVideo} testID="call-end" onPress={() => void endTalk()} />
        <RoundButton name="Phone" label={call!.video ? t('Ответить голосом') : t('Ответить')} tone="success" size={68} onVideo={onVideo} testID="call-accept" disabled={opening} onPress={() => void acceptTalk(false)} />
        {call!.video && <RoundButton name="Camera" label={t('Ответить с видео')} tone="success" size={68} onVideo={onVideo} testID="call-accept-video" disabled={opening} onPress={() => void acceptTalk(true)} />}
      </View>
    )
  }
  const cameraHere = stage !== null && (group === null || stage === 'active')
  // Держащий звонок из меню, уходя, кончает его для всех
  const ending = group !== null && group.host && !group.room
  // Обычно выбор из двух: к уху или в динамик. С наушниками их больше, и тогда открывается список
  const next = route === 'speaker' ? 'ear' : 'speaker'
  const other = routes.length === 2 && routes.includes('ear') && routes.includes('speaker')
  return (
    <View style={s.row}>
      {route !== null && routes.length > 1 && (
        <RoundButton
          name={ROUTES[other ? 'speaker' : route].icon}
          label={ROUTES[other ? 'speaker' : route].title}
          tone={route === 'ear' ? idle : 'accent'}
          onVideo={onVideo}
          testID="call-route"
          accessibilityState={{ selected: route !== 'ear' }}
          onPress={() => (other ? void chooseRoute(next) : setChoosing(true))}
        />
      )}
      {cameraHere && (
        <RoundButton
          name={camera.on ? 'Camera' : 'CameraOff'}
          label={t('Камера')}
          tone={camera.on ? 'accent' : idle}
          onVideo={onVideo}
          testID="call-camera"
          accessibilityState={{ selected: camera.on }}
          disabled={camera.opening || canVideo === false || (group !== null && canVideo !== true)}
          onPress={() => void toggleCamera(camera.on)}
        />
      )}
      {camera.on && <RoundButton name="Flip" label={t('Повернуть')} tone={idle} onVideo={onVideo} testID="call-flip" onPress={() => void flipCamera()} />}
      {stage === 'active' && (
        <RoundButton name={muted ? 'MicOff' : 'Mic'} label={t('Микрофон')} tone={muted ? 'accent' : idle} onVideo={onVideo} testID="call-mute" accessibilityState={{ selected: !muted }} onPress={() => void toggleMute()} />
      )}
      <RoundButton name="HangUp" label={ending ? t('Завершить для всех') : group !== null ? t('Выйти') : t('Завершить')} tone="danger" onVideo={onVideo} testID="call-end" onPress={() => void endTalk()} />
      {choosing && (
        <Sheet title={t('Куда идёт звук')} testID="route-sheet" onClose={() => setChoosing(false)}>
          {routes.map((one) => (
            <OptionRow
              key={one}
              icon={ROUTES[one].icon}
              label={ROUTES[one].title}
              selected={one === route}
              testID={'route-' + one}
              onPress={() => {
                setChoosing(false)
                void chooseRoute(one)
              }}
            />
          ))}
        </Sheet>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 6 }
})
