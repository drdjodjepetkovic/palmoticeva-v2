// src/lib/firebase/admin.ts
import admin from 'firebase-admin';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore as getAdminFirestore } from 'firebase-admin/firestore';


// This is a safeguard to prevent re-initializing the app
if (!admin.apps.length) {
    const serviceAccountKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    if (serviceAccountKey) {
        try {
            admin.initializeApp({
                credential: admin.credential.cert(JSON.parse(serviceAccountKey))
            });
        } catch (error) {
            console.error("Error initializing Firebase Admin with service account:", error);
            // Fallback for environments where service account might not parse but ADC is available
            admin.initializeApp();
        }
    } else {
        // For local development using GOOGLE_APPLICATION_CREDENTIALS
        // or other default credential providers.
        admin.initializeApp();
    }
}


const app = getApps().length > 0 ? getApp() : initializeApp();

const authAdmin = admin.auth();
const rawAdminDbName = process.env.NEXT_PUBLIC_FIRESTORE_DB?.trim();
const adminDbName = rawAdminDbName && rawAdminDbName !== '(default)' ? rawAdminDbName : undefined;
const dbAdmin = adminDbName
  ? getAdminFirestore(adminDbName)
  : getAdminFirestore();

const messagingAdmin = getMessaging(app);
const storageAdmin = getStorage(app);

export { authAdmin, dbAdmin, messagingAdmin, storageAdmin, FieldValue };
