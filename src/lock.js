// The Face ID lock. It covers the app, including open sheets, whenever HomeBrain leaves the screen.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

// Falls back to the iPhone passcode, so a failed face scan can't lock the owner out.
export async function confirmOwner(promptMessage) {
  const result = await LocalAuthentication.authenticateAsync({ promptMessage });
  return result.success;
}

export async function lockAvailable() {
  return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
}

// `enabled` is undefined until settings have loaded, and nothing private may show before that.
// `locked`: ask for Face ID. `covered`: only hide the screen, for the app switcher.
export function useLock(enabled) {
  const [locked, setLocked] = useState(true);
  const [covered, setCovered] = useState(false);
  const asking = useRef(false);
  const on = useRef(enabled);
  on.current = enabled;

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      // With no passcode on the iPhone there is nothing to check against, so don't trap the owner.
      if (!(await lockAvailable()) || (await confirmOwner('Unlock HomeBrain'))) setLocked(false);
    } catch { /* Stays locked. The Unlock button tries again. */ } finally { asking.current = false; }
  }, []);

  const ready = enabled !== undefined;
  useEffect(() => {
    if (!ready) return;
    if (!on.current) setLocked(false);
    else if (AppState.currentState === 'active') unlock();
  }, [ready, unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (!on.current) { setCovered(false); return; }
      // The Face ID prompt itself makes the app inactive, so only leaving for real locks it.
      setCovered(state !== 'active');
      if (state === 'background') setLocked(true);
    });
    return () => sub.remove();
  }, []);

  // Coming back: ask right away instead of making the person tap.
  const wasLocked = useRef(false);
  useEffect(() => {
    if (enabled && locked && !covered && wasLocked.current && AppState.currentState === 'active') unlock();
    wasLocked.current = covered && locked;
  }, [enabled, locked, covered, unlock]);

  return { locked: !ready || (enabled && locked), covered: !!enabled && covered, unlock };
}
