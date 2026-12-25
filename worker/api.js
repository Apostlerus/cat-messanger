// Команды ядра: что можно у него попросить и какие события оно присылает. Одни и те же на компьютере, где ядро живёт
// в фоновом процессе Electron (worker/main.js), и на телефоне, где оно живёт в Bare (phone/host.js).
//
// Сюда приходит уже разобранный запрос, отсюда уходит обычный объект. Как их пересылать, решает тот, кто
// таблицу создал.
const fs = require('fs')
const path = require('path')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const { createSecret, createPairing, pairingRequest, finishPairing } = require('../core/identity')
const { sealSecret, unsealSecret } = require('../core/passcode')
const { t } = require('../core/lang')

// Файл с диска кусками по 64 КБ. Между выбором и отправкой его могли убрать или занять: человеку об этом говорят слова,
// а не код ошибки системы
async function openFile(file) {
  const stat = await fs.promises.stat(file).catch((err) => {
    throw unreadable(file, err)
  })
  if (!stat.isFile()) throw new Error(t('Это не файл'))
  return { chunks: readFile(file), size: stat.size }
}

async function* readFile(file) {
  try {
    yield* fs.createReadStream(file, { highWaterMark: 64 * 1024 })
  } catch (err) {
    throw unreadable(file, err)
  }
}

function unreadable(file, err) {
  const name = path.basename(file)
  if (err.code === 'ENOENT') return new Error(t('Файла «{name}» больше нет на прежнем месте: его перенесли или удалили', { name }))
  return new Error(t('Файл «{name}» не удалось прочитать: возможно, он занят другой программой', { name }))
}

// Переливает блоки файла в поток и закрывает его. Не вышло (кончилось место) — ошибка, а не вечное ожидание
async function pour(blocks, out) {
  let failed = null
  let wake = () => {}
  out.on('error', (err) => {
    failed = err
    wake()
  })
  const wait = (event) =>
    new Promise((resolve) => {
      wake = resolve
      out.once(event, resolve)
    })
  try {
    for await (const block of blocks) {
      if (!out.write(block) && failed === null) await wait('drain')
      if (failed !== null) throw failed
    }
    const closed = wait('close')
    out.end()
    await closed
    if (failed !== null) throw failed
  } catch (err) {
    out.destroy()
    throw err
  }
}

// storage        папка данных ядра
// bootstrap      свои узлы DHT вместо общей сети; null — общая
// lateTolerance  порог опоздания сообщения в миллисекундах
// remindLate     порог опоздания напоминания к запуску (core/messenger.js); нужен только телефону
// emit           (событие, данные) — отдать событие тому, кто ядро запустил
// updater        чем обновлению помогает система: на компьютере — разжать и попробовать новый Electron
//                (worker/shell.js), на телефоне — что за сеть и примет ли Android файл (phone/host.js)
function createApi({ storage, bootstrap = null, lateTolerance, remindLate, emit, updater = () => ({}) }) {
  let app = null
  let closing = null

  function core() {
    if (app === null) throw new Error(t('Ядро ещё не запущено'))
    return app
  }

  // Список чатов и список устройств меняются пачками (пришло десять сообщений — десять изменений).
  // Окну достаточно одного события на пачку
  const timers = new Map()
  function batched(event) {
    return () => {
      if (timers.has(event)) return
      timers.set(
        event,
        setTimeout(() => {
          timers.delete(event)
          emit(event)
        }, 50)
      )
    }
  }

  const api = {
    // --- служебные: их вызывает только главный процесс ---

    // Новый секрет личности. На диск ядро его не пишет: хранит главный процесс
    'secret.create': () => createSecret(),
    // Код-пароль: запечатать секрет и открыть его. Код не тот — вместо секрета null
    'secret.seal': ({ secret, passcode }) => sealSecret(secret, passcode),
    'secret.unseal': ({ sealed, passcode }) => unsealSecret(sealed, passcode),

    // Подключение этого устройства к уже существующей личности (core/identity.js).
    // Заготовку, как и секрет, хранит главный процесс
    'pair.create': () => {
      const pending = createPairing()
      return { pending, request: pairingRequest(pending) }
    },
    'pair.request': ({ pending }) => pairingRequest(pending),
    'pair.finish': ({ pending, response }) => finishPairing(pending, response),

    // deviceName — имя устройства по умолчанию; silentAfter — порог молчания в миллисекундах;
    // leadAfter — сколько помощник ждёт ведущего группы, тоже в миллисекундах;
    // update — откуда и куда брать обновления приложения (core/updates.js)
    async boot({ secret, deviceName, silentAfter, leadAfter, update }) {
      if (app !== null) throw new Error(t('Ядро уже запущено'))
      const messenger = new Messenger({
        storage,
        secret,
        bootstrap,
        lateTolerance,
        remindLate,
        deviceName: deviceName || undefined,
        silentAfter: silentAfter || undefined,
        leadAfter: leadAfter || undefined,
        update: update ? { ...update, ...updater(update) } : null
      })
      messenger.on('chats', batched('chats'))
      messenger.on('devices', batched('devices'))
      messenger.on('profile', batched('profile'))
      messenger.on('guests', batched('guests'))
      messenger.on('feed', (data) => emit('feed', data))
      // Ход загрузки файла: { id, pos, done, total }
      messenger.on('transfer', (data) => emit('transfer', data))
      messenger.on('peers', (data) => emit('peers', data))
      // Звонок: его ход и сообщения окна собеседника. Порядок важен, поэтому без пачек
      messenger.on('call', (data) => emit('call', data))
      messenger.on('signal', (data) => emit('signal', data))
      messenger.on('going', (data) => emit('going', data))
      messenger.on('warning', (text) => emit('warning', { text }))
      messenger.on('update', (data) => emit('update', data))
      // Какие напоминания сработали (core/reminders.js)
      messenger.on('reminders', (data) => emit('reminders', data))
      messenger.on('alarm', (data) => emit('alarm', data))
      try {
        await messenger.ready()
      } catch (err) {
        // Хранилища надо отпустить: иначе вторая попытка застанет папку занятой
        await messenger.close().catch(() => {})
        throw err
      }
      app = messenger
      return app.profile()
    },

    // --- для окна ---

    profile: () => core().profile(),
    // Как человек называет себя перед собеседниками
    'profile.rename': ({ name }) => core().setName(name),
    // О себе, состояние, показывать ли собеседникам время и сообщать ли, что их сообщения прочитаны
    // (core/profiles.js). Чего нет, то не меняется
    'profile.update': ({ about, state, showSeen, showReads }) => core().profiles.setMine({ about, state, showSeen, showReads }),
    // Обновление приложения: пропустить версию (version: null — передумать) и проверить сейчас.
    // Окно их не зовёт: только главный процесс, по кнопкам плашки и настроек
    'update.skip': ({ version }) => core().skipUpdate(version === undefined ? null : version),
    'update.check': () => core().checkUpdate(),
    // Телефону: качать и по мобильной сети; где лежит готовый файл (null — его нет); собрать его заново
    'update.fetch': () => core().fetchUpdate(),
    'update.file': () => core().updateFile(),
    'update.redo': () => core().redoUpdate(),
    // Аватарка: картинка строкой base64, как у картинок в чате. crop — квадрат, который показывать (у анимации)
    'profile.avatar': ({ data, mime, width, height, crop = null }) =>
      core().profiles.setAvatar({ bytes: b4a.from(String(data || ''), 'base64'), mime, width, height, crop }),
    'profile.avatarClear': () => core().profiles.clearAvatar(),
    // Картинка аватарки по её отпечатку; null — её у нас нет
    async 'avatar.read'({ hash }) {
      const avatar = await core().profiles.avatar(hash)
      return avatar === null ? null : { mime: avatar.mime, data: b4a.toString(avatar.bytes, 'base64') }
    },
    // Подпись собеседника: её видят только свои устройства
    'contacts.rename': ({ address, name }) => core().renameContact(address, name),
    peers: () => core().peers(),
    'chats.list': () => core().listChats(),
    'chats.pin': ({ id, on }) => core().pinChat(id, on),
    // О чём уведомлять в этом чате: 'all', 'mentions' или 'none' (core/levels.js)
    'chats.notify': ({ id, level }) => core().notifyChat(id, level),
    'tabs.list': () => core().listTabs(),
    'tabs.save': ({ tab }) => core().saveTab(tab),
    'tabs.remove': ({ id }) => core().removeTab(id),
    'tabs.arrange': ({ order, hidden }) => core().arrangeTabs({ order, hidden }),
    'chats.create': ({ address }) => core().createChat(address),
    'chats.join': ({ invite }) => core().acceptInvite(invite),
    'chats.invite': ({ id }) => core().getInvite(id),
    'chats.rekey': ({ id }) => core().rekeyChat(id),
    // «Пригласить в Kot»: одно приглашение на всех, и чат только с согласия (core/guests.js). address — адрес того,
    // кто просит, а у guests.cancel — того, кого просим мы
    guests: () => core().guests.state(),
    'guests.invite': () => core().guests.invite(),
    'guests.stop': () => core().guests.stop(),
    'guests.accept': ({ address }) => core().guests.accept(address),
    'guests.decline': ({ address }) => core().guests.decline(address),
    'guests.cancel': ({ address }) => core().guests.cancel(address),
    // Чат «Сохранённые» (core/saved.js). card — { kind: 'todo' | 'remind' | 'secret', … }
    'saved.open': () => core().saved.open(),
    'saved.keep': ({ id, pos }) => core().saved.keep(id, pos),
    'saved.add': ({ card }) => core().saved.add(card),
    'saved.edit': ({ id, pos, card }) => core().saved.edit(id, pos, card),
    'saved.tick': ({ id, pos, item, on }) => core().saved.tick(id, pos, item, on === true),
    'saved.done': ({ id, pos }) => core().saved.done(id, pos),
    'saved.snooze': ({ id, pos, until }) => core().saved.snooze(id, pos, until),
    'saved.reminders': () => core().reminders.check(),
    // Пароль и заметка к нему. Окно этого не зовёт: только главный процесс, после код-пароля
    'saved.reveal': ({ id, pos }) => core().saved.reveal(id, pos),
    // Свои гифки (с 0.26.0, core/gifs.js). chat и pos называют гифку: это её запись в «Сохранённых».
    // Файл гифки идёт строкой base64, как картинка в picture.send
    'gifs.list': () => core().gifs.list(),
    'gifs.keep': ({ id, pos }) => core().gifs.keep(id, pos),
    'gifs.add': ({ data, width, height }) => core().gifs.add({ bytes: b4a.from(String(data || ''), 'base64'), width, height }),
    'gifs.send': ({ id, chat, pos, reply = null }) => core().gifs.send(id, chat, pos, reply),
    'gifs.remove': ({ chat, pos }) => core().gifs.remove(chat, pos),
    // Свои стикеры (с 0.30.0, core/stickers.js): те же просьбы. stickers.find — есть ли уже среди своих стикер из сообщения
    'stickers.list': () => core().stickers.list(),
    'stickers.find': ({ id, pos }) => core().stickers.find(id, pos),
    'stickers.keep': ({ id, pos }) => core().stickers.keep(id, pos),
    'stickers.add': ({ data, width, height }) => core().stickers.add({ bytes: b4a.from(String(data || ''), 'base64'), width, height }),
    'stickers.send': ({ id, chat, pos, reply = null }) => core().stickers.send(id, chat, pos, reply),
    'stickers.remove': ({ chat, pos }) => core().stickers.remove(chat, pos),
    'feed.read': ({ id, limit, before }) => core().readFeed(id, { limit, before }),
    // Человек видел ленту до места pos: для счётчика непрочитанных и для ✓✓ у авторов
    'feed.seen': ({ id, pos }) => core().markRead(id, pos),
    // Кто прочитал своё сообщение на месте pos (core/reads.js)
    'feed.readers': ({ id, pos }) => core().readers(id, pos),
    // reply — место в ленте сообщения, на которое это ответ; null — не ответ. preview — превью ссылки (core/preview.js)
    'msg.send': ({ id, text, reply = null, preview = null }) => core().send(id, text, { reply, preview }),
    // Картинка превью: JPEG строкой base64; null — её нет
    'preview.read': ({ id, pos }) => core().readPreview(id, pos),
    // Ответы, правка, удаление и реакции (core/notes.js). pos — место сообщения в ленте
    'msg.edit': ({ id, pos, text }) => core().edit(id, pos, text),
    // scope: me — у себя, others — у остальных, all — у всех
    'msg.remove': ({ id, pos, scope }) => core().remove(id, pos, scope),
    // cat — кот из шести; null снимает свою реакцию
    // on — поставить кота или снять; cat null — снять все свои
    'msg.react': ({ id, pos, cat = null, on = true }) => core().react(id, pos, cat, on),
    // Место в ленте сообщения с этим именем: туда окно прокручивает, когда нажали на цитату в ответе
    'feed.locate': ({ id, msg }) => core().locate(id, msg),
    // Поиск по переписке всех чатов
    'search.messages': ({ query, limit }) => core().searchMessages(query, { limit }),
    'search.chat': ({ id, query }) => core().searchChat(id, query),
    // Картинка идёт по каналу строкой base64: в JSON байты иначе не положить. Хранится она байтами
    'picture.send': ({ id, data, mime, width, height, text, reply = null }) =>
      core().sendPicture(id, { bytes: b4a.from(String(data || ''), 'base64'), mime, width, height, text, reply }),
    async 'picture.read'({ id, pos }) {
      const picture = await core().readPicture(id, pos)
      return picture === null ? null : { mime: picture.mime, data: b4a.toString(picture.bytes, 'base64') }
    },
    // Файл с диска (с 0.17.0). Путь подставляет главный процесс: окно путей не знает, оно называет файл,
    // который человек выбрал или перетащил (electron/main.js, files). Читается по 64 КБ: файл бывает до 2 ГБ.
    // ticket — как окно узнает о ходе записи: событие sending { id, ticket, done, total }.
    // source — вместо пути уже открытый файл { chunks, size }: на телефоне его открывает система, и пути нет (phone/files.js)
    async 'file.send'({ id, path: file, source = null, name = null, mime = '', text = '', reply = null, ticket = null }) {
      const { chunks, size } = source === null ? await openFile(file) : source
      let told = 0
      const onprogress = (done) => {
        const now = Date.now()
        if (ticket === null || (done < size && now - told < 250)) return
        told = now
        emit('sending', { id, ticket, done, total: size })
      }
      await core().sendFile(id, {
        chunks,
        name: name || path.basename(file),
        mime,
        size,
        text,
        reply,
        onprogress
      })
    },
    // Небольшой файл без пути на диске (вставлен из буфера обмена): байты идут строкой base64, как картинка
    'file.sendBytes': ({ id, data, name, mime = '', text = '', reply = null }) => {
      const bytes = b4a.from(String(data || ''), 'base64')
      return core().sendFile(id, { chunks: [bytes], name, mime, size: bytes.byteLength, text, reply })
    },
    'file.fetch': ({ id, pos }) => core().fetchFile(id, pos),
    'file.stop': ({ id, pos }) => core().stopFile(id, pos),
    // Записать файл сообщения на диск (to — путь, его выбирает главный процесс). Пишется во временный файл
    // рядом и переименовывается в конце: недописанного файла под настоящим именем не бывает.
    // out — вместо пути уже открытый поток: на телефоне место в «Загрузках» даёт система (phone/files.js)
    async 'file.export'({ id, pos, to, out = null }) {
      const { size, blocks } = await core().fileBlocks(id, pos)
      if (out !== null) {
        await pour(blocks, out)
        return { path: to, size }
      }
      const part = to + '.kot-part'
      try {
        await pour(blocks, fs.createWriteStream(part))
        await fs.promises.rename(part, to)
      } catch (err) {
        await fs.promises.rm(part, { force: true }).catch(() => {})
        throw err
      }
      return { path: to, size }
    },
    // Голосовое: запись идёт строкой base64
    'voice.send': ({ id, data, mime, duration, wave = [], reply = null }) =>
      core().sendVoice(id, { bytes: b4a.from(String(data || ''), 'base64'), mime, duration, wave, reply }),
    async 'voice.read'({ id, pos }) {
      const voice = await core().readVoice(id, pos)
      return voice === null ? null : { mime: voice.mime, data: b4a.toString(voice.bytes, 'base64') }
    },
    // Группы (core/groups.js). people и address — адреса людей
    'groups.create': ({ title, people }) => core().groups.create(title, people),
    'groups.invite': ({ id, people }) => core().groups.invite(id, people),
    'groups.uninvite': ({ id, address }) => core().groups.uninvite(id, address),
    'groups.answer': ({ id, yes }) => core().groups.answer(id, yes === true),
    'groups.remove': ({ id, address }) => core().groups.remove(id, address),
    'groups.hand': ({ id, address }) => core().groups.hand(id, address),
    // Помощники: назначить (on) или снять; вести группу вместо того, кого давно не видно
    'groups.help': ({ id, address, on }) => core().groups.help(id, address, on === true),
    'groups.takeover': ({ id }) => core().groups.takeover(id),
    'groups.rename': ({ id, title }) => core().groups.rename(id, title),
    'groups.leave': ({ id, heir = null }) => core().groups.leave(id, heir),
    'groups.stay': ({ id }) => core().groups.stay(id),
    'groups.erase': ({ id }) => core().groups.erase(id),
    'groups.reach': () => core().groups.candidates(),
    // Звонок (core/calls.js)
    'call.state': () => core().calls.state(),
    'call.start': ({ id, video }) => core().calls.start(id, video === true),
    'call.accept': ({ call }) => core().calls.accept(call),
    'call.end': ({ call, reason, member = null }) => core().calls.end(call, reason, member),
    'call.signal': ({ call, data, member, latest }) => core().calls.signal(call, data, member, latest === true),
    // Групповой звонок (core/group.js)
    'call.gather': ({ chats }) => core().calls.gather(chats),
    'call.join': ({ call }) => core().calls.join(call),
    'call.going': () => core().calls.underway(),
    'call.reach': () => core().calls.reach(),
    // Звонок из группы (core/room.js)
    'call.room': ({ id, people }) => core().calls.callRoom(id, Array.isArray(people) ? people : []),
    'call.roomReach': ({ id }) => core().calls.roomReach(id),
    'devices.list': () => core().listDevices(),
    'devices.attest': ({ request }) => core().attestDevice(request),
    // own и others — устройства, подключённые через отзываемое: какие человек подтвердил как свои и какие нет
    'devices.revoke': ({ device, own, others }) => core().revokeDevice(device, { own, others }),
    'devices.rename': ({ name }) => core().renameDevice(name)
  }

  function close() {
    if (closing === null) closing = app === null ? Promise.resolve() : app.close()
    return closing
  }

  return { api, close }
}

module.exports = { createApi }
