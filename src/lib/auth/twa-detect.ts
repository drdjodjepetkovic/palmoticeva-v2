export const ANDROID_TWA_SESSION_KEY = 'palm_android_twa_session';

export function evaluateAndroidTwaSignals(params: {
  referrer?: string | null;
  search?: string | null;
  cachedSession?: string | null;
}): { isTwa: boolean; shouldPersistSession: boolean } {
  const ref = (params.referrer || '').trim().toLowerCase();
  if (ref.startsWith('android-app://')) {
    return { isTwa: true, shouldPersistSession: true };
  }

  const rawSearch = (params.search || '').trim();
  if (rawSearch) {
    try {
      const qs = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
      const source = (qs.get('source') || '').trim().toLowerCase();
      if (source === 'twa') {
        return { isTwa: true, shouldPersistSession: true };
      }
    } catch {
      // ignore malformed query strings
    }
  }

  if (params.cachedSession === '1') {
    return { isTwa: true, shouldPersistSession: false };
  }

  return { isTwa: false, shouldPersistSession: false };
}

export function isAndroidTwa(): boolean {
  if (typeof window === 'undefined') return false;
  let cachedSession: string | null = null;
  try {
    cachedSession = sessionStorage.getItem(ANDROID_TWA_SESSION_KEY);
  } catch {
    // ignore storage restrictions
  }

  const signals = evaluateAndroidTwaSignals({
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    search: window.location.search,
    cachedSession,
  });

  if (signals.shouldPersistSession) {
    try {
      sessionStorage.setItem(ANDROID_TWA_SESSION_KEY, '1');
    } catch {
      // ignore storage restrictions
    }
  }

  return signals.isTwa;
}
