// Native (Android / iOS) auth session storage.
// Uses the SQLite-backed key-value store from expo-sqlite, which exposes an
// AsyncStorage-compatible API (getItem / setItem / removeItem).
import Storage from 'expo-sqlite/kv-store';

export const authStorage = Storage;
