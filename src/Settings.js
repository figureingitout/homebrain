import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_RULES } from './storage';
import { Pill, T } from './ui';
import { useTheme } from './theme';

export function Row({ name, value, onPress, first }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderTopColor: t.line, opacity: pressed ? 0.6 : 1 })}>
      <T>{name}</T><T mut numberOfLines={1} style={{ flexShrink: 1 }}>{value}</T>
    </Pressable>
  );
}

export function Group({ title, note, children }) {
  return (
    <View style={{ gap: 6 }}>
      {!!title && <T bold accessibilityRole="header">{title}</T>}
      {!!note && <T mut style={{ fontSize: 15, lineHeight: 21 }}>{note}</T>}
      {children}
    </View>
  );
}

export function Settings({ settings, update, pc, model, onPc, onModels, onConnect, onLock, onClose, facts, onMemory, onSearch, onBackup, onNotify, onBriefing, onWatch, onControl }) {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const card = { backgroundColor: t.surf, borderRadius: 20, paddingHorizontal: 16 };
  const field = { color: t.ink, backgroundColor: t.surf, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 14, fontSize: 17 };
  const keys = { placeholderTextColor: t.mut, keyboardAppearance: t.dark ? 'dark' : 'light' };
  return (
    <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, paddingTop: inset.top }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 8, paddingVertical: 4 }}>
        <T head accessibilityRole="header">Settings</T>
        <Pressable accessibilityRole="button" onPress={onClose} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}><T bold>Done</T></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 24, paddingBottom: inset.bottom + 40 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
        <View style={card}>
          <Row first name="Your PC" value={pc} onPress={onPc} />
          <Row name="Model" value={model} onPress={onModels} />
          <Row name="Web search" value={settings.search ? 'On in new chats' : 'Off in new chats'} onPress={onSearch} />
          <Row name="Memory" value={!settings.memory ? 'Off' : facts === 1 ? '1 fact' : facts + ' facts'} onPress={onMemory} />
          <Row name="Chat backup" value={settings.backup ? 'On' : 'Off'} onPress={onBackup} />
          <Row name="Daily briefing" value="" onPress={onBriefing} />
          <Row name="Watch and tell me" value="" onPress={onWatch} />
          <Row name="Notifications" value={settings.notify ? 'On' : 'Off'} onPress={onNotify} />
          <Row name="PC control" value="" onPress={onControl} />
        </View>
        <Group title="PC address" note="The Tailscale address of your PC, ending in :11434.">
          <TextInput accessibilityLabel="PC address" style={field} {...keys} value={settings.address} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go"
            placeholder="http://100.x.y.z:11434" onChangeText={(address) => update({ address })} onSubmitEditing={onConnect} />
          <View style={{ flexDirection: 'row' }}><Pill title="Connect" onPress={onConnect} height={44} /></View>
        </Group>
        <Group title="Your name">
          <TextInput accessibilityLabel="Your name" style={field} {...keys} value={settings.you} autoCorrect={false} placeholder="Used in the greeting" onChangeText={(you) => update({ you })} />
        </Group>
        <Group title="House rules" note="Your model reads these before every chat.">
          <TextInput accessibilityLabel="House rules" style={[field, { minHeight: 170, textAlignVertical: 'top', fontSize: 16, lineHeight: 23 }]} {...keys} multiline value={settings.rules} onChangeText={(rules) => update({ rules })} />
          {settings.rules !== DEFAULT_RULES && <View style={{ flexDirection: 'row' }}><Pill title="Restore the original rules" onPress={() => update({ rules: DEFAULT_RULES })} height={44} /></View>}
        </Group>
        <Group title="Privacy">
          <View style={[card, { minHeight: 64, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
            <View style={{ flex: 1 }}><T>Lock with Face ID</T><T mut style={{ fontSize: 15, lineHeight: 20 }}>Asks for your face each time you open HomeBrain</T></View>
            <Switch accessibilityLabel="Lock with Face ID" value={!!settings.faceId} onValueChange={onLock} trackColor={{ true: t.acc }} />
          </View>
        </Group>
        <Group title="Appearance">
          <View style={{ flexDirection: 'row', gap: 4, padding: 5, borderRadius: 27, backgroundColor: t.surf }}>
            {[['auto', 'Auto'], ['evening', 'Evening'], ['daylight', 'Daylight']].map(([id, name]) => (
              <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: settings.look === id }} onPress={() => update({ look: id })}
                style={{ flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: settings.look === id ? t.raise : 'transparent' }}>
                <T bold style={{ fontSize: 16 }}>{name}</T>
              </Pressable>
            ))}
          </View>
        </Group>
        <T mut style={{ fontSize: 15, lineHeight: 21 }}>Chats are saved on this phone. Questions go only to your PC. When web search is on, search words also go to Ollama's search service.</T>
      </ScrollView>
    </View>
  );
}
