
// src/lib/firebase/client.ts
import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth } from "firebase/auth";
import { getFirestore, type Firestore, doc, updateDoc, arrayUnion } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { getAnalytics, logEvent, type Analytics } from "firebase/analytics";
import type { Messaging } from "firebase/messaging";
import type { User } from 'firebase/auth';

// HARDCODED FIREBASE CONFIG - To ensure stability
const firebaseConfig = {
    apiKey: "AIzaSyAOL8BHg4CV6r3CCRjAVuiyXXPkp7aOpq0",
  authDomain: "palmoticeva-portal.firebaseapp.com",
  projectId: "palmoticeva-portal",
  storageBucket: "palmoticeva-portal.firebasestorage.app",
  messagingSenderId: "103093476920",
  appId: "1:103093476920:web:26dc1dcc28a049b56d90cd",
  measurementId: "G-KQXYJHTF90"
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
const firestoreDbName = process.env.NEXT_PUBLIC_FIRESTORE_DB;
const db: Firestore = firestoreDbName
  ? getFirestore(app, firestoreDbName)
  : getFirestore(app);

if (typeof window !== 'undefined') {
  console.log(`[Firebase] Firestore DB: ${firestoreDbName ?? '(default)'}`);
}
const storage: FirebaseStorage = getStorage(app);
const googleProvider = new GoogleAuthProvider();

let analytics: Analytics | null = null;
let messaging: Messaging | null = null;
let foregroundListenerAttached = false;

// Function to check if the browser supports service workers and Notification API
function isSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'Notification' in window &&
    navigator.onLine
  );
}

async function showForegroundNotification(title: string, body: string, link?: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const options: NotificationOptions = {
    body,
    icon: '/pwa/icon-192x192.png',
    badge: '/pwa/icon-72x72.png',
    data: { link: link || '/se-lat/my-profile/notifications' },
  };
  // Android Chrome REQUIRES ServiceWorkerRegistration.showNotification() (new Notification throws Illegal constructor)
  try {
    if ('serviceWorker' in navigator) {
      const swReg =
        (await navigator.serviceWorker.getRegistration('/firebase-cloud-messaging-push-scope')) ||
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await navigator.serviceWorker.ready);
      if (swReg && typeof swReg.showNotification === 'function') {
        await swReg.showNotification(title, options);
        return;
      }
    }
  } catch (err) {
    console.warn('SW showNotification fallback:', err);
  }
  try {
    new Notification(title, options);
  } catch {
    // Browser blocked direct Notification constructor
  }
}

// Lazily obtain Firebase Messaging instance when needed
async function ensureMessaging(): Promise<Messaging | null> {
  if (messaging) return messaging;
  if (!isSupported() || !isFirebaseConfigured(firebaseConfig) || !firebaseConfig.messagingSenderId) {
    return null;
  }
  try {
    const { getMessaging, isSupported: isMessagingSupported, onMessage } = await import('firebase/messaging');
    const supported = await isMessagingSupported();
    if (!supported) return null;
    messaging = getMessaging(app);
    if (!foregroundListenerAttached) {
      foregroundListenerAttached = true;
      onMessage(messaging, (payload) => {
        const title = payload.notification?.title || payload.data?.title || 'Palm + · Palmotićeva';
        const body = payload.notification?.body || payload.data?.body || 'Imate novo obaveštenje.';
        const link = payload.fcmOptions?.link || payload.data?.link;
        void showForegroundNotification(title, body, link);
      });
    }
    return messaging;
  } catch (error) {
    console.error('Firebase Messaging not supported or offline:', error);
    return null;
  }
}

// Auto-attach foreground push listener on page load whenever permission is already granted
if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
  void ensureMessaging();
}

// Use a function to dynamically initialize analytics
async function initializeAnalytics() {
  if (typeof window !== 'undefined' && navigator.onLine && isFirebaseConfigured(firebaseConfig) && firebaseConfig.measurementId) {
    try {
      analytics = getAnalytics(app);
    } catch (error) {
      console.error('Firebase Analytics failed to initialize (possibly offline):', error);
    }
  }
}

// Initialize analytics on the client side
initializeAnalytics();

const isConfigured = () => isFirebaseConfigured(firebaseConfig);

const VAPID_KEY =
  process.env.NEXT_PUBLIC_VAPID_KEY ||
  'BB6Y7s6GbBcj8kGizhqkVNZTTq_IEJ2UpCyuvQYuMzQd21fgJdMAejSQIGqWUjY24D7gKRA0IeZLUKMUARWS5Kk';

async function waitForServiceWorkerActive(
  registration: ServiceWorkerRegistration
): Promise<ServiceWorkerRegistration> {
  if (registration.active) return registration;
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
    // Safety timeout so we never hang indefinitely
    setTimeout(resolve, 6000);
  });
  return registration;
}

const getFCMTokenDetailed = async (): Promise<{ token: string | null; error?: string }> => {
  const messagingInstance = await ensureMessaging();
  if (!messagingInstance) return { token: null, error: 'Firebase Messaging nije podržan.' };
  if (Notification.permission !== 'granted') return { token: null, error: 'Dozvola za notifikacije nije odobrena.' };

  try {
    const { getToken } = await import('firebase/messaging');
    const rawRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope',
    });
    const swRegistration = await waitForServiceWorkerActive(rawRegistration);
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
  const res = await getFCMTokenDetailed();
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

    const { token, error: tokenError } = await getFCMTokenDetailed();
    if (!token) {
      return { success: false, reason: 'no-token', error: tokenError };
    }

    const userDocRef = doc(db, 'users', user.uid);
    await updateDoc(userDocRef, {
      fcmToken: token,
      fcmTokens: arrayUnion(token),
    });
    return { success: true, token };
  } catch (error: any) {
    console.error('Error during notification setup:', error);
    return { success: false, reason: 'error', error: error?.message || 'Unknown error' };
  }
};

export { app, auth, db, storage, googleProvider, analytics, messaging, isConfigured, getFCMToken, logAnalyticsEvent };
