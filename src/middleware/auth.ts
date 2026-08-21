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

  const token = authHeader.split('Bearer ')[1];
  try {
    if (token.startsWith('mock-') || token.startsWith('guest-') || token.startsWith('temp-')) {
      const uid = token;
      const cleanId = token.replace('mock-phone-', '').replace('mock-jwt-token-', '');
      const email = cleanId.includes('@') ? cleanId : `${cleanId}@phone-simplify.app`;
      let dbUser: any = null;
      try {
        dbUser = await getOrCreateUser(uid, email);
      } catch (e) {
        dbUser = { id: uid, email: email, role: 'standard' };
      }
      
      const ADMIN_EMAILS = [
        "salifouadnan1997@gmail.com", 
        "salifouadnan9190@gmail.com",
        "2290166336546@phone-simplify.app",
        "+2290166336546@phone-simplify.app"
      ];
      const ADMIN_PHONES = ["+2290166336546", "2290166336546"];
      
      let role = "standard";
      if (
        (email && ADMIN_EMAILS.includes(email)) ||
        ADMIN_PHONES.includes(cleanId) ||
        uid.includes("2290166336546")
      ) {
        role = "admin";
      }

      req.user = {
        uid,
        email,
        phone_number: cleanId,
        email_verified: true,
      } as any;
      req.dbUser = {
        ...dbUser,
        role: role
      };
      return next();
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    
    // Sync user with PostgreSQL
    const email = decodedToken.email || 'unknown@example.com';
    const dbUser = await getOrCreateUser(decodedToken.uid, email);
    
    const ADMIN_EMAILS = [
      "salifouadnan1997@gmail.com", 
      "salifouadnan9190@gmail.com",
      "2290166336546@phone-simplify.app",
      "+2290166336546@phone-simplify.app"
    ];
    const ADMIN_PHONES = ["+2290166336546", "2290166336546"];
    
    let role = "standard";
    if (
      (email && ADMIN_EMAILS.includes(email)) ||
      (decodedToken.phone_number && ADMIN_PHONES.includes(decodedToken.phone_number)) ||
      (decodedToken.uid && (decodedToken.uid.includes("2290166336546") || decodedToken.uid.includes("2290166336546")))
    ) {
      role = "admin";
    }

    req.dbUser = {
      ...dbUser,
      role: role
    };
    
    next();
  } catch (error: any) {
    if (error.code === 'auth/id-token-expired') {
      console.warn('Firebase ID token expired. Client must refresh token.');
    } else {
      console.error('Error verifying Firebase ID token:', error.message || error);
    }
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};
