// Уведомления Windows о напоминаниях чата «Сохранённые» (core/reminders.js).
//
// Ядро присылает весь список сработавших, а здесь он сверяется с тем, что уже показано: новое показать,
// исчезнувшее («Готово» или «Отложить» нажали в окне или на другом своём устройстве) — убрать. Поэтому одно
// напоминание не показывается дважды. Его же показывает полоса вверху окна: уведомления в Windows могут быть выключены.
//
// Уведомление не уходит с экрана само: человек просил напомнить. Нажали на него — откроется окно с этим напоминанием.
// Пока Kot закрыт код-паролем, о чём напоминание, уведомление не говорит.
const { t } = require('../core/lang')

const ACTIONS = [
  { text: () => t('Готово'), method: 'saved.done' },
  { text: () => t('Через 10 минут'), method: 'saved.snooze', until: '10m' },
  { text: () => t('Через час'), method: 'saved.snooze', until: '1h' },
  { text: () => t('Завтра утром'), method: 'saved.snooze', until: 'tomorrow' }
]
// Больше напоминаний разом (Kot долго был выключен) не показываем по одному
const MANY = 3

class Toasts {
  // create   (параметры, о чём) — новое уведомление: { on, show, close }. Второе — { id, msg, at } напоминания, null —
  //          одно на несколько: нужно телефону. Самопроверка подставляет своё
  // call     запрос к ядру
  // locked   закрыто ли окно код-паролем
  // open     показать окно и в нём это напоминание; null — просто показать окно
  constructor({ create, call, locked, open, onerror }) {
    this.create = create
    this.call = call
    this.locked = locked
    this.open = open
    this.onerror = onerror
    this.shown = new Map() // «чат:сообщение:время» -> уведомление; одно на несколько, если их много
  }

  update(due) {
    const keyOf = (one) => one.id + ':' + one.msg + ':' + one.at
    const now = new Map(due.map((one) => [keyOf(one), one]))
    for (const [key, toast] of [...this.shown]) {
      if (now.has(key)) continue
      this.shown.delete(key)
      if (![...this.shown.values()].includes(toast)) toast.close()
    }
    const fresh = [...now].filter(([key]) => !this.shown.has(key))
    if (fresh.length === 0) return
    if (fresh.length > MANY) {
      const toast = this._show({ title: t('Пропущено напоминаний: {count}', { count: fresh.length }), body: t('Откройте Kot, чтобы посмотреть') }, null, () => this.open(null))
      for (const [key] of fresh) this.shown.set(key, toast)
      return
    }
    for (const [key, one] of fresh) {
      const hidden = this.locked()
      const toast = this._show(
        {
          title: one.missed ? t('Пропущенное напоминание') : t('Напоминание'),
          body: hidden ? t('Откройте Kot, чтобы прочитать') : one.text,
          // Кнопки только там, где видно, о чём речь
          actions: hidden ? [] : ACTIONS.map(({ text }) => ({ type: 'button', text: text() }))
        },
        { id: one.id, msg: one.msg, at: one.at },
        () => this.open({ id: one.id, pos: one.pos }),
        (index) => {
          const action = ACTIONS[index]
          if (action === undefined) return
          this.call(action.method, { id: one.id, pos: one.pos, until: action.until }).catch((err) => this.onerror(err))
        }
      )
      this.shown.set(key, toast)
    }
  }

  _show(options, about, onclick, onaction = null) {
    const toast = this.create({ timeoutType: 'never', urgency: 'critical', ...options }, about)
    toast.on('click', onclick)
    if (onaction !== null) toast.on('action', (details, index) => onaction(Number.isInteger(details && details.actionIndex) ? details.actionIndex : index))
    toast.show()
    return toast
  }

  // Окно закрыли код-паролем: уведомления с текстом уходят с экрана. О самих напоминаниях скажет полоса в окне,
  // когда его откроют, а второй раз уведомлять о том же незачем
  cover() {
    for (const toast of new Set(this.shown.values())) toast.close()
  }

  clear() {
    this.update([])
  }
}

module.exports = { Toasts, ACTIONS }
