"use client";

import { useSyncExternalStore } from "react";
import { COMPARE_MAX } from "./cart-limits";

export type CompareItem = { id: number; slug: string; name: string; image: string | null };

const KEY = "maison:compare:v1";
const EVENT = "maison:compare";
const EMPTY: CompareItem[] = [];

let cacheRaw: string | null = null;
let cacheVal: CompareItem[] = EMPTY;

function read(): CompareItem[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cacheRaw) return cacheVal;
  cacheRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    cacheVal = Array.isArray(parsed)
      ? parsed
          .filter((x): x is CompareItem => !!x && typeof x.id === "number" && typeof x.slug === "string" && typeof x.name === "string")
          .slice(0, COMPARE_MAX)
      : EMPTY;
  } catch {
    cacheVal = EMPTY;
  }
  return cacheVal;
}

function write(items: CompareItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(0, COMPARE_MAX)));
  } catch {
    /* storage full or disabled: compare simply won't persist */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage); // other tabs
  window.addEventListener(EVENT, cb); // this tab
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, cb);
  };
}

export function useCompare() {
  const items = useSyncExternalStore(subscribe, read, () => EMPTY);
  return {
    items,
    has: (id: number) => items.some((i) => i.id === id),
    /** Returns false when the tray is already full. */
    add(item: CompareItem): boolean {
      const cur = read();
      if (cur.some((i) => i.id === item.id)) return true;
      if (cur.length >= COMPARE_MAX) return false;
      write([...cur, item]);
      return true;
    },
    remove: (id: number) => write(read().filter((i) => i.id !== id)),
    clear: () => write([]),
  };
}

export const compareHref = (items: { slug: string }[]) => `/compare?p=${items.map((i) => encodeURIComponent(i.slug)).join(",")}`;
