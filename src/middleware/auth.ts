import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { DecodedIdToken } from 'firebase-admin/auth';
import { getOrCreateUser } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: any;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<any> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;

    const cleanPhone = String(decodedToken.phone_number || '').replace(/[^0-9+]/g, '');
    const email = (decodedToken.email || (cleanPhone ? `${cleanPhone}@phone-simplify.app` : '')).trim().toLowerCase();
    if (!decodedToken.uid || !email) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token claims' });
    }

    const dbUser = await getOrCreateUser(decodedToken.uid, email);
    req.dbUser = dbUser;

    next();
  } catch (error: any) {
    if (error?.code === 'auth/id-token-expired') {
      console.warn('Firebase ID token expired. Client must refresh token.');
    } else {
      console.error('Error verifying Firebase ID token:', error?.message || error);
    }
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};
