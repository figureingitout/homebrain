import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HEAD, useTheme } from './theme';

const PATHS = {
  menu: 'M3 8h18M3 16h11',
  compose: 'M12 5H6.5A2.5 2.5 0 0 0 4 7.500v10A2.500 2.500 0 0 0 6.500 20h10a2.500 2.500 0 0 0 2.500-2.500V12M10 14l.5-2.800L18.200 3.500l2.300 2.300-7.700 7.700Z',
  plus: 'M12 5v14M5 12h14',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  wave: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10.500v3',
  chevron: 'M7 10l5 5 5-5',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4l3 2',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3ZM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z',
  copy: 'M9 9h11v11H9ZM15 9V4H4v11h5',
  speaker: 'M4 10v4h3.500l5 4V6l-5 4ZM16 9a4.200 4.200 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11',
  retry: 'M19.500 12a7.500 7.500 0 1 1-2.300-5.400L19.500 9M19.500 4v5h-5',
  search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM15.500 15.500 20 20',
  sliders: 'M4 8h9M18 8h2M4 16h2M11 16h9M15.500 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5ZM8.500 13.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z',
  close: 'M6 6l12 12M18 6 6 18',
  file: 'M6 3.500h8l4 4v13H6ZM14 3.500v4h4M9 12h6M9 16h6',
  folder: 'M3 6h6l2 2.500h10V19H3Z',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.500 20c.8-3.600 3.800-5.500 7.500-5.500s6.700 1.900 7.500 5.500',
  lock: 'M6 11h12v9H6ZM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  check: 'M5 12.500l4.500 4.500L19 7.500',
};

export function Icon({ name, size = 24, color }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={name === 'stop' ? 'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z' : PATHS[name]}
        fill={name === 'stop' ? color || t.ink : 'none'} stroke={name === 'stop' ? 'none' : color || t.ink}
        strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// One text component, so every word gets the theme's color and grows with the iPhone's text size.
export function T({ style, mut, bold, head, ...props }) {
  const t = useTheme();
  return <Text maxFontSizeMultiplier={1.6} {...props} style={[{ color: mut ? t.mut : t.ink, fontSize: 17, lineHeight: 25 }, bold && { fontWeight: '600' }, head && { fontFamily: HEAD, fontSize: 28, lineHeight: 34 }, style]} />;
}

export function IconButton({ icon, label, onPress, bg, color, size = 44, iconSize = 22, disabled }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={iconSize} color={color} />
    </Pressable>
  );
}

export function Pill({ title, onPress, main, grow, height = 48 }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [{ minHeight: height, paddingHorizontal: 22, borderRadius: height / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? t.acc : t.raise, opacity: pressed ? 0.7 : 1 }, grow && { flex: 1 }]}>
      <T bold style={main && { color: t.accInk }}>{title}</T>
    </Pressable>
  );
}

// Slides its content in from the left or the bottom over a dimmed screen. These are plain views and not
// Modals, because iOS drops a Modal that opens while another one is closing.
export function Overlay({ from = 'bottom', onClose, label, children }) {
  const t = useTheme();
  const move = useRef(new Animated.Value(1)).current;
  const [still, setStill] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (!live) return;
      setStill(on);
      Animated.timing(move, { toValue: 0, duration: on ? 0 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    });
    return () => { live = false; };
  }, []);
  const shift = move.interpolate({ inputRange: [0, 1], outputRange: [0, still ? 0 : from === 'left' ? -330 : 340] });
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.veil, opacity: move.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <Animated.View pointerEvents="box-none" style={[{ flex: 1 }, from === 'left' ? { flexDirection: 'row', transform: [{ translateX: shift }] } : { justifyContent: 'flex-end', transform: [{ translateY: shift }] }]}>
        {children}
      </Animated.View>
    </View>
  );
}

// rows: { name, note, tag, go, hold }
export function Sheet({ title, note, rows, onClose, children }) {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  return (
    <Overlay onClose={onClose} label="Close">
      <View style={{ backgroundColor: t.surf, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 22, paddingBottom: inset.bottom + 10, maxHeight: '82%' }}>
        <T head style={{ fontSize: 24, lineHeight: 30 }} accessibilityRole="header">{title}</T>
        {!!note && <T mut style={{ fontSize: 15, lineHeight: 21, marginTop: 4 }}>{note}</T>}
        <Animated.ScrollView style={{ flexGrow: 0, marginTop: 8 }} bounces={false}>
          {rows.map(({ key, ...r }) => <SheetRow key={key || r.name} {...r} />)}
          {children}
        </Animated.ScrollView>
      </View>
    </Overlay>
  );
}

export function SheetRow({ name, note, tag, bad, quiet, go, hold }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole={go ? 'button' : undefined} disabled={!go} onPress={go} onLongPress={hold}
      style={({ pressed }) => ({ minHeight: 64, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flex: 1 }}>
        <T bold>{name}</T>
        {!!note && <T mut style={{ fontSize: 15, lineHeight: 20 }}>{note}</T>}
      </View>
      {!!tag && <T bold style={{ fontSize: 15, color: bad ? t.bad : quiet ? t.mut : t.good }}>{tag}</T>}
    </Pressable>
  );
}
