import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { AUTH_COOKIE_NAMES } from './auth.constants.js';
import { generateCsrfToken, timingSafeStringEqual } from './auth.crypto.js';

export function parseCookies(headerValue: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!headerValue) return cookies;

  for (const part of headerValue.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

function resolveCookieSecureFlag(): boolean {
  if (env.AUTH_COOKIE_SECURE !== undefined) {
    return env.AUTH_COOKIE_SECURE;
  }
  return env.NODE_ENV === 'production' || env.NODE_ENV === 'staging';
}

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
): string {
  const secure = resolveCookieSecureFlag();
  const sameSite = env.AUTH_COOKIE_SAME_SITE;
  const domain = env.AUTH_COOKIE_DOMAIN || undefined;
  const csrfToken = generateCsrfToken();

  res.cookie(AUTH_COOKIE_NAMES.accessToken, accessToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
    maxAge: env.ACCESS_TOKEN_TTL_SECONDS * 1000,
    ...(domain ? { domain } : {}),
  });

  res.cookie(AUTH_COOKIE_NAMES.refreshToken, refreshToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/api/v1/auth/refresh',
    maxAge: env.REFRESH_TOKEN_TTL_SECONDS * 1000,
    ...(domain ? { domain } : {}),
  });

  // Double-submit CSRF cookie (readable by SPA client to echo in `X-CSRF-Token`)
  res.cookie(AUTH_COOKIE_NAMES.csrfToken, csrfToken, {
    httpOnly: false,
    secure,
    sameSite,
    path: '/',
    maxAge: env.REFRESH_TOKEN_TTL_SECONDS * 1000,
    ...(domain ? { domain } : {}),
  });

  return csrfToken;
}

export function clearAuthCookies(res: Response): void {
  const secure = resolveCookieSecureFlag();
  const sameSite = env.AUTH_COOKIE_SAME_SITE;
  const domain = env.AUTH_COOKIE_DOMAIN || undefined;

  res.clearCookie(AUTH_COOKIE_NAMES.accessToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
    ...(domain ? { domain } : {}),
  });

  res.clearCookie(AUTH_COOKIE_NAMES.refreshToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/api/v1/auth/refresh',
    ...(domain ? { domain } : {}),
  });

  res.clearCookie(AUTH_COOKIE_NAMES.csrfToken, {
    httpOnly: false,
    secure,
    sameSite,
    path: '/',
    ...(domain ? { domain } : {}),
  });
}

export function extractBearerOrCookieToken(req: Request): {
  token: string | null;
  source: 'header' | 'cookie' | null;
  malformedHeader: boolean;
} {
  const authHeader = req.headers.authorization;
  if (authHeader !== undefined) {
    if (!authHeader.startsWith('Bearer ')) {
      return { token: null, source: null, malformedHeader: true };
    }
    const token = authHeader.slice(7).trim();
    return { token: token || null, source: token ? 'header' : null, malformedHeader: !token };
  }

  if (env.AUTH_USE_COOKIES) {
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[AUTH_COOKIE_NAMES.accessToken];
    if (cookieToken) {
      return { token: cookieToken, source: 'cookie', malformedHeader: false };
    }
  }

  return { token: null, source: null, malformedHeader: false };
}

export function extractRefreshToken(req: Request, bodyToken?: string): {
  token: string | null;
  source: 'body' | 'cookie' | null;
} {
  if (bodyToken) {
    return { token: bodyToken, source: 'body' };
  }
  if (env.AUTH_USE_COOKIES) {
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[AUTH_COOKIE_NAMES.refreshToken];
    if (cookieToken) {
      return { token: cookieToken, source: 'cookie' };
    }
  }
  return { token: null, source: null };
}

/**
 * Validates double-submit CSRF token for cookie-authenticated state-changing requests.
 */
export function verifyCsrfForCookieAuth(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const cookies = parseCookies(req.headers.cookie);
  const csrfCookie = cookies[AUTH_COOKIE_NAMES.csrfToken];
  const csrfHeader = req.headers['x-csrf-token'];
  if (!csrfCookie || typeof csrfHeader !== 'string' || !csrfHeader.trim()) {
    return false;
  }
  return timingSafeStringEqual(csrfCookie, csrfHeader.trim());
}
