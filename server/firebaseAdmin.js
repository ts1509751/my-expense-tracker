import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

function loadCredentialFromEnv() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawJson && rawJson.trim()) {
    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON 不是有效的 JSON 格式');
    }
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON 缺少 project_id / client_email / private_key');
    }
    return cert({
      projectId: parsed.project_id,
      clientEmail: parsed.client_email,
      privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
    });
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKeyRaw) {
    throw new Error(
      '缺少 Firebase Admin 環境變數：請在 Vercel 設定 FIREBASE_PROJECT_ID、FIREBASE_CLIENT_EMAIL、FIREBASE_PRIVATE_KEY（或 FIREBASE_SERVICE_ACCOUNT_JSON）'
    );
  }

  // Handle literal "\n" sequences and accidental wrapping quotes from env dashboards
  const cleanedKey = privateKeyRaw
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\\n/g, '\n');

  return cert({
    projectId: projectId.trim(),
    clientEmail: clientEmail.trim(),
    privateKey: cleanedKey,
  });
}

let cachedServices = null;

export function getFirebaseAdmin() {
  if (cachedServices) return cachedServices;

  const app = getApps().length > 0
    ? getApps()[0]
    : initializeApp({ credential: loadCredentialFromEnv() });

  cachedServices = {
    app,
    db: getFirestore(app),
    auth: getAuth(app),
  };
  return cachedServices;
}
