import 'server-only';
import { authAdmin, dbAdmin } from '@/lib/firebase/admin';
import type { UserRole } from '@/types/user';

export async function verifyIdTokenOptional(idToken?: string): Promise<string | null> {
  if (!idToken || typeof idToken !== 'string') return null;
  try {
    const decoded = await authAdmin.verifyIdToken(idToken, true);
    return decoded.uid;
  } catch (error) {
    console.warn('[server-auth] Invalid or expired Firebase ID token');
    return null;
  }
}

export async function requireAuth(idToken?: string): Promise<{ uid: string; role: UserRole }> {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Unauthorized: Missing ID token');
  }
  const decoded = await authAdmin.verifyIdToken(idToken, true);
  const userDoc = await dbAdmin.collection('users').doc(decoded.uid).get();
  const role = (userDoc.exists ? userDoc.data()?.role : 'authenticated') as UserRole;
  return { uid: decoded.uid, role };
}

export async function requireAdmin(idToken?: string): Promise<{ uid: string }> {
  const { uid, role } = await requireAuth(idToken);
  if (role !== 'admin') {
    throw new Error('Forbidden: Admin access required');
  }
  return { uid };
}
