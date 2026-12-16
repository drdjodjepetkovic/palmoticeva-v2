
// src/lib/firebase/client.ts
import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  type Auth,
  type User,
} from "firebase/auth";
import { getFirestore, type Firestore, doc, getDoc, updateDoc } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { getAnalytics, logEvent, type Analytics } from "firebase/analytics";
import type { Messaging } from "firebase/messaging";
import { ANDROID_TWA_SESSION_KEY, isAndroidTwa } from "@/lib/auth/twa-detect";

// HARDCODED FIREBASE CONFIG - With env override for custom authDomain (iOS PWA first-party proxy)
const firebaseConfig = {
  apiKey: "AIzaSyAOL8BHg4CV6r3CCRjAVuiyXXPkp7aOpq0",
  authDomain:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || "palmoticeva-portal.firebaseapp.com",
  projectId: "palmoticeva-portal",
  storageBucket: "palmoticeva-portal.firebasestorage.app",
  messagingSenderId: "103093476920",
  appId: "1:103093476920:web:26dc1dcc28a049b56d90cd",
  measurementId: "G-KQXYJHTF90",
};

function isFirebaseConfigured(config: typeof firebaseConfig): boolean {
  return (
    !!config.apiKey &&
    !!config.authDomain &&
    !!config.projectId
  );
}

// Properly initialize Firebase and export instances
const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

const auth: Auth = getAuth(app);
const rawFirestoreDbName = process.env.NEXT_PUBLIC_FIRESTORE_DB?.trim() || 'palm-plus';
const firestoreDbName = rawFirestoreDbName !== '(default)' ? rawFirestoreDbName : undefined;
const db: Firestore = firestoreDbName
  ? getFirestore(app, firestoreDbName)
  : getFirestore(app);
const storage: FirebaseStorage = getStorage(app);
const googleProvider = new GoogleAuthProvider();

let analytics: Analytics | null = null;
let messaging: Messaging | null = null;

// Function to check if the browser supports service workers and Notification API
function isSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'Notification' in window &&
    navigator.onLine
  );
}

// Lazily obtain Firebase Messaging instance when needed
async function ensureMessaging(): Promise<Messaging | null> {
  if (messaging) return messaging;
  if (!isSupported() || !isFirebaseConfigured(firebaseConfig) || !firebaseConfig.messagingSenderId) {
    return null;
  }
  try {
    const { getMessaging, isSupported: isMessagingSupported } = await import('firebase/messaging');
    const supported = await isMessagingSupported();
    if (!supported) return null;
    messaging = getMessaging(app);
    return messaging;
  } catch (error) {
    console.error('Firebase Messaging not supported or offline:', error);
    return null;
  }
}

// Initialize Firebase Analytics & Performance Monitoring safely on the client side
async function initializeClientTelemetry() {
  if (typeof window === 'undefined' || !navigator.onLine || !isFirebaseConfigured(firebaseConfig)) {
    return;
  }
  if (firebaseConfig.measurementId) {
    try {
      analytics = getAnalytics(app);
    } catch (error) {
      console.error('Firebase Analytics failed to initialize (possibly offline):', error);
    }
  }
  try {
    const { getPerformance } = await import('firebase/performance');
    getPerformance(app);
  } catch (error) {
    console.warn('Firebase Performance Monitoring unavailable:', error);
  }
}

initializeClientTelemetry();
// Eagerly lock Android TWA session (`android-app://` referrer or `?source=twa`) into sessionStorage on initial boot
if (typeof window !== 'undefined') {
  isAndroidTwa();
}

export { ANDROID_TWA_SESSION_KEY, isAndroidTwa };

/**
 * Detects whether the app is running inside any Standalone PWA or Android TWA container.
 */
export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (isAndroidTwa()) return true;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    Boolean((window.navigator as unknown as { standalone?: boolean }).standalone)
  );
}

/**
 * Detects whether the app is running inside an iOS/iPadOS Home Screen (Standalone) PWA.
 */
export function isIosStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIos =
    /iphone|ipad|ipod/.test(ua) ||
    (ua.includes('macintosh') && (window.navigator.maxTouchPoints || 0) > 1);
  return isIos && isStandaloneApp();
}

export const AUTH_REDIRECT_PENDING_KEY = 'palm_auth_redirect_pending';
export const AUTH_REDIRECT_TTL_MS = 10 * 60 * 1000;

function markRedirectPending() {
  const now = String(Date.now());
  try {
    sessionStorage.setItem(AUTH_REDIRECT_PENDING_KEY, now);
  } catch {
    // ignore storage errors
  }
  try {
    // Also persist a short-lived timestamp in localStorage so iOS Standalone PWA
    // still recovers the redirect even if WebKit discards sessionStorage during 2FA/app-switch.
    localStorage.setItem(AUTH_REDIRECT_PENDING_KEY, now);
  } catch {
    // ignore storage errors
  }
}

export function hasPendingAuthRedirect(): boolean {
  if (typeof window === 'undefined') return false;
  const now = Date.now();
  const isFresh = (raw: string | null) => {
    if (!raw) return false;
    if (raw === '1') return true;
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 && now - ts < AUTH_REDIRECT_TTL_MS;
  };
  try {
    if (isFresh(sessionStorage.getItem(AUTH_REDIRECT_PENDING_KEY))) return true;
  } catch {
    // ignore
  }
  try {
    const raw = localStorage.getItem(AUTH_REDIRECT_PENDING_KEY);
    if (isFresh(raw)) return true;
    if (raw) localStorage.removeItem(AUTH_REDIRECT_PENDING_KEY);
  } catch {
    // ignore
  }
  return false;
}

export function clearPendingAuthRedirect() {
  try {
    sessionStorage.removeItem(AUTH_REDIRECT_PENDING_KEY);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(AUTH_REDIRECT_PENDING_KEY);
  } catch {
    // ignore
  }
}

/**
 * Unified Google Sign-In helper resilient to iOS Safari, iOS Standalone PWA, and Android TWA.
 * - When first-party auth proxy is active (`authDomain === window.location.hostname`),
 *   Standalone PWA & Android TWA use native same-origin `signInWithRedirect` (immune to ITP & popup blocks).
 * - When `authDomain` differs from current hostname (e.g. isolated preview Cloud Run service),
 *   uses `signInWithPopup` first (avoiding cross-origin storage partitioning) and automatically
 *   falls back to redirect if popups are blocked or unsupported.
 */
export async function signInWithGoogle() {
  const isFirstPartyAuthDomain =
    typeof window !== 'undefined' &&
    firebaseConfig.authDomain.toLowerCase() === window.location.hostname.toLowerCase();

  if ((isIosStandalonePwa() || isStandaloneApp()) && isFirstPartyAuthDomain) {
    markRedirectPending();
    await signInWithRedirect(auth, googleProvider);
    return null;
  }
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (error: any) {
    const code = error?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      markRedirectPending();
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

const isConfigured = () => isFirebaseConfigured(firebaseConfig);

const VAPID_KEY =
  process.env.NEXT_PUBLIC_VAPID_KEY ||
  'BB6Y7s6GbBcj8kGizhqkVNZTTq_IEJ2UpCyuvQYuMzQd21fgJdMAejSQIGqWUjY24D7gKRA0IeZLUKMUARWS5Kk';

async function waitForServiceWorkerActive(
  registration: ServiceWorkerRegistration
): Promise<ServiceWorkerRegistration> {
  if (registration.active && !registration.installing && !registration.waiting) {
    return registration;
  }
  const sw = registration.installing || registration.waiting;
  if (!sw) return registration;
  await new Promise<void>((resolve) => {
    const onStateChange = () => {
      if (sw.state === 'activated' || sw.state === 'redundant') {
        sw.removeEventListener('statechange', onStateChange);
        resolve();
      }
    };
    sw.addEventListener('statechange', onStateChange);
    setTimeout(resolve, 6000);
  });
  return registration;
}

const getFCMTokenDetailed = async (
  forceRefresh: boolean = false
): Promise<{ token: string | null; error?: string }> => {
  const messagingInstance = await ensureMessaging();
  if (!messagingInstance) return { token: null, error: 'Firebase Messaging nije podržan.' };
  if (Notification.permission !== 'granted') return { token: null, error: 'Dozvola za notifikacije nije odobrena.' };

  try {
    const { getToken, deleteToken } = await import('firebase/messaging');
    const rawRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope',
      updateViaCache: 'none',
    });
    try {
      await rawRegistration.update();
    } catch {
      // ignore update errors if offline/cached
    }
    const swRegistration = await waitForServiceWorkerActive(rawRegistration);

    if (forceRefresh) {
      // Clear any stale/revoked IndexedDB token & PushSubscription so getToken() mints a fresh one
      try {
        await deleteToken(messagingInstance);
      } catch {
        // ignore if no prior token existed
      }
      try {
        const oldSub = await swRegistration.pushManager.getSubscription();
        if (oldSub) {
          await oldSub.unsubscribe();
        }
      } catch {
        // ignore unsubscribe error
      }
    }

    const token = await getToken(messagingInstance, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: swRegistration,
    });
    return { token: token || null };
  } catch (error: any) {
    console.error('An error occurred while retrieving FCM token:', error);
    return { token: null, error: error?.message || String(error) };
  }
};

const getFCMToken = async (): Promise<string | null> => {
  const res = await getFCMTokenDetailed(false);
  return res.token;
};

// Custom event logger
const logAnalyticsEvent = (eventName: string, eventParams?: { [key: string]: any }) => {
  if (analytics) {
    logEvent(analytics, eventName, eventParams);
  }
};

export type NotificationSetupResult = {
  success: boolean;
  reason?: 'unsupported' | 'denied' | 'no-token' | 'error';
  token?: string;
  error?: string;
};

export const setupNotifications = async (user: User): Promise<NotificationSetupResult> => {
  if (!isSupported() || !isConfigured()) {
    return { success: false, reason: 'unsupported' };
  }

  try {
    const messagingInstance = await ensureMessaging();
    if (!messagingInstance) {
      return { success: false, reason: 'unsupported' };
    }

    const permission =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();

    if (permission !== 'granted') {
      return { success: false, reason: 'denied' };
    }

    // Always force a fresh PushSubscription + FCM token when the user explicitly clicks register
    const { token, error: tokenError } = await getFCMTokenDetailed(true);
    if (!token) {
      return { success: false, reason: 'no-token', error: tokenError };
    }

    const userDocRef = doc(db, 'users', user.uid);
    // Rotate & cap fcmTokens (max 10) so repeated device refreshes never hit the 20-token Firestore rule ceiling
    let previousDeviceToken: string | null = null;
    try {
      previousDeviceToken = localStorage.getItem('palm_last_fcm_token');
    } catch {
      // ignore storage errors
    }

    let nextTokens: string[] = [token];
    try {
      const snap = await getDoc(userDocRef);
      const existing = snap.exists() && Array.isArray(snap.data()?.fcmTokens)
        ? (snap.data()?.fcmTokens as unknown[]).filter((t): t is string => typeof t === 'string' && t.length > 0)
        : [];
      const filtered = existing.filter((t) => t !== token && t !== previousDeviceToken);
      nextTokens = [...filtered, token].slice(-10);
    } catch {
      nextTokens = [token];
    }

    await updateDoc(userDocRef, {
      fcmToken: token,
      fcmTokens: nextTokens,
    });
    try {
      localStorage.setItem('palm_last_fcm_token', token);
    } catch {
      // ignore storage errors
    }
    return { success: true, token };
  } catch (error: any) {
    console.error('Error during notification setup:', error);
    return { success: false, reason: 'error', error: error?.message || 'Unknown error' };
  }
};

/**
 * Silently syncs the active FCM token into Firestore `users/{uid}` and `localStorage`
 * when browser/OS notification permission is ALREADY `'granted'`, without prompting the user
 * or tearing down existing PushSubscriptions.
 */
export const syncExistingGrantedNotifications = async (
  user: User,
  existingProfileTokens?: string[] | null,
  existingPrimaryToken?: string | null
): Promise<string | null> => {
  if (typeof window === 'undefined' || !('Notification' in window)) return null;
  if (Notification.permission !== 'granted') return null;
  if (!isSupported() || !isConfigured()) return null;

  try {
    const { token } = await getFCMTokenDetailed(false);
    if (!token) return null;

    try {
      localStorage.setItem('palm_last_fcm_token', token);
    } catch {
      // ignore storage errors
    }

    const alreadyInProfile =
      existingPrimaryToken === token &&
      Array.isArray(existingProfileTokens) &&
      existingProfileTokens.includes(token);

    if (!alreadyInProfile) {
      const userDocRef = doc(db, 'users', user.uid);
      const baseList = Array.isArray(existingProfileTokens)
        ? existingProfileTokens.filter((t): t is string => typeof t === 'string' && t.length > 0 && t !== token)
        : [];
      const nextTokens = [...baseList, token].slice(-10);
      await updateDoc(userDocRef, {
        fcmToken: token,
        fcmTokens: nextTokens,
      });
    }

    return token;
  } catch (err) {
    console.warn('Silent FCM token sync skipped:', err);
    return null;
  }
};

export { app, auth, db, storage, googleProvider, analytics, messaging, isConfigured, getFCMToken, logAnalyticsEvent };
