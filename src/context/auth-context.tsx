"use client";

import { createContext, useState, useEffect, ReactNode, useContext } from 'react';
import { onAuthStateChanged, getRedirectResult, User } from 'firebase/auth';
import { doc, setDoc, Timestamp, onSnapshot, updateDoc, collection, addDoc } from 'firebase/firestore';
import { auth, db, logAnalyticsEvent, AUTH_REDIRECT_PENDING_KEY } from '@/lib/firebase/client';
import { UserProfile, UserRole } from '@/types/user';
import { requestVerification } from '@/lib/actions/admin-actions';
import { useEventBus } from './event-bus-context';
import { UserEventType } from '@/lib/events';


const WELCOME_NOTIFICATION_BY_LANG: Record<string, (suffix: string) => string> = {
  'se-lat': (s) => `Dobrodošli u Palm + aplikaciju${s}! Istražite sve mogućnosti.`,
  se: (s) => `Добродошли у Palm + апликацију${s}! Истражите све могућности.`,
  en: (s) => `Welcome to Palm +${s}! Explore your cycle calendar and clinic features.`,
  ru: (s) => `Добро пожаловать в Palm +${s}! Изучите календарь и возможности портала.`,
};

function detectCurrentLanguage(): string {
  try {
    const pathMatch = window.location.pathname.match(/^\/(se-lat|se|en|ru)(?:\/|$)/);
    if (pathMatch && pathMatch[1] in WELCOME_NOTIFICATION_BY_LANG) return pathMatch[1];
    const storedLang = localStorage.getItem('language') || localStorage.getItem('palm_lang');
    if (storedLang && storedLang in WELCOME_NOTIFICATION_BY_LANG) return storedLang;
    const match = document.cookie.match(/(?:^|;\s*)palm_lang=([^;]+)/);
    if (match && match[1] && match[1] in WELCOME_NOTIFICATION_BY_LANG) return match[1];
  } catch {
    // ignore
  }
  return 'se-lat';
}

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  role: UserRole;
  loading: boolean;
  showWalkthrough: boolean;
  setShowWalkthrough: (show: boolean) => void;
  setUserProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProviderInternal = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [showWalkthrough, setShowWalkthrough] = useState(false);
  const { emit } = useEventBus();

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let isMounted = true;
    let claimRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let claimInFlightUid: string | null = null;
    let claimRetryCount = 0;

    const clearClaimRetry = () => {
      if (claimRetryTimer) {
        clearTimeout(claimRetryTimer);
        claimRetryTimer = null;
      }
      claimInFlightUid = null;
      claimRetryCount = 0;
    };

    // Resolve pending OAuth redirect login ONLY when a redirect sign-in was actually initiated.
    // Avoiding unconditional getRedirectResult() prevents Firebase from injecting a cross-origin
    // auth iframe & gapi script on every guest page load (faster mobile LCP & clean WebKit onload).
    let hasPendingRedirect = false;
    try {
      hasPendingRedirect = sessionStorage.getItem(AUTH_REDIRECT_PENDING_KEY) === '1';
      if (hasPendingRedirect) {
        sessionStorage.removeItem(AUTH_REDIRECT_PENDING_KEY);
      }
    } catch {
      // ignore storage errors
    }
    if (hasPendingRedirect) {
      getRedirectResult(auth).catch((err) => {
        if (err?.code && err.code !== 'auth/no-auth-event') {
          console.warn('Auth redirect result error:', err.code, err.message);
        }
      });
    }

    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      // Clean up any previous user's profile listener & pending claim retry before switching
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      clearClaimRetry();

      if (!isMounted) return;

      if (firebaseUser) {
        setLoading(true);
        setUser(firebaseUser);
        const userDocRef = doc(db, 'users', firebaseUser.uid);

        unsubProfile = onSnapshot(
          userDocRef,
          { includeMetadataChanges: true },
          (docSnap) => {
            if (!isMounted) return;
            if (docSnap.exists()) {
              const rawData = docSnap.data() as UserProfile;
              const profileData: UserProfile = {
                ...rawData,
                uid: rawData.uid || firebaseUser.uid,
                role: rawData.role || 'authenticated',
              };
              setUserProfile(profileData);
              setLoading(false);

              try {
                const pendingDataJSON = localStorage.getItem('pending_user_data');
                if (pendingDataJSON) {
                  const pendingData = JSON.parse(pendingDataJSON);
                  const updates: Partial<UserProfile> = {};
                  let needsUpdate = false;

                  if (!profileData.displayName && pendingData?.displayName) {
                    updates.displayName = pendingData.displayName;
                    needsUpdate = true;
                  }
                  if (!profileData.phone && pendingData?.phone) {
                    updates.phone = pendingData.phone;
                    needsUpdate = true;
                  }

                  if (needsUpdate) {
                    updateDoc(userDocRef, updates)
                      .then(() => {
                        localStorage.removeItem('pending_user_data');
                      })
                      .catch((err) => {
                        console.error('Failed to sync pending user data:', err);
                      });
                  } else {
                    localStorage.removeItem('pending_user_data');
                  }
                }
              } catch (err) {
                console.warn('Invalid pending_user_data in localStorage:', err);
                localStorage.removeItem('pending_user_data');
              }

              // Auto-claim any pre-uploaded PDF results & pre-verification for this verified email (Option B).
              // P0 #2: NEVER fire while users/{uid} creation still has pending local writes, and ONLY
              // set sessionStorage after server confirms 200 OK (retrying on 409 after 1.5s).
              const hasClaimableEmail =
                Boolean(firebaseUser.email) ||
                (Array.isArray(profileData.linkedEmails) && profileData.linkedEmails.length > 0);
              if (!docSnap.metadata.hasPendingWrites && hasClaimableEmail) {
                const claimSessionKey = `palm_pending_claim_${firebaseUser.uid}`;
                let alreadyCheckedClaim = false;
                try {
                  alreadyCheckedClaim = sessionStorage.getItem(claimSessionKey) === '1';
                } catch {
                  // ignore storage errors
                }

                const runPendingClaim = () => {
                  if (!isMounted || claimInFlightUid === firebaseUser.uid) return;
                  try {
                    if (sessionStorage.getItem(claimSessionKey) === '1') return;
                  } catch {
                    // ignore storage errors
                  }
                  claimInFlightUid = firebaseUser.uid;
                  firebaseUser
                    .getIdToken()
                    .then((idToken) =>
                      fetch('/api/auth/claim-pending-results', {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${idToken}` },
                      })
                    )
                    .then((res) => {
                      if (!isMounted) return;
                      if (res.ok) {
                        claimInFlightUid = null;
                        claimRetryCount = 0;
                        try {
                          sessionStorage.setItem(claimSessionKey, '1');
                        } catch {
                          // ignore storage errors
                        }
                      } else if (res.status === 409 && claimRetryCount < 4) {
                        claimInFlightUid = null;
                        claimRetryCount += 1;
                        claimRetryTimer = setTimeout(() => {
                          claimRetryTimer = null;
                          runPendingClaim();
                        }, 1500);
                      } else {
                        claimInFlightUid = null;
                      }
                    })
                    .catch((claimErr) => {
                      claimInFlightUid = null;
                      console.warn('Pending results claim check skipped:', claimErr);
                    });
                };

                if (!alreadyCheckedClaim && !claimRetryTimer) {
                  runPendingClaim();
                }
              }

              // Check if verification needs to be requested automatically (only once user doc is confirmed on server)
              const pendingVerification = localStorage.getItem('pending_verification_request');
              if (
                !docSnap.metadata.hasPendingWrites &&
                pendingVerification === 'true' &&
                !profileData.verificationRequested &&
                profileData.role === 'authenticated'
              ) {
                localStorage.removeItem('pending_verification_request');
                firebaseUser
                  .getIdToken()
                  .then((idToken) => requestVerification(idToken))
                  .then((result) => {
                    if (result.success) {
                      console.log('Automated verification request sent successfully.');
                    } else {
                      console.error('Automated verification request failed:', result.error);
                    }
                  })
                  .catch((err) => {
                    console.error('Automated verification request error:', err);
                  });
              }
            } else {
              const newUserProfile: UserProfile = {
                uid: firebaseUser.uid,
                email: firebaseUser.email,
                displayName: firebaseUser.displayName,
                photoURL: firebaseUser.photoURL,
                role: 'authenticated',
                createdAt: Timestamp.now(),
                hasCompletedOnboarding: false,
                unreadNotifications: 1,
              };
              const greetingSuffix = firebaseUser.displayName ? `, ${firebaseUser.displayName}` : '';
              const activeLang = detectCurrentLanguage();
              const welcomeText = (
                WELCOME_NOTIFICATION_BY_LANG[activeLang] || WELCOME_NOTIFICATION_BY_LANG['se-lat']
              )(greetingSuffix);

              setDoc(userDocRef, newUserProfile, { merge: true })
                .then(() => {
                  if (!isMounted) return;
                  setUserProfile(newUserProfile);
                  setLoading(false);
                  emit(UserEventType.WalkthroughStart);

                  const notificationsRef = collection(db, 'users', firebaseUser.uid, 'notifications');
                  return addDoc(notificationsRef, {
                    userId: firebaseUser.uid,
                    type: 'welcome',
                    text: welcomeText,
                    link: '/my-profile',
                    createdAt: new Date().toISOString(),
                    read: false,
                  });
                })
                .then(() => {
                  logAnalyticsEvent('sign_up', { method: 'google' });
                })
                .catch((err) => {
                  console.error('Failed to initialize new user profile:', err);
                  if (!isMounted) return;
                  setUserProfile(newUserProfile);
                  setLoading(false);
                });
            }
          },
          (error) => {
            if (!isMounted) return;
            console.error('Error listening to user profile:', error);
            setLoading(false);
          }
        );
      } else {
        setUser(null);
        setUserProfile(null);
        setLoading(false);
        try {
          sessionStorage.removeItem('pwa_prompted_this_session');
          for (let i = sessionStorage.length - 1; i >= 0; i--) {
            const key = sessionStorage.key(i);
            if (key && key.startsWith('palm_pending_claim_')) {
              sessionStorage.removeItem(key);
            }
          }
        } catch {
          // ignore storage errors
        }
      }
    });

    return () => {
      isMounted = false;
      clearClaimRetry();
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      unsubscribeAuth();
    };
  }, [emit]);

  const role: UserRole = !user ? 'unauthenticated' : (userProfile?.role || 'authenticated');

  const value = {
    user,
    userProfile,
    role,
    loading,
    showWalkthrough,
    setShowWalkthrough,
    setUserProfile,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export { AuthContext, AuthProviderInternal as AuthProvider };
