import crypto from 'node:crypto';

const SESSION_HMAC_SECRET =
  process.env.CINA_AUTH_SECRET ||
  process.env.SESSION_SECRET ||
  crypto.randomBytes(32).toString('hex');

export interface SignedSessionUser {
  uid: string;
  email: string;
  name: string;
  method: 'email' | 'passkey' | 'wallet';
  exp: number;
}

export function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase().slice(0, 180);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function hashOtpCode(email: string, code: string): string {
  return crypto
    .createHmac('sha256', SESSION_HMAC_SECRET)
    .update(`otp:${email}:${code}`)
    .digest('hex');
}

export function issueSignedSession(params: {
  uid: string;
  email?: string;
  name?: string;
  method: 'email' | 'passkey' | 'wallet';
}): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const cleanUid = String(params.uid || '').trim().slice(0, 128);
  const cleanEmail = params.email ? normalizeEmail(params.email) : `${cleanUid}@cina.studio`;
  const cleanName = String(params.name || cleanEmail.split('@')[0] || 'Director').trim().slice(0, 80);

  const payload = Buffer.from(
    JSON.stringify({
      uid: cleanUid,
      email: cleanEmail,
      name: cleanName,
      method: params.method,
      exp,
    }),
    'utf8'
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', SESSION_HMAC_SECRET)
    .update(`sess:${payload}`)
    .digest('base64url');

  return `cina_sess.${payload}.${sig}`;
}

export function issueSignedEmailSession(email: string): string {
  const clean = normalizeEmail(email);
  return issueSignedSession({
    uid: `email:${clean}`,
    email: clean,
    name: clean.split('@')[0] || 'director',
    method: 'email',
  });
}

export function verifySignedSession(token: string): SignedSessionUser | null {
  const trimmed = String(token || '').trim();
  if (!trimmed.startsWith('cina_sess.') && !trimmed.startsWith('cina_otp.')) {
    return null;
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_HMAC_SECRET)
    .update(`sess:${payload}`)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      email?: string;
      name?: string;
      method?: string;
      exp?: number;
    };
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;

    const cleanEmail = parsed.email ? normalizeEmail(parsed.email) : '';
    const uid = parsed.uid ? String(parsed.uid).trim() : cleanEmail ? `email:${cleanEmail}` : '';
    if (!uid) return null;

    const method =
      parsed.method === 'passkey' || parsed.method === 'wallet' || parsed.method === 'email'
        ? parsed.method
        : 'email';

    return {
      uid,
      email: cleanEmail || `${uid}@cina.studio`,
      name: String(parsed.name || cleanEmail.split('@')[0] || 'Director'),
      method,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
