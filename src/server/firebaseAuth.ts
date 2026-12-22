import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

declare global {
  namespace Express {
    interface Request {
      firebaseUser?: DecodedIdToken;
    }
  }
}

let cachedAdminApp: App | null = null;

function readProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId && parsed.projectId.trim().length > 0) {
      return parsed.projectId.trim();
    }
  } catch (err) {
    console.warn('Gagal membaca firebase-applet-config.json:', err);
  }
  return process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || '';
}

function getAdminApp(): App {
  if (cachedAdminApp) return cachedAdminApp;
  const existing = getApps()[0];
  if (existing) {
    cachedAdminApp = existing;
    return existing;
  }
  const projectId = readProjectId();
  if (!projectId) {
    throw new Error('projectId Firebase tidak ditemukan untuk verifikasi ID token.');
  }
  // Initialize solely for verifyIdToken() (no Admin Firestore/Auth management calls)
  cachedAdminApp = initializeApp({ projectId });
  return cachedAdminApp;
}

export async function verifyFirebaseBearer(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token autentikasi Google (Bearer) diperlukan.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token autentikasi kosong.' });
    return;
  }

  try {
    const decoded = await getAuth(getAdminApp()).verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Akun Google harus terverifikasi email.' });
      return;
    }
    req.firebaseUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Token autentikasi tidak valid atau telah kedaluwarsa.' });
  }
}

export function isValidSegment(value: string): boolean {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}
