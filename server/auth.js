import crypto from 'node:crypto';

export const TOKEN_PREFIX = 'exp_live_';

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

export function generatePersonalToken() {
  const randomPart = crypto.randomBytes(32).toString('hex');
  const token = `${TOKEN_PREFIX}${randomPart}`;
  const tokenHash = sha256Hex(token);
  const tokenPrefix = `${token.slice(0, 15)}...${token.slice(-4)}`;
  return { token, tokenHash, tokenPrefix };
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://ts1509751.github.io',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
];

function getAllowedOrigins() {
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]));
}

export function applyCors(req, res) {
  const origin = req.headers?.origin || '';
  const allowed = getAllowedOrigins();

  if (origin && (allowed.includes(origin) || allowed.includes('*'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('Cache-Control', 'no-store');
}

export function handlePreflight(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

const FORBIDDEN_QUERY_TOKEN_KEYS = ['token', 'api_key', 'apikey', 'access_token', 'bearer', 'auth'];

export function assertNoTokenInQuery(req) {
  const query = req.query || {};
  for (const key of Object.keys(query)) {
    if (FORBIDDEN_QUERY_TOKEN_KEYS.includes(key.toLowerCase())) {
      throw new ApiError(
        400,
        'TOKEN_IN_QUERY_FORBIDDEN',
        '基於安全限制，不可將 Token 放在網址參數中；請改用 Authorization: Bearer <Token> 標頭。'
      );
    }
  }
}

export function extractBearerToken(req) {
  assertNoTokenInQuery(req);
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (!authHeader || typeof authHeader !== 'string') {
    throw new ApiError(401, 'UNAUTHORIZED', '缺少 Authorization: Bearer <Token> 標頭');
  }
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1] || !match[1].trim()) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Authorization 標頭格式錯誤，應為 Bearer <Token>');
  }
  return match[1].trim();
}

/**
 * Verifies a personal API token by hashing it with SHA-256 and checking api_tokens/{tokenHash}.
 * Never compares or stores plaintext tokens.
 */
export async function verifyPersonalToken(req, db) {
  const rawToken = extractBearerToken(req);
  if (!rawToken.startsWith(TOKEN_PREFIX) || rawToken.length < 32) {
    throw new ApiError(401, 'INVALID_TOKEN', '無效或已撤銷的 API Token');
  }

  const tokenHash = sha256Hex(rawToken);
  const docRef = db.collection('api_tokens').doc(tokenHash);
  const snap = await docRef.get();

  if (!snap.exists) {
    throw new ApiError(401, 'INVALID_TOKEN', '無效或已撤銷的 API Token');
  }

  const data = snap.data();
  if (!data || !data.uid || data.revoked === true) {
    throw new ApiError(401, 'INVALID_TOKEN', '無效或已撤銷的 API Token');
  }

  // Best-effort update lastUsedAt without blocking the request if it fails
  docRef.set({ lastUsedAt: Date.now() }, { merge: true }).catch(() => {});

  return {
    uid: data.uid,
    tokenHash,
    tokenPrefix: data.tokenPrefix || '',
  };
}

/**
 * Verifies a Firebase Auth ID token sent by the logged-in web Settings page
 * (used strictly for generating/revoking/checking the user's own Personal API Token).
 */
export async function verifyFirebaseUser(req, auth) {
  const idToken = extractBearerToken(req);
  try {
    const decoded = await auth.verifyIdToken(idToken, true);
    if (!decoded || !decoded.uid) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Firebase 登入憑證無效');
    }
    return {
      uid: decoded.uid,
      email: decoded.email || null,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(401, 'UNAUTHORIZED', 'Firebase 登入憑證無效或已過期，請重新登入後再試');
  }
}

export function sendJson(res, status, payload) {
  res.status(status).json(payload);
}

export function sendError(res, err) {
  if (err instanceof ApiError) {
    const body = {
      ok: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    };
    return sendJson(res, err.status, body);
  }

  console.error('[API Error]', err);
  return sendJson(res, 500, {
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: '伺服器發生內部錯誤，請稍後再試',
    },
  });
}
