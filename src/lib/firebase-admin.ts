import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import fs from 'fs';
import path from 'path';
import { assertStagingIsolationOrThrow, isServerStagingIsolated } from './stagingIsolationGuard.ts';

assertStagingIsolationOrThrow();
const STAGING_ISOLATED = isServerStagingIsolated();

let credential;
if (!STAGING_ISOLATED) {
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      try {
        const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim();
        const jsonStr = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
        credential = cert(JSON.parse(jsonStr));
      } catch (parseErr) {
        console.warn("Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:", parseErr);
      }
    } else {
      const serviceAccountPath = path.resolve(process.cwd(), 'serviceAccountKey.json');
      if (fs.existsSync(serviceAccountPath)) {
        const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
        credential = cert(serviceAccount);
      } else if (fs.existsSync('path/to/serviceAccountKey.json')) {
        const serviceAccount = JSON.parse(fs.readFileSync('path/to/serviceAccountKey.json', 'utf8'));
        credential = cert(serviceAccount);
      }
    }
  } catch (e) {
    console.warn("Failed to load service account credentials:", e);
  }
}

if (!getApps().length) {
  const appOptions: any = {
    projectId: STAGING_ISOLATED
      ? 'simplify-live-stg-isolated'
      : process.env.FIREBASE_PROJECT_ID || firebaseConfig?.projectId || 'simplify-cloud',
  };
  if (credential && !STAGING_ISOLATED) {
    appOptions.credential = credential;
  }

  initializeApp(appOptions);
}

export const adminAuth = getAuth();
