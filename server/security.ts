import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { Usuario } from '../src/types.ts';

// ============================================================================
// 1. CRIPTOGRAFÍA DE CONTRASEÑAS (OWASP SCRYPT + TIMING-SAFE EQUAL)
// ============================================================================

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    if (typeof password !== 'string' || !hash || !salt) return false;
    const testHash = crypto.scryptSync(password, salt, 64).toString('hex');
    const hashBuffer = Buffer.from(hash, 'hex');
    const testBuffer = Buffer.from(testHash, 'hex');
    if (hashBuffer.length !== testBuffer.length) return false;
    return crypto.timingSafeEqual(hashBuffer, testBuffer);
  } catch {
    return false;
  }
}

// ============================================================================
// 2. SESIONES STATELESS HMAC-SHA256 (SECRETO AISLADO EXCLUSIVO DEL DEMO)
// ============================================================================

const DEMO_SESSION_SECRET =
  process.env.DEMO_SESSION_SECRET ||
  'electrovolt-demo-aislado-2026-hmac-sha256-key-no-compartida';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const revokedTokens = new Set<string>();

function signTokenPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', DEMO_SESSION_SECRET).update(payloadB64).digest('base64url');
}

export function createSession(usuario: Usuario, ip: string): { token: string; expiraEn: number } {
  const expiraEn = Date.now() + SESSION_TTL_MS;
  const payload = {
    u: usuario,
    exp: expiraEn,
    ip,
    app: 'electrovolt_demo',
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signTokenPayload(payloadB64);
  return { token: `${payloadB64}.${signature}`, expiraEn };
}

export function validateSession(token: string): Usuario | null {
  if (!token || typeof token !== 'string' || token.length > 2048 || revokedTokens.has(token)) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, signature] = parts;
  const expectedSig = signTokenPayload(payloadB64);

  try {
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (
      !parsed ||
      parsed.app !== 'electrovolt_demo' ||
      !parsed.u ||
      !parsed.exp ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed.u as Usuario;
  } catch {
    return null;
  }
}

export function revokeSession(token: string): boolean {
  if (!token) return false;
  revokedTokens.add(token);
  return true;
}

// ============================================================================
// 3. SANITIZACIÓN ANTI-XSS, ANTI-SQLi, NULL-BYTE Y PROTOTYPE POLLUTION
// ============================================================================

const SQL_INJECTION_PATTERNS = [
  /(\b(UNION(\s+ALL)?|SELECT|INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER|CREATE|EXEC(UTE)?)\b)/i,
  /(--|\/\*|\*\/)/,
  /('|\b)(\s*(OR|AND)\s+('?\w+'?\s*=\s*'?\w+'?|\d+\s*=\s*\d+))/i,
  /(WAITFOR\s+DELAY|BENCHMARK\s*\(|PG_SLEEP\s*\()/i,
];

export function sanitizeString(val: string): string {
  if (typeof val !== 'string') return val;
  let cleaned = val
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<\/?(iframe|object|embed|svg|math|meta|link)\b[^>]*>/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/vbscript:/gi, '')
    .replace(/data:text\/html/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .replace(/\0/g, '');

  if (SQL_INJECTION_PATTERNS.some((p) => p.test(cleaned))) {
    cleaned = cleaned
      .replace(/--/g, '')
      .replace(/\/\*/g, '')
      .replace(/\*\//g, '')
      .replace(/;/g, '')
      .replace(/'\s*(OR|AND)\s*'\d+'='\d+/gi, '')
      .replace(/'\s*(OR|AND)\s*\d+=\d+/gi, '');
  }

  return cleaned.trim();
}

export function sanitizePayload<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return sanitizeString(obj) as unknown as T;
  if (Array.isArray(obj)) return obj.map((item) => sanitizePayload(item)) as unknown as T;
  if (typeof obj === 'object') {
    const cleaned: Record<string, any> = Object.create(null);
    for (const key of Object.keys(obj as Record<string, any>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      cleaned[key] = sanitizePayload((obj as Record<string, any>)[key]);
    }
    return { ...cleaned } as T;
  }
  return obj;
}

export function inputSanitizerMiddleware(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizePayload(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    const cleanQuery = sanitizePayload(req.query);
    for (const k of Object.keys(req.query)) delete (req.query as any)[k];
    Object.assign(req.query, cleanQuery);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizePayload(req.params);
  }
  next();
}

// ============================================================================
// 4. CABECERAS HTTP DE SEGURIDAD (OWASP HARDENING)
// ============================================================================

export function httpsAndSecurityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    req.headers['x-forwarded-ssl'] === 'on';

  if (process.env.NODE_ENV === 'production' && !isHttps) {
    const host = req.headers.host;
    if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
      return res.redirect(301, `https://${host}${req.url}`);
    }
  }

  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');

  const scriptSrc =
    process.env.NODE_ENV === 'production'
      ? "script-src 'self' 'unsafe-inline'"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; " +
      `${scriptSrc}; ` +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com data:; " +
      "img-src 'self' data: blob:; " +
      "connect-src 'self' https: ws: wss:; " +
      "object-src 'none'; " +
      "base-uri 'self'; " +
      "frame-ancestors 'self';"
  );

  next();
}

// ============================================================================
// 5. RATE LIMITING CONTRA FUERZA BRUTA Y ABUSO DE API
// ============================================================================

interface RateLimitRecord {
  attempts: number;
  firstAttempt: number;
  blockedUntil?: number;
}

const loginAttempts = new Map<string, RateLimitRecord>();
const generalApiHits = new Map<string, { count: number; windowStart: number }>();

export function loginRateLimiterMiddleware(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const record = loginAttempts.get(ip);

  if (record && record.blockedUntil && now < record.blockedUntil) {
    const minutesLeft = Math.ceil((record.blockedUntil - now) / 60000);
    return res.status(429).json({
      error: `Demasiados intentos fallidos. Acceso bloqueado temporalmente por seguridad. Intente en ${minutesLeft} minuto(s).`,
    });
  }
  next();
}

export function registerFailedLogin(ip: string): { remaining: number; blocked: boolean } {
  const now = Date.now();
  const record = loginAttempts.get(ip) || { attempts: 0, firstAttempt: now };

  if (now - record.firstAttempt > 15 * 60 * 1000) {
    record.attempts = 1;
    record.firstAttempt = now;
    delete record.blockedUntil;
  } else {
    record.attempts += 1;
  }

  const MAX_ATTEMPTS = 5;
  if (record.attempts >= MAX_ATTEMPTS) {
    record.blockedUntil = now + 15 * 60 * 1000;
    loginAttempts.set(ip, record);
    return { remaining: 0, blocked: true };
  }

  loginAttempts.set(ip, record);
  return { remaining: MAX_ATTEMPTS - record.attempts, blocked: false };
}

export function clearFailedLogin(ip: string) {
  loginAttempts.delete(ip);
}

export function apiRateLimiterMiddleware(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const record = generalApiHits.get(ip);

  const WINDOW_MS = 60 * 1000;
  const MAX_REQUESTS = 200;

  if (!record || now - record.windowStart > WINDOW_MS) {
    generalApiHits.set(ip, { count: 1, windowStart: now });
    return next();
  }

  record.count += 1;
  if (record.count > MAX_REQUESTS) {
    return res.status(429).json({
      error: 'Límite de peticiones por minuto alcanzado. Espere unos segundos.',
    });
  }
  next();
}

// ============================================================================
// 6. AUTENTICACIÓN Y CONTROL DE ROLES (RBAC)
// ============================================================================

export interface AuthenticatedRequest extends Request {
  user?: Usuario;
}

export function authRequiredMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const fullPath = (req.baseUrl || '') + (req.path || '');
  if (
    fullPath === '/api/auth/login' ||
    fullPath === '/api/health' ||
    fullPath === '/api/public-brand' ||
    req.originalUrl.startsWith('/api/auth/login') ||
    req.originalUrl.startsWith('/api/health') ||
    req.originalUrl.startsWith('/api/public-brand')
  ) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Acceso no autorizado. Inicia sesión para continuar.',
      codigo: 'REQUIRES_LOGIN',
    });
  }

  const token = authHeader.split(' ')[1];
  const user = validateSession(token);
  if (!user) {
    return res.status(401).json({
      error: 'Sesión expirada o inválida. Ingresa nuevamente.',
      codigo: 'SESSION_EXPIRED',
    });
  }

  req.user = user;
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.user || req.user.rol !== 'ADMIN') {
    return res.status(403).json({
      error: 'Permiso denegado. Acción exclusiva para el Administrador del almacén.',
    });
  }
  next();
}
