import { useRef, type ChangeEvent } from 'react'
import { t } from '@/shared/lang'
import { AttachIcon, IconButton } from '@/shared/ui'

interface Props {
  disabled: boolean
  // Человек выбрал файл
  onPick: (file: File) => void
}

// Скрепка слева от поля ввода: открывает выбор файла. Подходит любой файл до 2 ГБ, картинка уходит картинкой
export function AttachButton({ disabled, onPick }: Props) {
  const file = useRef<HTMLInputElement>(null)

  const onFile = (evt: ChangeEvent<HTMLInputElement>) => {
    const picked = evt.target.files !== null && evt.target.files.length > 0 ? evt.target.files[0] : null
    // Поле очищаем: иначе тот же файл второй раз подряд не выбрать
    evt.target.value = ''
    if (picked !== null) onPick(picked)
  }

  return (
    <>
      <IconButton label={t('Приложить картинку или файл')} data-testid="picture-button" disabled={disabled} onClick={() => file.current !== null && file.current.click()}>
        <AttachIcon />
      </IconButton>
      <input ref={file} type="file" hidden data-testid="picture-input" onChange={onFile} />
    </>
  )
}
