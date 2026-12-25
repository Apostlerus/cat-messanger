import { Greeting, Peek, Scene } from '@/features/new-year'
import { CopyButton } from '@/shared/clipboard'
import { t } from '@/shared/lang'
import { useNewYear } from '@/shared/newyear'
import { Button, Card, Middle, Pill, Text } from '@/shared/ui'
import s from './EmptyChat.module.css'

interface Props {
  // Переписываться пока не с кем: чатов нет, кроме, может быть, «Сохранённых»
  first: boolean
  // Чаты уже прочитаны. До этого неизвестно, что здесь встанет
  ready: boolean
  address: string
  // На этом месте сейчас видео звонка
  covered: boolean
  onJoin: () => void
  onInvite: () => void
}

// Справа, пока чат не выбран. У новичка здесь то, с чего начинают: его обычно уже кто-то позвал, поэтому приглашение
// стоит первым. Дальше Kot сам подсказывает, что делать, и меню для этого искать не надо
export function EmptyChat({ first, ready, address, covered, onJoin, onInvite }: Props) {
  const { look } = useNewYear()
  const hint = t('Выберите чат, чтобы начать переписку')
  return (
    <Scene tall covered={covered}>
      <Middle className={s.root} above={first ? <Peek /> : undefined}>
        {first ? (
          <Card variant="elevated" className={s.start} data-testid="empty" data-first>
            <h2>{t('Начните первый чат')}</h2>
            <Text className={s.text}>{t('Вас уже позвали? Вставьте приглашение. Если нет, позовите сами: одно приглашение можно отправить нескольким людям.')}</Text>
            <Button size="l" block data-testid="start-join" onClick={onJoin}>
              {t('У меня есть приглашение')}
            </Button>
            <Button size="l" block variant="soft" data-testid="start-invite" onClick={onInvite}>
              {t('Пригласить в Kot')}
            </Button>
            <CopyButton variant="plain" text={address} label={t('Скопировать мой адрес')} testId="start-address" />
          </Card>
        ) : look ? (
          ready && <Greeting data-testid="empty">{hint}</Greeting>
        ) : (
          <Pill as="p" className={s.hint} data-testid="empty">
            {hint}
          </Pill>
        )}
      </Middle>
    </Scene>
  )
}
