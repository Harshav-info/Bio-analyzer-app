// Web auth session storage.
// Uses the browser's localStorage, guarded so it is safe if `window` is absent
// (for example during static rendering).
const hasLocalStorage = (): boolean =>
  typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

export const authStorage = {
  getItem: async (key: string): Promise<string | null> =>
    hasLocalStorage() ? window.localStorage.getItem(key) : null,
  setItem: async (key: string, value: string): Promise<void> => {
    if (hasLocalStorage()) window.localStorage.setItem(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (hasLocalStorage()) window.localStorage.removeItem(key);
  },
};
