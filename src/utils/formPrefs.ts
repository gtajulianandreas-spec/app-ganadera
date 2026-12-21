const PREFIX = 'mm_pref_';

export function readLastPref(key: string, fallback = ''): string {
  try {
    const val = localStorage.getItem(`${PREFIX}${key}`);
    return val !== null ? val : fallback;
  } catch {
    return fallback;
  }
}

export function saveLastPref(key: string, value: string): void {
  try {
    const trimmed = value.trim();
    if (trimmed) {
      localStorage.setItem(`${PREFIX}${key}`, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}
