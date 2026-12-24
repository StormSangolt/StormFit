import Storage from 'expo-sqlite/kv-store';
import { createContext, type ReactNode, useContext, useMemo, useSyncExternalStore } from 'react';

import { WEIGHT_UNITS, type WeightUnit } from './weight';

export type ThemeMode = 'system' | 'light' | 'dark';
export type AccentName = 'blue' | 'petrol' | 'flame' | 'plum';

export const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark'];
export const ACCENT_NAMES: readonly AccentName[] = ['blue', 'petrol', 'flame', 'plum'];

export interface AppPreferences {
  themeMode: ThemeMode;
  accent: AccentName;
  weightUnit: WeightUnit;
  /** Whether the rest timer plays a notification sound/alert when rest ends. */
  restSoundEnabled: boolean;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  themeMode: 'system',
  accent: 'blue',
  weightUnit: 'kg',
  restSoundEnabled: true,
};

/** Minimal synchronous key-value store interface so tests can inject an in-memory map. */
export interface KeyValueStore {
  getItemSync(key: string): string | null;
  setItemSync(key: string, value: string): void;
}

const KEYS = {
  themeMode: 'settings.themeMode',
  accent: 'settings.accent',
  weightUnit: 'settings.weightUnit',
  restSoundEnabled: 'settings.restSoundEnabled',
} as const;

function parseEnum<T extends string>(raw: string | null, allowed: readonly T[], fallback: T): T {
  return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

function parseBool(raw: string | null, fallback: boolean): boolean {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

/** Emerald was replaced by the near-identical petrol (#234). */
function renamedAccent(raw: string | null): string | null {
  return raw === 'emerald' ? 'petrol' : raw;
}

export function readPreferences(store: KeyValueStore): AppPreferences {
  return {
    themeMode: parseEnum(store.getItemSync(KEYS.themeMode), THEME_MODES, DEFAULT_PREFERENCES.themeMode),
    accent: parseEnum(renamedAccent(store.getItemSync(KEYS.accent)), ACCENT_NAMES, DEFAULT_PREFERENCES.accent),
    weightUnit: parseEnum(store.getItemSync(KEYS.weightUnit), WEIGHT_UNITS, DEFAULT_PREFERENCES.weightUnit),
    restSoundEnabled: parseBool(store.getItemSync(KEYS.restSoundEnabled), DEFAULT_PREFERENCES.restSoundEnabled),
  };
}

export interface PreferencesStore {
  get(): AppPreferences;
  set(patch: Partial<AppPreferences>): void;
  subscribe(listener: () => void): () => void;
}

export function createPreferencesStore(kv: KeyValueStore): PreferencesStore {
  let current = readPreferences(kv);
  const listeners = new Set<() => void>();

  return {
    get: () => current,
    set: (patch) => {
      const next: AppPreferences = { ...current, ...patch };
      if (patch.themeMode !== undefined) kv.setItemSync(KEYS.themeMode, next.themeMode);
      if (patch.accent !== undefined) kv.setItemSync(KEYS.accent, next.accent);
      if (patch.weightUnit !== undefined) kv.setItemSync(KEYS.weightUnit, next.weightUnit);
      if (patch.restSoundEnabled !== undefined) kv.setItemSync(KEYS.restSoundEnabled, String(next.restSoundEnabled));
      current = next;
      listeners.forEach((fn) => fn());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The app's persistent key-value store (expo-sqlite/kv-store); survives the app being killed. */
export const expoKvStore: KeyValueStore = {
  getItemSync: (key) => {
    try {
      return Storage.getItemSync(key);
    } catch {
      return null;
    }
  },
  setItemSync: (key, value) => {
    try {
      Storage.setItemSync(key, value);
    } catch {
      // Best effort: in-memory state still updates even if storage is unavailable in tests.
    }
  },
};

export const defaultPreferencesStore = createPreferencesStore(expoKvStore);

const PreferencesContext = createContext<PreferencesStore>(defaultPreferencesStore);

export function PreferencesProvider({
  store = defaultPreferencesStore,
  children,
}: {
  store?: PreferencesStore;
  children: ReactNode;
}) {
  return <PreferencesContext.Provider value={store}>{children}</PreferencesContext.Provider>;
}

export interface UsePreferencesResult {
  preferences: AppPreferences;
  setPreferences: (patch: Partial<AppPreferences>) => void;
}

export function usePreferences(): UsePreferencesResult {
  const store = useContext(PreferencesContext);
  const preferences = useSyncExternalStore(store.subscribe, store.get, store.get);
  return useMemo(() => ({ preferences, setPreferences: store.set }), [preferences, store]);
}
