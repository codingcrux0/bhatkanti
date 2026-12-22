/** History, saved plans and picks live in this browser only. There are no accounts. */
import { useSyncExternalStore } from "react";
import type { Plan } from "./types";

type Store = { history: string[]; saved: Plan[]; picks: string[] };
const EMPTY: Store = { history: [], saved: [], picks: [] };
const cache = new Map<keyof Store, { raw: string | null; value: unknown }>();
const listeners = new Set<() => void>();

export function read<K extends keyof Store>(key: K): Store[K] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(`bhatkanti.${key}`);
  } catch {
    return EMPTY[key];
  }
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as Store[K];
  let value: Store[K] = EMPTY[key];
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) value = parsed as Store[K];
  } catch {}
  cache.set(key, { raw, value });
  return value;
}

export function write<K extends keyof Store>(key: K, value: Store[K]) {
  try {
    localStorage.setItem(`bhatkanti.${key}`, JSON.stringify(value));
  } catch {
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useStored = <K extends keyof Store>(key: K) =>
  useSyncExternalStore(subscribe, () => read(key), () => EMPTY[key]);

export const useHydrated = () => useSyncExternalStore(subscribe, () => true, () => false);
