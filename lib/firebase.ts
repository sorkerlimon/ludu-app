import { FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, type Auth } from "firebase/auth";
import { Database, getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.databaseURL &&
      firebaseConfig.projectId,
  );
}

function getFirebaseApp(): FirebaseApp {
  if (!isFirebaseConfigured()) {
    throw new Error(
      "Firebase is not configured. Add your Web app keys to .env",
    );
  }

  if (getApps().length) {
    return getApp();
  }

  return initializeApp(firebaseConfig);
}

export function getDb(): Database {
  return getDatabase(getFirebaseApp());
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

let authPromise: Promise<void> | null = null;

/** Firebase rules require auth != null — sign in anonymously once per session. */
export function ensureFirebaseAuth(): Promise<void> {
  if (!authPromise) {
    authPromise = (async () => {
      const auth = getFirebaseAuth();
      await auth.authStateReady();
      if (!auth.currentUser) {
        await signInAnonymously(auth);
      }
    })().catch((err) => {
      authPromise = null;
      throw err;
    });
  }
  return authPromise;
}
