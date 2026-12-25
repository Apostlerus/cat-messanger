import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  AttachIcon,
  Avatar,
  Badge,
  Banner,
  Bar,
  Bubble,
  BubbleAuthor,
  BubbleMeta,
  BubbleTicks,
  BubbleReactions,
  BubbleText,
  Button,
  ContextMenu,
  CopyIcon,
  MenuTiles,
  Quote,
  Reaction,
  ReplyIcon,
  TrashIcon,
  CameraIcon,
  CameraOffIcon,
  Card,
  CheckIcon,
  CheckItem,
  CheckLine,
  Choice,
  Clickable,
  CloseIcon,
  Code,
  CollapseIcon,
  Counter,
  DevicesIcon,
  Dialog,
  DialogActions,
  DoubleCheckIcon,
  DownloadIcon,
  Drawer,
  ErrorText,
  ExpandIcon,
  Field,
  HangUpIcon,
  IconButton,
  ImageFrame,
  ImageFrameNote,
  InfoIcon,
  Input,
  InviteIcon,
  Label,
  Lightbox,
  Link,
  LinkCard,
  ListItem,
  ListHeading,
  ListItemAccent,
  ListItemMark,
  ListItemNote,
  LiveVideo,
  LockIcon,
  MenuIcon,
  MenuItem,
  Mention,
  MenuMark,
  Meter,
  Middle,
  MicIcon,
  MicOffIcon,
  MoonIcon,
  NewChatIcon,
  Notice,
  PencilIcon,
  PersonIcon,
  PhoneIcon,
  Pill,
  Popover,
  Row,
  SearchField,
  SearchIcon,
  Select,
  SendIcon,
  SettingsIcon,
  GroupIcon,
  AddPersonIcon,
  ScreenShareIcon,
  ScreenStopIcon,
  FullscreenIcon,
  FullscreenExitIcon,
  SmileIcon,
  Stage,
  Switch,
  SwitchItem,
  Text,
  TextArea,
  Thumbnail,
  TileButton,
  Wallpaper,
  WallpaperSwatch,
  WALLPAPERS,
  Slider,
  Sections,
  SectionTab,
  SectionHeading,
  SoundIcon,
  PlayIcon,
  StopIcon,
  ImageIcon,
  BrushIcon,
  EraserIcon,
  FillIcon,
  UndoIcon,
  RedoIcon,
  QrIcon,
  PinIcon,
  BellOffIcon,
  MailIcon,
  PlusIcon,
  TabsIcon,
  NewTabIcon,
  HideIcon,
  BookmarkIcon,
  GifIcon,
  StickerIcon,
  ChecklistIcon,
  BellIcon,
  GlobeIcon,
  KeyIcon,
  ShowIcon,
  UnpinIcon,
  LeaveIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  Tab,
  Tabs,
  ColorSwatch,
  ColorPick
} from '@/shared/ui'
import s from './Samples.module.css'

// Картинка для образцов: нарисована здесь же, из сети ничего не берётся
const nothing = () => {}
const PICTURE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>" +
      "<stop offset='0' stop-color='#64b5ef'/><stop offset='1' stop-color='#5aa957'/></linearGradient></defs>" +
      "<rect width='320' height='200' fill='url(#g)'/><circle cx='240' cy='60' r='28' fill='#fff' fill-opacity='.7'/></svg>"
  )

const ICONS: [string, ReactNode][] = [
  ['SoundIcon', <SoundIcon />],
  ['PlayIcon', <PlayIcon />],
  ['StopIcon', <StopIcon />],
  ['ImageIcon', <ImageIcon />],
  ['MenuIcon', <MenuIcon />],
  ['SearchIcon', <SearchIcon />],
  ['GlobeIcon', <GlobeIcon />],
  ['CloseIcon', <CloseIcon />],
  ['AttachIcon', <AttachIcon />],
  ['SmileIcon', <SmileIcon />],
  ['SendIcon', <SendIcon />],
  ['CheckIcon', <CheckIcon />],
  ['DoubleCheckIcon', <DoubleCheckIcon />],
  ['NewChatIcon', <NewChatIcon />],
  ['InviteIcon', <InviteIcon />],
  ['LockIcon', <LockIcon />],
  ['PersonIcon', <PersonIcon />],
  ['DevicesIcon', <DevicesIcon />],
  ['MoonIcon', <MoonIcon />],
  ['InfoIcon', <InfoIcon />],
  ['PencilIcon', <PencilIcon />],
  ['PhoneIcon', <PhoneIcon />],
  ['GroupIcon', <GroupIcon />],
  ['AddPersonIcon', <AddPersonIcon />],
  ['HangUpIcon', <HangUpIcon />],
  ['MicIcon', <MicIcon />],
  ['MicOffIcon', <MicOffIcon />],
  ['CameraIcon', <CameraIcon />],
  ['CameraOffIcon', <CameraOffIcon />],
  ['ExpandIcon', <ExpandIcon />],
  ['CollapseIcon', <CollapseIcon />],
  ['SettingsIcon', <SettingsIcon />],
  ['ScreenShareIcon', <ScreenShareIcon />],
  ['ScreenStopIcon', <ScreenStopIcon />],
  ['FullscreenIcon', <FullscreenIcon />],
  ['FullscreenExitIcon', <FullscreenExitIcon />],
  ['ReplyIcon', <ReplyIcon />],
  ['CopyIcon', <CopyIcon />],
  ['TrashIcon', <TrashIcon />],
  ['BrushIcon', <BrushIcon />],
  ['EraserIcon', <EraserIcon />],
  ['FillIcon', <FillIcon />],
  ['UndoIcon', <UndoIcon />],
  ['RedoIcon', <RedoIcon />],
  ['QrIcon', <QrIcon />],
  ['PinIcon', <PinIcon />],
  ['BellOffIcon', <BellOffIcon />],
  ['MailIcon', <MailIcon />],
  ['PlusIcon', <PlusIcon />],
  ['TabsIcon', <TabsIcon />],
  ['NewTabIcon', <NewTabIcon />],
  ['HideIcon', <HideIcon />],
  ['StickerIcon', <StickerIcon />],
  ['GifIcon', <GifIcon />],
  ['BookmarkIcon', <BookmarkIcon />],
  ['ChecklistIcon', <ChecklistIcon />],
  ['BellIcon', <BellIcon />],
  ['KeyIcon', <KeyIcon />],
  ['ShowIcon', <ShowIcon />],
  ['UnpinIcon', <UnpinIcon />],
  ['LeaveIcon', <LeaveIcon />],
  ['ChevronUpIcon', <ChevronUpIcon />],
  ['ChevronDownIcon', <ChevronDownIcon />]
]

// Цвета для образца ColorSwatch: это то, из чего выбирают, а не оформление
const SWATCHES = ['#1f1f1f', '#ffffff', '#e53935', '#fdd835', '#43a047', '#1e5bd8']

// Видео для образцов: картинка, нарисованная здесь же. Камера не включается
function useSampleStream() {
  const [stream, setStream] = useState<MediaStream | null>(null)
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const image = new Image()
    image.onload = () => {
      canvas.getContext('2d')?.drawImage(image, 0, 0, 320, 180)
      setStream(canvas.captureStream())
    }
    image.src = PICTURE
  }, [])
  return stream
}

// Один образец: имя компонента и он сам во всех своих видах
function Sample({ name, children, wide = false }: { name: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={wide ? s.wide : s.sample} data-testid="sample" data-name={name}>
      <Text as="div" tone="muted" size="xs" className={s.name}>
        {name}
      </Text>
      {children}
    </section>
  )
}

// Все компоненты UI kit во всех видах. Данные выдуманные: здесь смотрят на вид, а не на смысл
export function Samples() {
  const [query, setQuery] = useState('Алиса')
  const [checked, setChecked] = useState(true)
  const [volume, setVolume] = useState(0.6)
  const [section, setSection] = useState('one')
  const [chatTab, setChatTab] = useState(0)
  const [selected, setSelected] = useState('one')
  const [tab, setTab] = useState('🙂')
  const [dialog, setDialog] = useState(false)
  const [question, setQuestion] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [lightbox, setLightbox] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const stream = useSampleStream()
  const closeMenu = useCallback(() => setMenu(null), [])
  const closeDialog = useCallback(() => setDialog(false), [])
  const closeQuestion = useCallback(() => setQuestion(false), [])
  const closeDrawer = useCallback(() => setDrawer(false), [])
  const closeLightbox = useCallback(() => setLightbox(false), [])

  return (
    <div className={s.root}>
      <Sample name="Button">
        <Row>
          <Button>primary</Button>
          <Button variant="soft">soft</Button>
          <Button variant="plain">plain</Button>
          <Button variant="danger">danger</Button>
          <Button variant="dangerOutline">dangerOutline</Button>
          <Button disabled>disabled</Button>
        </Row>
        <Row className={s.gap}>
          <Button size="s">size s</Button>
          <Button size="m">size m</Button>
          <Button size="l">size l</Button>
        </Row>
      </Sample>

      <Sample name="Choice">
        <Choice hint="Пояснение под кнопкой: когда выбирать этот вариант.">Главный вариант</Choice>
        <Choice variant="soft" hint="Второй вариант, спокойнее.">
          Другой вариант
        </Choice>
      </Sample>

      <Sample name="IconButton">
        <Row>
          <IconButton label="neutral">
            <SmileIcon />
          </IconButton>
          <IconButton label="accent" tone="accent">
            <SendIcon />
          </IconButton>
          <IconButton label="disabled" disabled>
            <AttachIcon />
          </IconButton>
          <IconButton label="size s" size="s">
            <CloseIcon size={16} />
          </IconButton>
          <IconButton label="filled, size l" filled size="l">
            <MicIcon />
          </IconButton>
          <IconButton label="accent filled, size l" tone="accent" filled size="l">
            <MicOffIcon />
          </IconButton>
          <IconButton label="success, size l" tone="success" size="l">
            <PhoneIcon />
          </IconButton>
          <IconButton label="danger, size l" tone="danger" size="l">
            <HangUpIcon />
          </IconButton>
        </Row>
      </Sample>

      <Sample name="Stage, LiveVideo, IconButton scrim">
        <Stage className={s.stage}>
          {stream !== null && <LiveVideo className={s.video} stream={stream} />}
          {stream !== null && <LiveVideo className={s.video} stream={stream} mirrored fit="cover" />}
          <IconButton label="scrim, size l" tone="scrim" size="l">
            <CameraOffIcon />
          </IconButton>
        </Stage>
      </Sample>

      <Sample name="Input, TextArea, Select, Field">
        <Field label="Подпись поля" htmlFor="kit-input" hint="Пояснение под полем.">
          <Input block id="kit-input" defaultValue="Текст в поле" />
        </Field>
        <Field label="Несколько строк" htmlFor="kit-area">
          <TextArea id="kit-area" rows={2} placeholder="Подсказка в пустом поле" />
        </Field>
        <Field label="Выбор из списка" htmlFor="kit-select">
          <Select block id="kit-select" defaultValue="2">
            <option value="1">Первый вариант</option>
            <option value="2">Второй вариант</option>
          </Select>
        </Field>
        <Field label="Выключенное" htmlFor="kit-off">
          <Input block id="kit-off" disabled defaultValue="Нельзя менять" />
        </Field>
      </Sample>

      <Sample name="SearchField">
        <Row>
          <SearchField value={query} onChange={setQuery} placeholder="Поиск" />
        </Row>
      </Sample>

      <Sample name="Text, Label, ErrorText">
        <Text>Обычный текст абзаца.</Text>
        <Text tone="muted">Второстепенный текст (muted).</Text>
        <Text tone="accent">Главный цвет (accent).</Text>
        <Text tone="warning">Предупреждение (warning).</Text>
        <Text tone="danger">Отказ (danger).</Text>
        <Row>
          <Text as="span" size="xs">
            xs
          </Text>
          <Text as="span" size="s">
            s
          </Text>
          <Text as="span" size="m">
            m
          </Text>
          <Text as="span" size="l">
            l
          </Text>
          <Text as="span" size="xl">
            xl
          </Text>
          <Text as="span" weight="medium">
            medium
          </Text>
          <Text as="span" weight="bold">
            bold
          </Text>
        </Row>
        <div className={s.narrow}>
          <Text as="span" truncate>
            Длинная строка, которая не помещается и обрезается многоточием
          </Text>
        </div>
        <Label>Подпись к значению</Label>
        <ErrorText>Сообщение об отказе под формой</ErrorText>
      </Sample>

      <Sample name="Slider, WallpaperSwatch">
        <Row>
          <Slider label="Громкость" value={volume} onChange={setVolume} />
          <Text as="span" tone="muted" size="s">
            {Math.round(volume * 100)}%
          </Text>
        </Row>
        <div className={s.swatches}>
          {WALLPAPERS.map(({ id, title }) => (
            <WallpaperSwatch key={id} wallpaper={id} title={title} selected={id === 'theme'} />
          ))}
        </div>
      </Sample>

      <Sample name="ColorSwatch, ColorPick">
        <Row>
          {SWATCHES.map((color, index) => (
            <ColorSwatch key={color} color={color} label={'Цвет ' + color} selected={index === 2} />
          ))}
          <ColorPick color="#ff4fa3" label="Свой цвет" selected={false} onPick={() => {}} />
        </Row>
      </Sample>

      <Sample name="Tabs, Tab">
        <div className={s.tabs}>
          <Tabs label="Вкладки">
            {['Все', 'Личные', 'Группы'].map((label, index) => (
              <Tab key={label} label={label} count={[3, 0, 12][index]} selected={chatTab === index} onClick={() => setChatTab(index)} />
            ))}
          </Tabs>
        </div>
      </Sample>

      <Sample name="Sections, SectionTab, SectionHeading">
        <div className={s.sections}>
          <Sections
            label="Разделы"
            nav={['one', 'two'].map((id) => (
              <SectionTab key={id} icon={<SoundIcon size={20} />} label={id === 'one' ? 'Первый раздел' : 'Второй раздел'} selected={section === id} onClick={() => setSection(id)} />
            ))}
          >
            <SectionHeading>Заголовок части</SectionHeading>
            <Text>Открыт {section === 'one' ? 'первый' : 'второй'} раздел</Text>
          </Sections>
        </div>
      </Sample>

      <Sample name="Code">
        <Code>yr8f4k3m9x7c1v5b2n6q8w0e4r7t9y1u3i5o7p9a1s3d5f7g9h1j3k</Code>
      </Sample>

      <Sample name="Badge, Counter, Switch, Meter, Avatar">
        <Row>
          <Badge>accent</Badge>
          <Badge tone="neutral">neutral</Badge>
          <Badge tone="warning">warning</Badge>
          <Counter>3</Counter>
          <Counter>999+</Counter>
          <Counter quiet>5</Counter>
          <Clickable onClick={() => setChecked(!checked)} aria-label="Переключить">
            <Switch checked={checked} />
          </Clickable>
          <Switch checked={!checked} />
        </Row>
        <SwitchItem label="SwitchItem" hint="Строка с переключателем нажимается целиком" checked={checked} onChange={setChecked} />
        <Meter label="Шкала" value={0.4} className={s.gap} />
        <Row className={s.gap}>
          <Avatar seed="alice" name="Алиса Кузнецова" />
          <Avatar seed="bob" name="Борис" />
          <Avatar seed="yr8f4k3m" name="" />
          <Avatar seed={null} name="" />
          <Avatar seed="carol" name="Вера Н" size={64} />
          <Avatar seed="dave" name="Глеб" size={32} />
          <Avatar seed="alice" name="Алиса Кузнецова" size={32} active />
          <Avatar seed="bob" name="Борис" state="online" mail />
          <Avatar seed={null} name="Сохранённые" icon={<BookmarkIcon />} />
        </Row>
      </Sample>

      <Sample name="CheckItem">
        <CheckItem
          leading={<Avatar seed="alice" name="Алиса Кузнецова" size={36} />}
          label="Алиса Кузнецова"
          hint="на связи"
          checked={checked}
          onChange={setChecked}
        />
        <CheckItem leading={<Avatar seed="bob" name="Борис" size={36} />} label="Борис" hint="выбрать нельзя" checked={false} disabled onChange={() => {}} />
      </Sample>

      <Sample name="CheckLine">
        <CheckLine checked={checked} onChange={setChecked}>
          Дело из списка: текст переносится на столько строк, сколько нужно, а сделанное зачёркнуто
        </CheckLine>
        <CheckLine checked={!checked} onChange={(on) => setChecked(!on)}>
          Другое дело
        </CheckLine>
      </Sample>

      <Sample name="ListItem">
        <div className={s.list}>
          <ListItem
            selected={selected === 'one'}
            onClick={() => setSelected('one')}
            leading={<Avatar seed="alice" name="Алиса Кузнецова" />}
            title="Алиса Кузнецова"
            aside="14:05"
            subtitle={
              <>
                <ListItemAccent>Вы: </ListItemAccent>до встречи
              </>
            }
          />
          <ListItem
            selected={selected === 'two'}
            onClick={() => setSelected('two')}
            leading={<Avatar seed="bob" name="Борис" mail />}
            fresh
            title={
              <>
                Борис<ListItemNote> · yr8f4k…3j5k</ListItemNote>
              </>
            }
            aside="вчера"
            subtitle="Длинное последнее сообщение, которое не помещается в строку списка"
            trailing={<Counter>12</Counter>}
          />
          <ListItem
            selected={selected === 'three'}
            onClick={() => setSelected('three')}
            leading={<Avatar seed="yr8f4k3m" name="" />}
            title="yr8f4k…3j5k"
            aside=""
            subtitle="Собеседник ещё не вошёл"
          />
        </div>
      </Sample>

      <Sample name="ListHeading, ListItemMark">
        <div className={s.list}>
          <ListHeading>Сообщения</ListHeading>
          <ListItem
            selected={selected === 'found'}
            onClick={() => setSelected('found')}
            leading={<Avatar seed="alice" name="Алиса Кузнецова" />}
            title="Алиса Кузнецова"
            aside="5 декабря"
            subtitle={
              <>
                <ListItemAccent>Вы: </ListItemAccent>…встретимся у <ListItemMark>Павлик</ListItemMark>а в субботу
              </>
            }
          />
        </div>
      </Sample>

      <Sample name="Bubble, BubbleAuthor, BubbleText, BubbleMeta, BubbleTicks, ImageFrame" wide>
        <Wallpaper className={s.feed}>
          <div className={s.day}>
            <Pill>сегодня</Pill>
          </div>
          <Bubble side="in">
            <BubbleText>Чужое сообщение в середине пачки</BubbleText>
            <BubbleMeta>14:01</BubbleMeta>
          </Bubble>
          <Bubble side="in" tail>
            <BubbleText>Последнее в пачке: с «хвостиком». Длинный текст переносится на следующую строку внутри пузыря.</BubbleText>
            <BubbleMeta>14:02</BubbleMeta>
          </Bubble>
          <Bubble side="out">
            <BubbleText>Своё сообщение: ещё не дошло</BubbleText>
            <BubbleMeta>
              14:03
              <BubbleTicks state="sent" />
            </BubbleMeta>
          </Bubble>
          <Bubble side="out" tail marked>
            <Text as="div" tone="warning" size="xs">
              написано 13:40, пришло позже
            </Text>
            <BubbleText>Своё, с пометкой слева (marked)</BubbleText>
            <BubbleMeta>
              14:04
              <BubbleTicks state="fixed" />
            </BubbleMeta>
          </Bubble>
          <Bubble side="out" tail>
            <BubbleText>Прочитано: галочки другого цвета</BubbleText>
            <BubbleMeta>
              14:04
              <BubbleTicks state="read" />
            </BubbleMeta>
          </Bubble>
          <Bubble side="in" leading={null}>
            <BubbleAuthor seed="Алиса">Алиса</BubbleAuthor>
            <BubbleText>В группе: над первым в пачке имя автора</BubbleText>
            <BubbleMeta>14:03</BubbleMeta>
          </Bubble>
          <Bubble side="in" tail leading={<Avatar name="Алиса" seed="Алиса" size={34} />}>
            <BubbleText>У последнего — его кружок (leading)</BubbleText>
            <BubbleMeta>14:04</BubbleMeta>
          </Bubble>
          <Bubble side="in" plain>
            <img src={PICTURE} alt="Без пузыря (plain)" width={120} />
            <BubbleMeta overlay>14:05</BubbleMeta>
          </Bubble>
          <Bubble side="in" tail>
            <BubbleText jumbo>🔥👍</BubbleText>
            <BubbleMeta>14:05</BubbleMeta>
          </Bubble>
          <Bubble side="out" tail>
            <ImageFrame width={240} ratio="320 / 200">
              <img src={PICTURE} alt="Образец" onClick={() => setLightbox(true)} />
            </ImageFrame>
            <BubbleText>Картинка с подписью</BubbleText>
            <BubbleMeta>
              14:06
              <BubbleTicks state="fixed" />
            </BubbleMeta>
          </Bubble>
          <Bubble side="out" tail>
            <ImageFrame width={240} ratio="320 / 200" flush>
              <img src={PICTURE} alt="Образец" onClick={() => setLightbox(true)} />
            </ImageFrame>
            <BubbleText />
            <BubbleMeta overlay>
              14:06
              <BubbleTicks state="read" />
            </BubbleMeta>
          </Bubble>
          <Bubble side="in" tail>
            <ImageFrame width={240} ratio="320 / 200" flush>
              <img src={PICTURE} alt="Образец" onClick={() => setLightbox(true)} />
            </ImageFrame>
            <BubbleText />
            <BubbleMeta overlay>14:07</BubbleMeta>
          </Bubble>
          <Bubble side="in" tail>
            <ImageFrame width={240} ratio="320 / 200">
              <ImageFrameNote>Картинка загружается, 240 КБ</ImageFrameNote>
            </ImageFrame>
            <BubbleText>Картинки ещё нет</BubbleText>
            <BubbleMeta>14:08</BubbleMeta>
          </Bubble>
          <Bubble side="out" tail>
            <BubbleText>
              Link: <Link onOpen={nothing}>kot.example/cat</Link>, под текстом LinkCard
            </BubbleText>
            <LinkCard href="https://kot.example/cat" site="kot.example" title="Заголовок страницы" text="Описание страницы. Картинка шире 300 точек стоит под ним" image={{ url: PICTURE, width: 320, height: 200 }} onOpen={nothing} />
            <BubbleMeta>14:08</BubbleMeta>
          </Bubble>
          <Bubble side="in" tail>
            <BubbleText>
              <Mention strong>@Mention</Mention> — зовут вас, <Mention>@Mention</Mention> — другого. <Link onOpen={nothing}>kot.example</Link>
            </BubbleText>
            <LinkCard href="https://kot.example" site="kot.example" title="Картинка поменьше" text="Она стоит справа" image={{ url: PICTURE, width: 120, height: 120 }} onOpen={nothing} />
            <BubbleMeta>14:08</BubbleMeta>
          </Bubble>
          <Bubble
            side="in"
            tail
            action={
              <IconButton size="s" label="Кнопка при наведении (action)">
                <SmileIcon size={18} />
              </IconButton>
            }
            footer={
              <BubbleReactions>
                <Reaction src={PICTURE} count={2} active title="Своя среди них (active)" />
                <Reaction src={PICTURE} count={1} title="Реакция" />
              </BubbleReactions>
            }
          >
            <Quote seed="Алиса" title="Алиса" text="Quote: начало сообщения, на которое ответ, в одну строку" />
            <BubbleText>Ответ с цитатой, реакции под пузырём (footer), рядом кнопка — видна при наведении</BubbleText>
            <BubbleMeta>изменено 14:09</BubbleMeta>
          </Bubble>
          <Bubble side="out" tail flash footer={<BubbleReactions><Reaction src={PICTURE} count={1} active /></BubbleReactions>}>
            <Quote seed={null} title="Вы" text="Цитата своего сообщения" />
            <BubbleText>Своё, подсвечено (flash): к нему перешли по цитате</BubbleText>
            <BubbleMeta>
              14:10
              <DoubleCheckIcon />
            </BubbleMeta>
          </Bubble>
        </Wallpaper>
      </Sample>

      <Sample name="Middle">
        <Wallpaper className={s.middle}>
          <Middle above={<Pill>above: прямо над содержимым</Pill>}>
            <Card variant="elevated">Содержимое посередине</Card>
          </Middle>
        </Wallpaper>
      </Sample>

      <Sample name="Pill, Wallpaper">
        <Wallpaper className={s.wall}>
          <Pill as="p">Надпись поверх обоев</Pill>
          <Pill as="p" weight="normal">
            Та же надпись обычным начертанием
          </Pill>
          <Pill as="p" weight="normal" size="m">
            Надпись размером с обычный текст (size m)
          </Pill>
        </Wallpaper>
      </Sample>

      <Sample name="Notice, Banner">
        <Notice>plain: сообщение во всю ширину колонки</Notice>
        <Notice tone="accent">accent: пояснение</Notice>
        <Notice tone="warning">warning: напоминание</Notice>
        <Notice tone="danger">danger: запрет</Notice>
        <Banner>Banner: приложение не может работать дальше</Banner>
      </Sample>

      <Sample name="Bar, Thumbnail">
        <Bar as="header" edge="bottom" height="bar" className={s.bar}>
          <Text as="span" weight="bold">
            Шапка (height bar, edge bottom)
          </Text>
        </Bar>
        <Bar edge="top" className={s.bar}>
          <Thumbnail src={PICTURE} />
          <Text as="span">Полоска с картинкой (edge top)</Text>
        </Bar>
        <Bar as="footer" edge="top" align="end" className={s.bar}>
          <IconButton label="Картинка">
            <AttachIcon />
          </IconButton>
          <TextArea variant="plain" rows={2} placeholder="align end: кнопки стоят по нижнему краю" />
          <IconButton label="Отправить" tone="accent">
            <SendIcon />
          </IconButton>
        </Bar>
      </Sample>

      <Sample name="Card">
        <Card>outlined</Card>
        <Card tone="warning" className={s.gap}>
          outlined, tone warning
        </Card>
        <Wallpaper className={s.wall}>
          <Card variant="elevated">elevated: карточка посреди экрана</Card>
        </Wallpaper>
      </Sample>

      <Sample name="Popover, TileButton">
        <Popover className={s.popover}>
          <Row>
            {['🙂', '👍', '❤️'].map((icon) => (
              <TileButton key={icon} size="s" selected={tab === icon} className={s.tile} onClick={() => setTab(icon)}>
                {icon}
              </TileButton>
            ))}
          </Row>
          <div className={s.tiles}>
            {['😀', '😂', '🥰', '😎', '🤔', '😴', '🔥', '🎉'].map((emoji) => (
              <TileButton key={emoji}>{emoji}</TileButton>
            ))}
          </div>
        </Popover>
      </Sample>

      <Sample name="MenuItem, MenuMark">
        <div className={s.list}>
          <MenuItem icon={<NewChatIcon />} label="Пункт меню" />
          <MenuItem icon={<DevicesIcon />} label="С отметкой" trailing={<MenuMark title="Требует внимания" />} />
          <MenuItem icon={<MoonIcon />} label="С переключателем" trailing={<Switch checked />} />
          <MenuItem icon={<InviteIcon />} label="Выключенный" disabled />
          <MenuItem icon={<BellIcon />} label="С пояснением" hint="Мелкая строка под подписью" />
        </div>
      </Sample>

      <Sample name="ContextMenu, MenuTiles">
        <Button variant="soft" onClick={(evt) => setMenu({ x: evt.clientX, y: evt.clientY })}>
          Открыть меню у места нажатия
        </Button>
        {menu !== null && (
          <ContextMenu x={menu.x} y={menu.y} onClose={closeMenu}>
            <MenuTiles>
              {['👍', '❤️', '😂'].map((icon) => (
                <TileButton key={icon} size="s" onClick={closeMenu}>
                  {icon}
                </TileButton>
              ))}
            </MenuTiles>
            <MenuItem icon={<ReplyIcon />} label="Ответить" onClick={closeMenu} />
            <MenuItem icon={<CopyIcon />} label="Копировать текст" onClick={closeMenu} />
            <MenuItem icon={<TrashIcon />} label="Удалить" onClick={closeMenu} />
          </ContextMenu>
        )}
      </Sample>

      <Sample name="Dialog, Drawer, Lightbox">
        <Row>
          <Button variant="soft" data-testid="kit-open-dialog" onClick={() => setDialog(true)}>
            Открыть Dialog
          </Button>
          <Button variant="soft" data-testid="kit-open-question" onClick={() => setQuestion(true)}>
            Открыть Dialog size s
          </Button>
          <Button variant="soft" data-testid="kit-open-drawer" onClick={() => setDrawer(true)}>
            Открыть Drawer
          </Button>
          <Button variant="soft" data-testid="kit-open-lightbox" onClick={() => setLightbox(true)}>
            Открыть Lightbox
          </Button>
        </Row>
      </Sample>

      <Sample name="Значки" wide>
        <div className={s.icons}>
          {ICONS.map(([name, icon]) => (
            <div key={name} className={s.icon}>
              {icon}
              <Text as="span" tone="muted" size="xs">
                {name}
              </Text>
            </div>
          ))}
        </div>
      </Sample>

      {dialog && (
        <Dialog title="Dialog" onClose={closeDialog}>
          <Field label="Поле в диалоге" htmlFor="kit-dialog-input" hint="Закрывается крестиком, нажатием мимо и клавишей Esc.">
            <Input block id="kit-dialog-input" autoFocus placeholder="Текст" />
          </Field>
          <DialogActions>
            <Button variant="soft" onClick={closeDialog}>
              Отмена
            </Button>
            <Button onClick={closeDialog}>Готово</Button>
          </DialogActions>
        </Dialog>
      )}
      {question && (
        <Dialog title="Dialog size s" size="s" onClose={closeQuestion}>
          <Text>Короткий вопрос. Курсор стоит на «Отмене», а не на опасной кнопке.</Text>
          <DialogActions>
            <Button variant="soft" autoFocus onClick={closeQuestion}>
              Отмена
            </Button>
            <Button variant="danger" onClick={closeQuestion}>
              Удалить
            </Button>
          </DialogActions>
        </Dialog>
      )}
      {drawer && (
        <Drawer label="Drawer" onClose={closeDrawer} data-testid="kit-drawer">
          <div className={s.drawerHead}>
            <Avatar seed="alice" name="Алиса Кузнецова" size={56} />
          </div>
          <MenuItem icon={<PersonIcon />} label="Пункт меню" onClick={closeDrawer} />
          <MenuItem icon={<PencilIcon />} label="Ещё один" onClick={closeDrawer} />
          <MenuItem icon={<InfoIcon />} label="И ещё" onClick={closeDrawer} />
        </Drawer>
      )}
      {lightbox && (
        <Lightbox
          src={PICTURE}
          alt="Образец"
          onClose={closeLightbox}
          data-testid="kit-lightbox"
          actions={
            <>
              <Pill>Что получилось</Pill>
              <IconButton tone="scrim" size="l" label="Копировать картинку">
                <CopyIcon />
              </IconButton>
              <IconButton tone="scrim" size="l" label="Сохранить как…">
                <DownloadIcon />
              </IconButton>
            </>
          }
        />
      )}
    </div>
  )
}
