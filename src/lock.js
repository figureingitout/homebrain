// The Face ID lock. It covers the app whenever HomeBrain leaves the screen.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, StyleSheet, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Icon, Pill, T } from './ui';
import { useTheme } from './theme';

// Falls back to the iPhone passcode, so a failed face scan can't lock the owner out.
export const confirmOwner = async (promptMessage) => (await LocalAuthentication.authenticateAsync({ promptMessage })).success;
export const lockAvailable = async () => (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;

// `enabled` is undefined until settings have loaded.
// locked: Face ID is needed. covered: only hides the screen, so the app switcher doesn't show a chat.
export function useLock(enabled) {
  const [locked, setLocked] = useState(true);
  const [covered, setCovered] = useState(false);
  const asking = useRef(false);
  const askNext = useRef(false); // ask as soon as the app is in front
  const on = useRef(enabled);
  on.current = enabled;

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      // If the passcode was removed from the iPhone there is nothing to check, so don't trap the owner.
      if (!(await lockAvailable()) || (await confirmOwner('Unlock HomeBrain'))) setLocked(false);
    } catch { /* Stays locked. The Unlock button tries again. */ } finally { asking.current = false; }
  }, []);

  const loaded = enabled !== undefined;
  useEffect(() => {
    if (!loaded) return;
    if (!on.current) setLocked(false);
    else if (AppState.currentState === 'active') unlock();
    else askNext.current = true;
  }, [loaded, unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (!on.current) return setCovered(false);
      setCovered(state !== 'active');
      // The Face ID prompt itself makes the app inactive. Only going to the background locks it.
      if (state === 'background') { askNext.current = true; Keyboard.dismiss(); setLocked(true); }
      if (state === 'active' && askNext.current) { askNext.current = false; unlock(); }
    });
    return () => sub.remove();
  }, [unlock]);

  return { locked: !loaded || (enabled && locked), covered: !!enabled && covered, unlock };
}

export function LockScreen({ locked, onUnlock }) {
  const t = useTheme();
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', gap: 18 }]}>
      <Icon name="lock" size={44} color={t.acc} />
      <T head>HomeBrain</T>
      {locked && <Pill main title="Unlock" onPress={onUnlock} />}
    </View>
  );
}
