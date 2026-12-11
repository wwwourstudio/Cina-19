import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySignedSession } from '../lib/session-token.ts';

export interface AuthUser {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
  authMethod?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

async function resolveAuthUser(req: Request): Promise<AuthUser | undefined> {
  const authHeader = req.headers.authorization;
  const headerSessionToken = String(req.headers['x-cina-auth-token'] || '').trim();

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token.startsWith('cina_sess.') || token.startsWith('cina_otp.')) {
      const verified = verifySignedSession(token);
      if (verified) {
        return {
          uid: verified.uid,
          email: verified.email,
          name: verified.name,
          authMethod: verified.method,
        };
      }
    } else if (token) {
      try {
        const decodedToken = await adminAuth.verifyIdToken(token);
        return {
          uid: decodedToken.uid,
          email: decodedToken.email,
          name: decodedToken.name,
          picture: decodedToken.picture,
          authMethod: 'google',
        };
      } catch (error) {
        console.error('Error verifying Firebase ID token:', error);
      }
    }
  }

  if (headerSessionToken) {
    const verified = verifySignedSession(headerSessionToken);
    if (verified) {
      return {
        uid: verified.uid,
        email: verified.email,
        name: verified.name,
        authMethod: verified.method,
      };
    }
  }

  return undefined;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const user = await resolveAuthUser(req);
  if (!user) {
    res.status(401).json({ error: 'Sign in with Google, Passkey, Email, or Wallet to access your Cina vault.' });
    return;
  }
  req.user = user;
  next();
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  req.user = await resolveAuthUser(req);
  next();
};

