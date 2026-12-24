import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';

export async function saveStorageItem(key: string, value: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Preferences.set({ key, value });
  } else {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore quota errors gracefully
    }
  }
}

export async function loadStorageItem(key: string): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    const { value } = await Preferences.get({ key });
    return value;
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function removeStorageItem(key: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Preferences.remove({ key });
  } else {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}
