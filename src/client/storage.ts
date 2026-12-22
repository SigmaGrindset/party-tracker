import type { SafeStorage } from "./tracker-store";

const nothing: SafeStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

/** This browser's storage. Some private modes block it, and the server has none. */
export function deviceStorage(): SafeStorage {
  try {
    return typeof window === "undefined" ? nothing : window.localStorage;
  } catch {
    return nothing;
  }
}
