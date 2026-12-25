import { StyleSheet, View } from 'react-native'
import { arrangeTabs, MAX_TABS, moveTab, TAB_ALL, tabRow, type TabLayout } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { useKot } from '~/entities/messenger'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, IconButton, Page, Row, Text } from '~/shared/ui'

// Все вкладки по порядку: «Все» всегда первая, готовые можно спрятать, свои — изменить, и все, кроме «Все», —
// переставить стрелками. Каждое изменение сразу уходит на все свои устройства
export function TabsPage({ navigation }: ScreenProps<'Tabs'>) {
  const { tabs } = useKot()
  return (
    <Page title={t('Вкладки')} onBack={navigation.goBack} testID="tabs-page">
      {tabs === null ? <Text tone="muted">{t('Загружаем…')}</Text> : <List layout={tabs} onEdit={(id) => navigation.navigate('Tab', { id })} />}
    </Page>
  )
}

function List({ layout, onEdit }: { layout: TabLayout; onEdit: (id: string | null) => void }) {
  const { busy, error, run } = useAction()
  const { order, hidden } = layout
  const move = (id: string, by: -1 | 1) => () => {
    const next = order[order.indexOf(id) + by]
    if (next !== undefined) void run(() => arrangeTabs(moveTab(order, id, next, by < 0), hidden))
  }
  return (
    <>
      <Text size="s" tone="muted" style={s.words}>
        {t('Вкладки и их порядок одинаковы на всех ваших устройствах. Собеседники их не видят.')}
      </Text>
      {tabRow(layout, true).map((entry) => {
        const { id, custom, label } = entry
        const at = order.indexOf(id)
        const shown = !hidden.includes(id)
        return (
          <View key={id} style={s.item} testID="tabs-item">
            <View style={[s.name, !shown && s.hidden]}>
              <Text numberOfLines={1}>{label}</Text>
              <Text size="s" tone="muted">
                {id === TAB_ALL ? t('всегда первая') : custom !== null ? t('своя') : shown ? t('готовая') : t('спрятана')}
              </Text>
            </View>
            {id !== TAB_ALL && (
              <>
                {custom === null ? (
                  <IconButton
                    name={shown ? 'Show' : 'Hide'}
                    label={shown ? t('Спрятать вкладку «{name}»', { name: label }) : t('Показывать вкладку «{name}»', { name: label })}
                    testID={'tabs-show-' + id}
                    disabled={busy}
                    onPress={() => run(() => arrangeTabs(order, shown ? [...hidden, id] : hidden.filter((one) => one !== id)))}
                  />
                ) : (
                  <IconButton name="Pencil" label={t('Изменить вкладку «{name}»', { name: label })} testID="tabs-edit" onPress={() => onEdit(id)} />
                )}
                <IconButton name="ChevronUp" label={t('«{name}» выше', { name: label })} testID="tabs-up" disabled={busy || at <= 0} onPress={move(id, -1)} />
                <IconButton name="ChevronDown" label={t('«{name}» ниже', { name: label })} testID="tabs-down" disabled={busy || at >= order.length - 1} onPress={move(id, 1)} />
              </>
            )}
          </View>
        )
      })}
      {error !== null && <ErrorText testID="tabs-error">{error}</ErrorText>}
      <Row>
        <Button icon="NewTab" testID="tabs-new" disabled={layout.tabs.length >= MAX_TABS} onPress={() => onEdit(null)}>
          {t('Новая вкладка')}
        </Button>
      </Row>
    </>
  )
}

const s = StyleSheet.create({
  words: { marginBottom: 8 },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 60 },
  name: { flex: 1, gap: 2 },
  hidden: { opacity: 0.55 }
})
