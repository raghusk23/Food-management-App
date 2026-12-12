import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isLocalSessionToken, verifySessionToken } from '../lib/sessionToken.ts';

export interface AuthIdentity {
  uid: string;
  email?: string;
  name?: string;
}

export interface AuthRequest extends Request {
  user?: AuthIdentity | DecodedIdToken;
  authSource?: 'firebase' | 'local';
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  if (isLocalSessionToken(token)) {
    const decoded = verifySessionToken(token);
    if (!decoded) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
    };
    req.authSource = 'local';
    next();
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    req.authSource = 'firebase';
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }
};
