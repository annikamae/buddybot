import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword, getAuthConfig } from '@/lib/security';
import { SignJWT, jwtVerify } from 'jose';

export async function POST(request: NextRequest) {
  try {
    const config = getAuthConfig();
    if (!config) {
      return NextResponse.json(
        { error: 'Server configuration error. Authentication unavailable.' },
        { status: 500 }
      );
    }

    const SECRET_KEY = new TextEncoder().encode(config.secretKey);
    const USERNAME = config.username;
    const PASSWORD_HASH = config.passwordHash;

    const { action, username, password } = await request.json();

    if (action === 'login') {
      if (!username || !password) {
        return NextResponse.json({ error: 'Username and password required' }, { status: 400 });
      }

      if (username !== USERNAME || !verifyPassword(password, PASSWORD_HASH)) {
        return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
      }

      const token = await new SignJWT({ username, authenticated: true })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('7d')
        .sign(SECRET_KEY);

      const response = NextResponse.json({ success: true, username });
      response.cookies.set('buddy_auth', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7, // 7 days
        path: '/',
      });

      return response;
    }

    if (action === 'logout') {
      const response = NextResponse.json({ success: true });
      response.cookies.set('buddy_auth', '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 0,
        path: '/',
      });
      return response;
    }

    if (action === 'check') {
      const token = request.cookies.get('buddy_auth')?.value;
      if (!token) {
        return NextResponse.json({ authenticated: false });
      }

      try {
        const { payload } = await jwtVerify(token, SECRET_KEY);
        return NextResponse.json({ authenticated: true, username: payload.username });
      } catch {
        return NextResponse.json({ authenticated: false });
      }
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Auth API error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
