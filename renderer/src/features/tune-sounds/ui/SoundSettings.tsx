import { useEffect, useRef, useState } from 'react'
import { t } from '@/shared/lang'
import { KIND_TITLES, playSound, saveSoundChoice, SILENT, soundChoice, TUNES, tuneOf, type SoundChoice, type SoundKind } from '@/shared/sound'
import { IconButton, Label, PlayIcon, Select, Slider, StopIcon, Text } from '@/shared/ui'
import s from './SoundSettings.module.css'

const KINDS: SoundKind[] = ['message', 'call', 'video', 'outgoing']

const HINTS: Partial<Record<SoundKind, string>> = {
  message: t('Звучит, когда чат не перед глазами: окно свёрнуто, спрятано к часам, открыт другой чат или вы в другой программе.')
}

// Звуки: какой звучит на сообщение, звонок, видеозвонок и пока ждёте ответа, и громкость каждого.
// Выбор запоминается на этом устройстве
export function SoundSettings() {
  const [choices, setChoices] = useState<Record<SoundKind, SoundChoice>>(() => ({
    message: soundChoice('message'),
    call: soundChoice('call'),
    video: soundChoice('video'),
    outgoing: soundChoice('outgoing')
  }))
  // Что сейчас звучит для пробы
  const [playing, setPlaying] = useState<SoundKind | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const timer = useRef(0)

  const silence = () => {
    window.clearTimeout(timer.current)
    if (stop.current !== null) stop.current()
    stop.current = null
    setPlaying(null)
  }
  useEffect(() => silence, [])

  // Послушать. Звонок и гудки звучат один круг, сообщение — один раз
  const listen = (kind: SoundKind, choice: SoundChoice) => {
    silence()
    const tune = tuneOf(kind, choice.tune)
    if (tune === null || choice.volume <= 0) return
    stop.current = playSound(kind, choice)
    setPlaying(kind)
    const length = tune.period ?? tune.render(8000).length / 8000
    timer.current = window.setTimeout(silence, length * 1000 + 200)
  }

  const change = (kind: SoundKind, next: SoundChoice, hear: boolean) => {
    saveSoundChoice(kind, next)
    setChoices((all) => ({ ...all, [kind]: next }))
    if (hear) listen(kind, next)
  }

  return (
    <div className={s.root} data-testid="sound-settings">
      {KINDS.map((kind) => {
        const choice = choices[kind]
        const silent = choice.tune === SILENT
        const id = 'sound-' + kind
        return (
          <section key={kind} className={s.kind} data-testid="sound-kind" data-kind={kind} data-tune={choice.tune} data-volume={Math.round(choice.volume * 100)}>
            <Label htmlFor={id}>{KIND_TITLES[kind]}</Label>
            <div className={s.row}>
              <Select
                id={id}
                className={s.tune}
                data-testid="sound-tune"
                value={choice.tune}
                onChange={(evt) => change(kind, { ...choice, tune: evt.target.value }, evt.target.value !== SILENT)}
              >
                {TUNES[kind].map((tune) => (
                  <option key={tune.id} value={tune.id}>
                    {tune.title}
                  </option>
                ))}
                <option value={SILENT}>{t('Без звука')}</option>
              </Select>
              <IconButton
                label={playing === kind ? t('Остановить') : t('Послушать')}
                disabled={silent || choice.volume <= 0}
                data-testid="sound-play"
                onClick={() => (playing === kind ? silence() : listen(kind, choice))}
              >
                {playing === kind ? <StopIcon size={20} /> : <PlayIcon size={20} />}
              </IconButton>
              <Slider
                label={t('Громкость: {value}', { value: KIND_TITLES[kind] })}
                value={choice.volume}
                disabled={silent}
                data-testid="sound-volume"
                onChange={(volume) => change(kind, { ...choice, volume }, false)}
                // Отпустили бегунок — даём услышать, как теперь громко
                onPointerUp={() => !silent && listen(kind, choices[kind])}
              />
              <Text as="span" tone="muted" size="s" className={s.percent}>
                {Math.round(choice.volume * 100)}%
              </Text>
            </div>
            {HINTS[kind] !== undefined && (
              <Text tone="muted" size="s">
                {HINTS[kind]}
              </Text>
            )}
          </section>
        )
      })}
    </div>
  )
}
