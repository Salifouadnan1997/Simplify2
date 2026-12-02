import { initializeApp, getApps, getApp } from '@firebase/app';
import { getAuth, GoogleAuthProvider, setPersistence, browserLocalPersistence } from '@firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { isClientStagingIsolated } from './stagingIsolationGuard';

const STAGING_ISOLATED = isClientStagingIsolated();

// In isolated staging, never initialize the Firebase SDK with vendoo-dfbad production credentials
// and never trigger identitytoolkit/securetoken network calls at startup.
const effectiveConfig = STAGING_ISOLATED
  ? {
      apiKey: 'staging-isolated-disabled',
      authDomain: 'localhost',
      projectId: 'simplify-live-stg-isolated',
      appId: '1:000000000000:web:stagingisolated',
    }
  : firebaseConfig;

const app = !getApps().length ? initializeApp(effectiveConfig) : getApp();
export const auth = getAuth(app);
if (!STAGING_ISOLATED) {
  setPersistence(auth, browserLocalPersistence).catch(() => {});
}
export const googleAuthProvider = new GoogleAuthProvider();
