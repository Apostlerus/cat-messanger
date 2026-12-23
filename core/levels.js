// О чём уведомлять в каждом чате (с 0.26.0), одинаково на всех своих устройствах:
//   all        обо всех сообщениях; так у каждого чата, пока человек не выбрал другое
//   mentions   только когда зовут: @Имя, @all и @here (core/mentions.js). Бывает только у группы
//   none       ни о чём
// Сообщения приходят в любом случае, меняется только то, звать ли человека: звук, уведомление, число на значке.
//
// Хранение и обмен — в core/marks.js. Отметка — { level, ts }, а при равном времени верна та, что тише.
//   { type: 'levels', levels: { <ключ чата>: { level, ts } } }   сборки до 0.26.0 его не замечают
// На диске: level/<ключ> { level, ts }
const { Marks, isChatKey } = require('./marks')
const { t } = require('./lang')

// От громкого к тихому
const LEVELS = ['all', 'mentions', 'none']

// Сколько непрочитанного в чате зовёт человека при его выборе. Приглашение в группу зовёт всегда: оно одно
const waits = ({ state, unread, called, notify }) => (state === 'invited' ? 1 : notify === 'none' ? 0 : notify === 'mentions' ? called : unread)

// Последнее сообщение, о котором стоит сказать: звуком или уведомлением; null — такого нет. Непрочитанное берётся из
// того же чтения, что и их число: last прочитан раньше, и сообщение, пришедшее между двумя чтениями, в него не попало бы.
// К тому же последним в группе бывает событие, а не сообщение
const newsOf = ({ notify, last, lastUnread, lastCall }) => (notify === 'none' ? null : notify === 'mentions' ? lastCall : lastUnread || last)

class Levels extends Marks {
  constructor(messenger) {
    super(messenger, {
      type: 'levels',
      place: 'level',
      label: 'уведомления чата',
      clean: ({ level }) => (LEVELS.includes(level) ? { level } : null),
      tie: (next, old) => LEVELS.indexOf(next.level) > LEVELS.indexOf(old.level)
    })
  }

  of(key) {
    const mark = key === null ? undefined : this.marks.get(key)
    return mark === undefined ? 'all' : mark.level
  }

  async set(key, level) {
    if (!isChatKey(key)) throw new Error(t('Собеседник ещё неизвестен: выбрать, о чём уведомлять, пока нельзя'))
    if (!LEVELS.includes(level)) throw new Error(t('Такого выбора нет'))
    if (level === 'mentions' && key[0] !== 'g') throw new Error(t('Упоминания бывают только в группе'))
    if (this.of(key) !== level) await this.put(key, { level })
  }
}

module.exports = { Levels, LEVELS, waits, newsOf }
