import { useEffect, useRef, useState } from 'react'
import { t } from '@/shared/lang'
import { KIND_TITLES, SILENT, TUNES, tuneOf, type SoundKind } from '@/shared/sound'
import { sounds, toast, USUAL_SOUND } from '~/shared/native'
import { Button, MenuRow, OptionRow, Sheet, Text } from '~/shared/ui'

const KINDS: SoundKind[] = ['message', 'call', 'video', 'outgoing']
// Сколько слушать звук самого телефона: мелодия звонка бывает и на минуту
const USUAL_LENGTH = 5

// У гудков звука «как в телефоне» нет: другие программы своих гудков не показывают
const choicesOf = (kind: SoundKind) => [...(kind === 'outgoing' ? [] : [{ id: USUAL_SOUND, title: t('Как в телефоне') }]), ...TUNES[kind], { id: SILENT, title: t('Без звука') }]

// По строке на каждый случай: нажать — выбрать другой звук
export function SoundRows() {
  const [chosen, setChosen] = useState(() => Object.fromEntries(KINDS.map((kind) => [kind, sounds.of(kind)])) as Record<SoundKind, string>)
  const [open, setOpen] = useState<SoundKind | null>(null)
  return (
    <>
      {KINDS.map((kind) => (
        <MenuRow key={kind} label={KIND_TITLES[kind]} note={choicesOf(kind).find(({ id }) => id === chosen[kind])?.title} testID={'sound-' + kind} onPress={() => setOpen(kind)} />
      ))}
      {open !== null && (
        <SoundSheet
          kind={open}
          chosen={chosen[open]}
          onChoose={(id) => {
            sounds.choose(open, id)
            setChosen({ ...chosen, [open]: id })
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}

// Список звуков: нажатый сразу и выбран, и звучит, поэтому список остаётся открытым
function SoundSheet({ kind, chosen, onChoose, onClose }: { kind: SoundKind; chosen: string; onChoose: (id: string) => void; onClose: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const hush = () => {
    clearTimeout(timer.current)
    sounds.hush()
  }
  useEffect(() => hush, [])

  const choose = (id: string) => {
    hush()
    onChoose(id)
    if (!sounds.play(kind, id)) toast(t('Телефон сейчас без звука'))
    timer.current = setTimeout(sounds.hush, (tuneOf(kind, id)?.length ?? USUAL_LENGTH) * 1000 + 200)
  }

  return (
    <Sheet
      onClose={onClose}
      testID="sound-sheet"
      footer={
        <Button block testID="sound-done" onPress={onClose}>
          {t('Готово')}
        </Button>
      }
    >
      <Text weight="bold" accessibilityRole="header" style={{ paddingVertical: 8 }}>
        {KIND_TITLES[kind]}
      </Text>
      {choicesOf(kind).map(({ id, title }) => (
        <OptionRow key={id} label={title} selected={id === chosen} testID={'tune-' + id} onPress={() => choose(id)} />
      ))}
    </Sheet>
  )
}
