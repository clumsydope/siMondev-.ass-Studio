'use client';

import { useSyncExternalStore } from 'react';

export type WorkbenchTheme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'assStudio.theme.v1';
const THEME_EVENT = 'ass-workbench-theme-change';

let initializedFromStorage = false;

export function applyWorkbenchTheme(theme: WorkbenchTheme, persist = true): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', theme === 'dark');
  }
  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage write failures
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(THEME_EVENT));
  }
}

function getThemeSnapshot(): WorkbenchTheme {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function getServerThemeSnapshot(): WorkbenchTheme {
  return 'dark';
}

function subscribeTheme(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  if (!initializedFromStorage) {
    initializedFromStorage = true;
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        const current = getThemeSnapshot();
        if (current !== saved) {
          applyWorkbenchTheme(saved, false);
        }
      }
    } catch {
      // ignore storage access errors
    }
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
      applyWorkbenchTheme(e.newValue, false);
      onStoreChange();
    }
  };

  window.addEventListener(THEME_EVENT, onStoreChange);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, onStoreChange);
    window.removeEventListener('storage', handleStorage);
  };
}

export function useWorkbenchTheme(): WorkbenchTheme {
  return useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);
}
