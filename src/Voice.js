import { useEffect, useRef, useState } from 'react';
import { Animated, Linking, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExpoSpeechRecognitionModule as Speech, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { Pill, T } from './ui';
import { useTheme } from './theme';

// Turns speech into a question. onSend gets the words; onType hands them to the message box instead.
export function Voice({ onSend, onType }) {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const [words, setWords] = useState('');
  const [state, setState] = useState('starting'); // 'starting' | 'listening' | 'done' | 'blocked' | 'failed'
  const [local, setLocal] = useState(true);
  const level = useRef(new Animated.Value(0.3)).current;
  // The words settled so far, and the ones still being worked out.
  const settled = useRef('');

  async function listen() {
    settled.current = '';
    setWords('');
    try {
      const ok = await Speech.requestPermissionsAsync();
      if (!ok.granted) return setState('blocked');
      const onDevice = Speech.supportsOnDeviceRecognition();
      setLocal(onDevice);
      Speech.start({ lang: Intl.DateTimeFormat().resolvedOptions().locale || 'en-US', interimResults: true, continuous: true, addsPunctuation: true, requiresOnDeviceRecognition: onDevice, volumeChangeEventOptions: { enabled: true, intervalMillis: 120 } });
    } catch {
      setState('failed');
    }
  }
  useEffect(() => { listen(); return () => { try { Speech.abort(); } catch {} }; }, []);

  useSpeechRecognitionEvent('start', () => setState('listening'));
  useSpeechRecognitionEvent('result', (e) => {
    const said = (e.results[0]?.transcript || '').trim();
    const all = [settled.current, said].filter(Boolean).join(' ');
    if (e.isFinal) settled.current = all;
    setWords(all);
  });
  useSpeechRecognitionEvent('volumechange', (e) => {
    Animated.timing(level, { toValue: Math.max(0.25, Math.min(1, (e.value + 2) / 9)), duration: 110, useNativeDriver: true }).start();
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (e.error === 'aborted') return;
    setState(e.error === 'not-allowed' ? 'blocked' : e.error === 'no-speech' ? 'done' : 'failed');
  });
  useSpeechRecognitionEvent('end', () => setState((s) => (s === 'listening' ? 'done' : s)));

  const title = { starting: 'One moment', listening: 'Listening', done: words ? 'Got it' : "I didn't hear anything", blocked: 'The microphone is off', failed: "Voice isn't working" }[state];
  const note = state === 'blocked' ? 'HomeBrain needs the microphone and speech recognition. You can turn them on in iPhone Settings.'
    : state === 'failed' ? 'Try once more, or type your question instead.' : words || (state === 'listening' ? 'Ask your question.' : '');
  return (
    <View accessibilityViewIsModal onAccessibilityEscape={() => onType(words)} style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, alignItems: 'center', paddingTop: inset.top + 40, paddingHorizontal: 24, paddingBottom: inset.bottom + 12 }]}>
      <View style={{ width: 230, height: 230 }}>
        <Svg width={230} height={230} viewBox="0 0 250 250">
          <Path d="M12 116 125 18l113 98v106a16 16 0 0 1-16 16H28a16 16 0 0 1-16-16Z" fill={t.wall} />
          <Path d="M4 118 125 12l121 106-11 13L125 35 15 131Z" fill={t.roof} />
          <Rect x={62} y={112} width={126} height={92} rx={10} fill={state === 'listening' ? t.lit : t.unlit} />
        </Svg>
        {state === 'listening' && (
          <View style={{ position: 'absolute', left: 57, top: 103, width: 116, height: 85, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            {[30, 52, 70, 46, 28].map((h, i) => <Animated.View key={i} style={{ width: 8, height: h, borderRadius: 4, backgroundColor: t.accInk, transform: [{ scaleY: level }] }} />)}
          </View>
        )}
      </View>
      <T head accessibilityLiveRegion="polite" style={{ fontSize: 34, lineHeight: 40, marginTop: 26, textAlign: 'center' }}>{title}</T>
      <Animated.ScrollView style={{ flex: 1, marginVertical: 12 }}><T mut={!words} style={{ fontSize: 20, lineHeight: 28, textAlign: 'center' }}>{note}</T></Animated.ScrollView>
      {!local && <T mut style={{ fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 12 }}>This iPhone sends your voice to Apple to turn it into text.</T>}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pill grow height={56} title={words ? 'Edit first' : 'Type instead'} onPress={() => onType(words)} />
        {state === 'blocked' ? <Pill grow main height={56} title="Open Settings" onPress={() => Linking.openSettings()} />
          : words ? <Pill grow main height={56} title="Send" onPress={() => onSend(words)} />
            : (state === 'done' || state === 'failed') && <Pill grow main height={56} title="Try again" onPress={() => { setState('starting'); listen(); }} />}
      </View>
    </View>
  );
}
