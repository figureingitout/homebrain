// The PC helper, as the app uses it. The sign-in token stays in this iPhone's Keychain.
import * as SecureStore from 'expo-secure-store';
import { fetch as streamingFetch } from 'expo/fetch';
import { createHelperClient } from './helperClient';
import { loadSettings } from './storage';

const KEY = 'homebrain.helper';
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export const { helperFetch, helperJson, helperRequest, pair, unpair, helperStatus } = createHelperClient({
  getAddress: async () => (await loadSettings()).address,
  fetchFn: streamingFetch,
  store: {
    get: () => SecureStore.getItemAsync(KEY, options),
    set: (v) => SecureStore.setItemAsync(KEY, v, options),
    remove: () => SecureStore.deleteItemAsync(KEY, options),
  },
});
