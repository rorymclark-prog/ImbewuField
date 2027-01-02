import { initializeApp } from 'firebase/app';
import { getReactNativePersistence, initializeAuth, type User } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore/lite';
import * as SecureStore from 'expo-secure-store';
import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import { syncWithCloud } from './remote.ts';
import type { Journal } from './store.ts';

const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};
const app = config.apiKey && config.projectId && config.appId ? initializeApp(config) : null;
const keyOf = (key: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, key);
const persistence = {
  getItem: async (key: string) => SecureStore.getItemAsync(await keyOf(key)),
  setItem: async (key: string, value: string) =>
    SecureStore.setItemAsync(await keyOf(key), value, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
  removeItem: async (key: string) => SecureStore.deleteItemAsync(await keyOf(key)),
};
export const auth = app ? initializeAuth(app, { persistence: getReactNativePersistence(persistence) }) : null;
export const db = app ? getFirestore(app) : null;
export const accountKey = (user: User | null) =>
  user ? JSON.stringify([config.projectId, user.uid]) : 'local';

export async function refresh(user: User, journal: Journal, active: () => boolean) {
  if (!db) throw Error('Cloud is unavailable');
  const current = () => active() && auth?.currentUser === user;
  return syncWithCloud(db, user.uid, journal, current);
}
