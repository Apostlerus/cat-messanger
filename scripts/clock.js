// Часы страницы для проверок: страница живёт в другой день, а время в ней идёт как обычно. Нужны там, где вид окна
// зависит от дня: новогоднее оформление (scripts/selftest-newyear.js) и снимки окна (scripts/parity).

// Сколько миллисекунд от настоящих часов до момента at: '2026-12-31T23:59:50', по местному времени
const until = (at) => new Date(at).getTime() - Date.now()

// Код, который страница выполняет раньше своего: её часы сдвинуты на столько миллисекунд
const clock = (shift) => `{
  const Real = Date
  class Moved extends Real {
    constructor(...args) {
      if (args.length > 0) super(...args)
      else super(Real.now() + ${shift})
    }
    static now() {
      return Real.now() + ${shift}
    }
  }
  globalThis.Date = Moved
}`

module.exports = { clock, until }
