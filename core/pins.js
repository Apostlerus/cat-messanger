// Закреплённые чаты: они стоят в списке сверху, одинаково на всех своих устройствах.
//
// Хранение и обмен — в core/marks.js. Отметка — { on, ts }, а при равном времени верно «закреплён».
// Закреплённые стоят в порядке закрепления: последний закреплённый — первым.
//   { type: 'pins', pins: { <ключ чата>: { on, ts } } }   сборки до 0.20.2 его не замечают
// На диске: pin/<ключ> { on, ts }
const { Marks, isChatKey } = require('./marks')
const { t } = require('./lang')

class Pins extends Marks {
  constructor(messenger) {
    super(messenger, {
      type: 'pins',
      place: 'pin',
      label: 'закрепление',
      clean: ({ on }) => (typeof on === 'boolean' ? { on } : null),
      tie: (next, old) => next.on && !old.on
    })
  }

  // Когда чат закрепили; null — не закреплён
  at(key) {
    const mark = key === null ? undefined : this.marks.get(key)
    return mark === undefined || !mark.on ? null : mark.ts
  }

  // Закрепить (on) или открепить чат
  async set(key, on) {
    if (!isChatKey(key)) throw new Error(t('Этот чат нельзя закрепить: собеседник ещё неизвестен'))
    const old = this.marks.get(key)
    if (old !== undefined && old.on === on) return
    await this.put(key, { on })
  }
}

module.exports = { Pins, isPinKey: isChatKey }
