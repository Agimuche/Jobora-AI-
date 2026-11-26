import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, DecodedIdToken } from 'firebase-admin/auth';
import { NextRequest, NextResponse } from 'next/server';
import firebaseConfig from '../firebase-applet-config.json';

if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

export const adminAuth = getAuth();

export async function verifyBearerAuth(
  req: NextRequest
): Promise<{ user: DecodedIdToken } | { errorResponse: NextResponse }> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Authentication required. Please sign in.' },
        { status: 401 }
      ),
    };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Missing authentication token.' },
        { status: 401 }
      ),
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return { user: decoded };
  } catch (err) {
    console.error('Firebase token verification failed:', err);
    return {
      errorResponse: NextResponse.json(
        { error: 'Invalid or expired session. Please sign in again.' },
        { status: 401 }
      ),
    };
  }
}
