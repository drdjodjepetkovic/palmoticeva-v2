
// src/lib/firebase/client.ts
import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth } from "firebase/auth";
import { getFirestore, type Firestore, doc, updateDoc } from "firebase/firestore";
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
  'BNLqFBE5eG05oNCQDFJ4n-1y4Kk9GfJq5lQW4g0p4X6h1s3Y1Z7x6d2m9N8w1t2n2t8Y9c0j0k8J7i6H5g4f3E2d1';

const getFCMToken = async (): Promise<string | null> => {
  const messagingInstance = await ensureMessaging();
  if (!messagingInstance) return null;
  if (Notification.permission !== 'granted') return null;

  try {
    const { getToken } = await import('firebase/messaging');
    const swRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope',
    });
    const token = await getToken(messagingInstance, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: swRegistration,
    });
    return token || null;
  } catch (error) {
    console.error('An error occurred while retrieving FCM token:', error);
    return null;
  }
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

    const token = await getFCMToken();
    if (!token) {
      return { success: false, reason: 'no-token' };
    }

    const userDocRef = doc(db, 'users', user.uid);
    await updateDoc(userDocRef, { fcmToken: token });
    return { success: true, token };
  } catch (error: any) {
    console.error('Error during notification setup:', error);
    return { success: false, reason: 'error', error: error?.message || 'Unknown error' };
  }
};

export { app, auth, db, storage, googleProvider, analytics, messaging, isConfigured, getFCMToken, logAnalyticsEvent };
