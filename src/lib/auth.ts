import { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { getAuthConfig } from '@/lib/security';

export interface AuthResult {
  authenticated: boolean;
  username?: string;
}

export async function verifyAuth(request: NextRequest): Promise<AuthResult> {
  const token = request.cookies.get('buddy_auth')?.value;
  if (!token) {
    return { authenticated: false };
  }

  const config = getAuthConfig();
  if (!config) {
    console.error('Authentication configuration is missing or invalid in production.');
    return { authenticated: false };
  }

  const secretKey = new TextEncoder().encode(config.secretKey);

  try {
    const { payload } = await jwtVerify(token, secretKey);
    return { authenticated: true, username: payload.username as string };
  } catch {
    return { authenticated: false };
  }
}

export async function getAuthFromToken(token: string): Promise<AuthResult> {
  const config = getAuthConfig();
  if (!config) {
    return { authenticated: false };
  }

  const secretKey = new TextEncoder().encode(config.secretKey);

  try {
    const { payload } = await jwtVerify(token, secretKey);
    return { authenticated: true, username: payload.username as string };
  } catch {
    return { authenticated: false };
  }
}
