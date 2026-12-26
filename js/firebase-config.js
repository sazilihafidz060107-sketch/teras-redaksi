// ============================================================================
// Teras Redaksi — Firebase v10 (Modular CDN ESM) Initialization
// Kompatibel langsung dengan GitHub Pages, Firebase Hosting, dan AI Studio
// ============================================================================
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, doc, getDocFromServer } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

/**
 * PLACEHOLDER CONFIG (Untuk deployment manual GitHub Pages / Firebase Hosting)
 * Jika file /firebase-applet-config.json tidak tersedia, aplikasi akan menggunakan
 * konfigurasi placeholder di bawah ini. Ganti nilainya dengan kredensial proyek
 * Firebase Anda dari Firebase Console → Project Settings → Your apps.
 */
const PLACEHOLDER_FIREBASE_CONFIG = {
  apiKey: 'REPLACE_WITH_YOUR_API_KEY',
  authDomain: 'REPLACE_WITH_YOUR_PROJECT.firebaseapp.com',
  projectId: 'REPLACE_WITH_YOUR_PROJECT_ID',
  storageBucket: 'REPLACE_WITH_YOUR_PROJECT.firebasestorage.app',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:placeholder',
  firestoreDatabaseId: '(default)',
};

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

async function loadFirebaseConfig() {
  try {
    const res = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
    if (res.ok) {
      const cfg = await res.json();
      if (cfg && cfg.projectId && !String(cfg.projectId).startsWith('REPLACE_WITH_')) {
        return cfg;
      }
    }
  } catch {
    // Abaikan jika file config eksternal tidak tersedia (mis. deployment statis manual)
  }
  return PLACEHOLDER_FIREBASE_CONFIG;
}

export const firebaseConfig = await loadFirebaseConfig();
export const isFirebaseConfigured =
  Boolean(firebaseConfig?.projectId) &&
  !String(firebaseConfig.projectId).startsWith('REPLACE_WITH_') &&
  !String(firebaseConfig.apiKey).startsWith('REPLACE_WITH_');

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
// Gunakan firestoreDatabaseId eksplisit dari config (jangan hanya mengandalkan '(default)')
export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);

export function handleFirestoreError(error, operationType, path) {
  const user = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: user?.uid || null,
      email: user?.email || null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId || null,
      providerInfo: (user?.providerData || []).map((p) => ({
        providerId: p.providerId,
        email: p.email,
      })),
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export async function testConnection() {
  if (!isFirebaseConfigured || typeof window === 'undefined') return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Koneksi Firestore offline. Periksa konfigurasi Firebase Anda.');
    }
    return false;
  }
}

if (typeof window !== 'undefined' && isFirebaseConfigured) {
  testConnection();
}
