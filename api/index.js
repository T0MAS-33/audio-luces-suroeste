// server/index.ts
import express from "express";
import path2 from "path";
import { fileURLToPath as fileURLToPath2 } from "url";
import nodemailer from "nodemailer";

// server/db.ts
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// server/security.ts
import crypto from "crypto";
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash, salt };
}
function verifyPassword(password, hash, salt) {
  try {
    if (typeof password !== "string" || !hash || !salt) return false;
    const testHash = crypto.scryptSync(password, salt, 64).toString("hex");
    const hashBuffer = Buffer.from(hash, "hex");
    const testBuffer = Buffer.from(testHash, "hex");
    if (hashBuffer.length !== testBuffer.length) return false;
    return crypto.timingSafeEqual(hashBuffer, testBuffer);
  } catch {
    return false;
  }
}
var DEMO_SESSION_SECRET = process.env.DEMO_SESSION_SECRET || "electrovolt-demo-aislado-2026-hmac-sha256-key-no-compartida";
var SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var revokedTokens = /* @__PURE__ */ new Set();
function signTokenPayload(payloadB64) {
  return crypto.createHmac("sha256", DEMO_SESSION_SECRET).update(payloadB64).digest("base64url");
}
function createSession(usuario, ip) {
  const expiraEn = Date.now() + SESSION_TTL_MS;
  const payload = {
    u: usuario,
    exp: expiraEn,
    ip,
    app: "electrovolt_demo",
    nonce: crypto.randomBytes(8).toString("hex")
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signTokenPayload(payloadB64);
  return { token: `${payloadB64}.${signature}`, expiraEn };
}
function validateSession(token) {
  if (!token || typeof token !== "string" || token.length > 2048 || revokedTokens.has(token)) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, signature] = parts;
  const expectedSig = signTokenPayload(payloadB64);
  try {
    const sigBuf = Buffer.from(signature, "utf8");
    const expBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!parsed || parsed.app !== "electrovolt_demo" || !parsed.u || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed.u;
  } catch {
    return null;
  }
}
function revokeSession(token) {
  if (!token) return false;
  revokedTokens.add(token);
  return true;
}
var SQL_INJECTION_PATTERNS = [
  /(\b(UNION(\s+ALL)?|SELECT|INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER|CREATE|EXEC(UTE)?)\b)/i,
  /(--|\/\*|\*\/)/,
  /('|\b)(\s*(OR|AND)\s+('?\w+'?\s*=\s*'?\w+'?|\d+\s*=\s*\d+))/i,
  /(WAITFOR\s+DELAY|BENCHMARK\s*\(|PG_SLEEP\s*\()/i
];
function sanitizeString(val) {
  if (typeof val !== "string") return val;
  let cleaned = val.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "").replace(/<\/?(iframe|object|embed|svg|math|meta|link)\b[^>]*>/gi, "").replace(/javascript:/gi, "").replace(/vbscript:/gi, "").replace(/data:text\/html/gi, "").replace(/on\w+\s*=/gi, "").replace(/\0/g, "");
  if (SQL_INJECTION_PATTERNS.some((p) => p.test(cleaned))) {
    cleaned = cleaned.replace(/--/g, "").replace(/\/\*/g, "").replace(/\*\//g, "").replace(/;/g, "").replace(/'\s*(OR|AND)\s*'\d+'='\d+/gi, "").replace(/'\s*(OR|AND)\s*\d+=\d+/gi, "");
  }
  return cleaned.trim();
}
function sanitizePayload(obj) {
  if (obj === null || obj === void 0) return obj;
  if (typeof obj === "string") return sanitizeString(obj);
  if (Array.isArray(obj)) return obj.map((item) => sanitizePayload(item));
  if (typeof obj === "object") {
    const cleaned = /* @__PURE__ */ Object.create(null);
    for (const key of Object.keys(obj)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        continue;
      }
      cleaned[key] = sanitizePayload(obj[key]);
    }
    return { ...cleaned };
  }
  return obj;
}
function inputSanitizerMiddleware(req, _res, next) {
  if (req.body && typeof req.body === "object") {
    req.body = sanitizePayload(req.body);
  }
  if (req.query && typeof req.query === "object") {
    const cleanQuery = sanitizePayload(req.query);
    for (const k of Object.keys(req.query)) delete req.query[k];
    Object.assign(req.query, cleanQuery);
  }
  if (req.params && typeof req.params === "object") {
    req.params = sanitizePayload(req.params);
  }
  next();
}
function httpsAndSecurityHeadersMiddleware(req, res, next) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https" || req.headers["x-forwarded-ssl"] === "on";
  if (process.env.NODE_ENV === "production" && !isHttps) {
    const host = req.headers.host;
    if (host && !host.startsWith("localhost") && !host.startsWith("127.0.0.1")) {
      return res.redirect(301, `https://${host}${req.url}`);
    }
  }
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("X-XSS-Protection", "0");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  const scriptSrc = process.env.NODE_ENV === "production" ? "script-src 'self' 'unsafe-inline'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' https: ws: wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'self';`
  );
  next();
}
var loginAttempts = /* @__PURE__ */ new Map();
var generalApiHits = /* @__PURE__ */ new Map();
function loginRateLimiterMiddleware(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (record && record.blockedUntil && now < record.blockedUntil) {
    const minutesLeft = Math.ceil((record.blockedUntil - now) / 6e4);
    return res.status(429).json({
      error: `Demasiados intentos fallidos. Acceso bloqueado temporalmente por seguridad. Intente en ${minutesLeft} minuto(s).`
    });
  }
  next();
}
function registerFailedLogin(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip) || { attempts: 0, firstAttempt: now };
  if (now - record.firstAttempt > 15 * 60 * 1e3) {
    record.attempts = 1;
    record.firstAttempt = now;
    delete record.blockedUntil;
  } else {
    record.attempts += 1;
  }
  const MAX_ATTEMPTS = 5;
  if (record.attempts >= MAX_ATTEMPTS) {
    record.blockedUntil = now + 15 * 60 * 1e3;
    loginAttempts.set(ip, record);
    return { remaining: 0, blocked: true };
  }
  loginAttempts.set(ip, record);
  return { remaining: MAX_ATTEMPTS - record.attempts, blocked: false };
}
function clearFailedLogin(ip) {
  loginAttempts.delete(ip);
}
function apiRateLimiterMiddleware(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const record = generalApiHits.get(ip);
  const WINDOW_MS = 60 * 1e3;
  const MAX_REQUESTS = 200;
  if (!record || now - record.windowStart > WINDOW_MS) {
    generalApiHits.set(ip, { count: 1, windowStart: now });
    return next();
  }
  record.count += 1;
  if (record.count > MAX_REQUESTS) {
    return res.status(429).json({
      error: "L\xEDmite de peticiones por minuto alcanzado. Espere unos segundos."
    });
  }
  next();
}
function authRequiredMiddleware(req, res, next) {
  const fullPath = (req.baseUrl || "") + (req.path || "");
  if (fullPath === "/api/auth/login" || fullPath === "/api/health" || fullPath === "/api/public-brand" || req.originalUrl.startsWith("/api/auth/login") || req.originalUrl.startsWith("/api/health") || req.originalUrl.startsWith("/api/public-brand")) {
    return next();
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Acceso no autorizado. Inicia sesi\xF3n para continuar.",
      codigo: "REQUIRES_LOGIN"
    });
  }
  const token = authHeader.split(" ")[1];
  const user = validateSession(token);
  if (!user) {
    return res.status(401).json({
      error: "Sesi\xF3n expirada o inv\xE1lida. Ingresa nuevamente.",
      codigo: "SESSION_EXPIRED"
    });
  }
  req.user = user;
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user || req.user.rol !== "ADMIN") {
    return res.status(403).json({
      error: "Permiso denegado. Acci\xF3n exclusiva para el Administrador del almac\xE9n."
    });
  }
  next();
}

// server/db.ts
var __dirname = path.dirname(fileURLToPath(import.meta.url));
var PROJECT_ROOT = path.resolve(__dirname, "..");
var DATA_DIR = path.join(PROJECT_ROOT, "data");
var DB_FILE = path.join(DATA_DIR, "db.json");
var DEMO_STORE_ROW_ID = "demo_electricos_store";
var SUPABASE_URL = (process.env.DEMO_SUPABASE_URL || "").replace(/\/$/, "");
var SUPABASE_KEY = process.env.DEMO_SUPABASE_KEY || "";
function isSupabaseEnabled() {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}
function ensureLocalDirs() {
  if (isSupabaseEnabled() || process.env.VERCEL) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
  }
}
ensureLocalDirs();
var DEFAULT_CONFIG = {
  nombreComercial: "ELECTROVOLT MATERIALES EL\xC9CTRICOS",
  razonSocial: "ELECTROVOLT SUMINISTROS EL\xC9CTRICOS S.A.S.",
  nit: "901482310",
  digitoVerificacion: "4",
  regimen: "Comercio de Materiales El\xE9ctricos e Iluminaci\xF3n",
  direccion: "Cra 15 #22-14 Local 102",
  ciudad: "Medell\xEDn",
  departamento: "Antioquia",
  telefono: "300 555 0199",
  emailEmpresa: "ventas@electrovolt-demo.co",
  prefijoVenta: "POS",
  consecutivoVentaActual: 1001,
  prefijoCotizacion: "COT",
  consecutivoCotizacionActual: 1,
  prefijoNotaCredito: "NC",
  consecutivoNotaCreditoActual: 1,
  smtpEmail: "",
  smtpPasswordApp: "",
  mensajePieFactura: "Gracias por comprar en ElectroVolt. Conserve su comprobante para cambios y garant\xEDas el\xE9ctricas."
};
var FECHA_BASE = "2026-11-25T12:00:00.000Z";
function buildCatalogoElectricoInicial() {
  const items = [
    // 1. Cables y Conductores (Por METRO con decimales y por ROLLO)
    {
      codigo: "CAB-001",
      nombre: "Cable THHN #12 AWG Cobre Centelsa (Por Metro)",
      categoria: "Cables y Conductores",
      unidad: "METRO",
      PermiteDecimales: true,
      precioCosto: 2650,
      precioVenta: 3800,
      ivaPorcentaje: 19,
      stock: 300,
      stockMinimo: 50,
      ubicacion: "Carrete A1"
    },
    {
      codigo: "CAB-002",
      nombre: "Cable THHN #14 AWG Cobre Centelsa (Por Metro)",
      categoria: "Cables y Conductores",
      unidad: "METRO",
      PermiteDecimales: true,
      precioCosto: 1850,
      precioVenta: 2700,
      ivaPorcentaje: 19,
      stock: 400,
      stockMinimo: 60,
      ubicacion: "Carrete A2"
    },
    {
      codigo: "CAB-003",
      nombre: "Cable Encauchetado 3x12 AWG Pesado (Por Metro)",
      categoria: "Cables y Conductores",
      unidad: "METRO",
      PermiteDecimales: true,
      precioCosto: 8200,
      precioVenta: 11500,
      ivaPorcentaje: 19,
      stock: 120,
      stockMinimo: 25,
      ubicacion: "Carrete A3"
    },
    {
      codigo: "CAB-004",
      nombre: "Cable D\xFAplex #14 AWG Blanco Flexible (Por Metro)",
      categoria: "Cables y Conductores",
      unidad: "METRO",
      PermiteDecimales: true,
      precioCosto: 2400,
      precioVenta: 3500,
      ivaPorcentaje: 19,
      stock: 200,
      stockMinimo: 40,
      ubicacion: "Carrete A4"
    },
    {
      codigo: "CAB-005",
      nombre: "Rollo Cable THHN #12 AWG x 100m Sellado",
      categoria: "Cables y Conductores",
      unidad: "ROLLO",
      PermiteDecimales: false,
      precioCosto: 252e3,
      precioVenta: 345e3,
      ivaPorcentaje: 19,
      stock: 8,
      stockMinimo: 3,
      ubicacion: "Estante B1"
    },
    {
      codigo: "CAB-006",
      nombre: "Cable UTP Categor\xEDa 6 Cobre Interior (Por Metro)",
      categoria: "Cables y Conductores",
      unidad: "METRO",
      PermiteDecimales: true,
      precioCosto: 1450,
      precioVenta: 2200,
      ivaPorcentaje: 19,
      stock: 305,
      stockMinimo: 50,
      ubicacion: "Caja Red A5"
    },
    // 2. Protección y Tableros
    {
      codigo: "BRK-001",
      nombre: "Breaker Enchufable Monopolar 1x20A Luminex",
      categoria: "Protecci\xF3n y Tableros",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 14800,
      precioVenta: 22e3,
      ivaPorcentaje: 19,
      stock: 45,
      stockMinimo: 10,
      ubicacion: "Vitrina P1"
    },
    {
      codigo: "BRK-002",
      nombre: "Breaker Enchufable Monopolar 1x30A Luminex",
      categoria: "Protecci\xF3n y Tableros",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 15200,
      precioVenta: 23e3,
      ivaPorcentaje: 19,
      stock: 35,
      stockMinimo: 10,
      ubicacion: "Vitrina P1"
    },
    {
      codigo: "BRK-003",
      nombre: "Breaker Enchufable Bif\xE1sico 2x40A Ducha/Estufa",
      categoria: "Protecci\xF3n y Tableros",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 34500,
      precioVenta: 49e3,
      ivaPorcentaje: 19,
      stock: 22,
      stockMinimo: 6,
      ubicacion: "Vitrina P2"
    },
    {
      codigo: "BRK-004",
      nombre: "Tablero Bif\xE1sico 8 Circuitos con Puerta Met\xE1lica",
      categoria: "Protecci\xF3n y Tableros",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 68e3,
      precioVenta: 96e3,
      ivaPorcentaje: 19,
      stock: 12,
      stockMinimo: 4,
      ubicacion: "Estante P3"
    },
    {
      codigo: "BRK-005",
      nombre: "Tablero Monof\xE1sico 4 Circuitos Sobreponer",
      categoria: "Protecci\xF3n y Tableros",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 39e3,
      precioVenta: 56e3,
      ivaPorcentaje: 19,
      stock: 15,
      stockMinimo: 4,
      ubicacion: "Estante P3"
    },
    {
      codigo: "BRK-006",
      nombre: "Protector Sobretensi\xF3n DPS Riel DIN 1P 40kA",
      categoria: "Protecci\xF3n y Tableros",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 54e3,
      precioVenta: 78e3,
      ivaPorcentaje: 19,
      stock: 10,
      stockMinimo: 3,
      ubicacion: "Vitrina P2"
    },
    // 3. Iluminación LED
    {
      codigo: "LED-001",
      nombre: "Bombillo LED 9W E27 Luz Blanca 6500K Sylvania",
      categoria: "Iluminaci\xF3n LED",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 3900,
      precioVenta: 6500,
      ivaPorcentaje: 19,
      stock: 80,
      stockMinimo: 20,
      ubicacion: "Estante L1"
    },
    {
      codigo: "LED-002",
      nombre: "Bombillo LED 15W Alta Potencia Luz Fr\xEDa",
      categoria: "Iluminaci\xF3n LED",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 6800,
      precioVenta: 10500,
      ivaPorcentaje: 19,
      stock: 50,
      stockMinimo: 15,
      ubicacion: "Estante L1"
    },
    {
      codigo: "LED-003",
      nombre: "Panel LED Incrustar Redondo 18W 6500K Multivoltaje",
      categoria: "Iluminaci\xF3n LED",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 11500,
      precioVenta: 17900,
      ivaPorcentaje: 19,
      stock: 40,
      stockMinimo: 10,
      ubicacion: "Estante L2"
    },
    {
      codigo: "LED-004",
      nombre: "Panel LED Sobreponer Cuadrado 24W Luz Blanca",
      categoria: "Iluminaci\xF3n LED",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 18500,
      precioVenta: 27500,
      ivaPorcentaje: 19,
      stock: 28,
      stockMinimo: 8,
      ubicacion: "Estante L2"
    },
    {
      codigo: "LED-005",
      nombre: "Reflector LED Exterior IP66 50W Luz Blanca",
      categoria: "Iluminaci\xF3n LED",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 29e3,
      precioVenta: 44e3,
      ivaPorcentaje: 19,
      stock: 16,
      stockMinimo: 5,
      ubicacion: "Estante L3"
    },
    {
      codigo: "LED-006",
      nombre: "Tubo LED T8 18W 1.20m Vidrio Conexi\xF3n 1 Extremo",
      categoria: "Iluminaci\xF3n LED",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 7200,
      precioVenta: 11500,
      ivaPorcentaje: 19,
      stock: 36,
      stockMinimo: 12,
      ubicacion: "Rack Tubos L4"
    },
    // 4. Tomas, Interruptores y Aparatos
    {
      codigo: "TOM-001",
      nombre: "Toma Doble con Polo a Tierra 15A L\xEDnea Blanca",
      categoria: "Tomas e Interruptores",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 6400,
      precioVenta: 9800,
      ivaPorcentaje: 19,
      stock: 60,
      stockMinimo: 15,
      ubicacion: "G\xF3ndola T1"
    },
    {
      codigo: "TOM-002",
      nombre: "Interruptor Sencillo Conmutable L\xEDnea Blanca",
      categoria: "Tomas e Interruptores",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 5600,
      precioVenta: 8500,
      ivaPorcentaje: 19,
      stock: 55,
      stockMinimo: 15,
      ubicacion: "G\xF3ndola T1"
    },
    {
      codigo: "TOM-003",
      nombre: "Interruptor Doble Conmutable L\xEDnea Blanca",
      categoria: "Tomas e Interruptores",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 7900,
      precioVenta: 12e3,
      ivaPorcentaje: 19,
      stock: 42,
      stockMinimo: 12,
      ubicacion: "G\xF3ndola T2"
    },
    {
      codigo: "TOM-004",
      nombre: "Toma GFCI Cortacircuito Zonas H\xFAmedas 15A Certificada",
      categoria: "Tomas e Interruptores",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 29500,
      precioVenta: 43e3,
      ivaPorcentaje: 19,
      stock: 18,
      stockMinimo: 5,
      ubicacion: "G\xF3ndola T3"
    },
    {
      codigo: "TOM-005",
      nombre: "Plaf\xF3n Roseta Redonda PVC E27 Blanca",
      categoria: "Tomas e Interruptores",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 2100,
      precioVenta: 3800,
      ivaPorcentaje: 19,
      stock: 70,
      stockMinimo: 20,
      ubicacion: "G\xF3ndola T4"
    },
    // 5. Tubería Conduit y Canalización
    {
      codigo: "TUB-001",
      nombre: 'Tubo Conduit PVC 1/2" x 3m Verde El\xE9ctrico',
      categoria: "Tuber\xEDa y Canalizaci\xF3n",
      unidad: "TRAMO",
      PermiteDecimales: false,
      precioCosto: 4300,
      precioVenta: 6800,
      ivaPorcentaje: 19,
      stock: 90,
      stockMinimo: 20,
      ubicacion: "Bodega Tubos C1"
    },
    {
      codigo: "TUB-002",
      nombre: 'Tubo Conduit PVC 3/4" x 3m Verde El\xE9ctrico',
      categoria: "Tuber\xEDa y Canalizaci\xF3n",
      unidad: "TRAMO",
      PermiteDecimales: false,
      precioCosto: 6200,
      precioVenta: 9500,
      ivaPorcentaje: 19,
      stock: 65,
      stockMinimo: 15,
      ubicacion: "Bodega Tubos C2"
    },
    {
      codigo: "TUB-003",
      nombre: "Canaleta Adhesiva PVC 20x12mm x 2m Blanca",
      categoria: "Tuber\xEDa y Canalizaci\xF3n",
      unidad: "TRAMO",
      PermiteDecimales: false,
      precioCosto: 4800,
      precioVenta: 7900,
      ivaPorcentaje: 19,
      stock: 50,
      stockMinimo: 12,
      ubicacion: "Bodega Tubos C3"
    },
    {
      codigo: "TUB-004",
      nombre: 'Caja Rectangular PVC 2x4" Pesada',
      categoria: "Tuber\xEDa y Canalizaci\xF3n",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 950,
      precioVenta: 1800,
      ivaPorcentaje: 19,
      stock: 120,
      stockMinimo: 30,
      ubicacion: "Gaveta C4"
    },
    {
      codigo: "TUB-005",
      nombre: 'Caja Octagonal PVC 4" para Plaf\xF3n/Luminaria',
      categoria: "Tuber\xEDa y Canalizaci\xF3n",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 1100,
      precioVenta: 2e3,
      ivaPorcentaje: 19,
      stock: 100,
      stockMinimo: 25,
      ubicacion: "Gaveta C5"
    },
    // 6. Accesorios y Herramienta Eléctrica
    {
      codigo: "ACC-001",
      nombre: "Cinta Aislante El\xE9ctrica Super 33+ 3M 18m",
      categoria: "Accesorios y Herramienta",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 16500,
      precioVenta: 24500,
      ivaPorcentaje: 19,
      stock: 30,
      stockMinimo: 8,
      ubicacion: "Mostrador M1"
    },
    {
      codigo: "ACC-002",
      nombre: "Cinta Aislante PVC Econ\xF3mica 10m Negra",
      categoria: "Accesorios y Herramienta",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 2200,
      precioVenta: 3900,
      ivaPorcentaje: 19,
      stock: 65,
      stockMinimo: 15,
      ubicacion: "Mostrador M1"
    },
    {
      codigo: "ACC-003",
      nombre: "Bolsa Amarres Pl\xE1sticos 20cm x 100 Unidades",
      categoria: "Accesorios y Herramienta",
      unidad: "BOLSA",
      PermiteDecimales: false,
      precioCosto: 4900,
      precioVenta: 8200,
      ivaPorcentaje: 19,
      stock: 40,
      stockMinimo: 10,
      ubicacion: "Mostrador M2"
    },
    {
      codigo: "ACC-004",
      nombre: "Mult\xEDmetro Digital Autorango 600V con Puntas",
      categoria: "Accesorios y Herramienta",
      unidad: "UND",
      PermiteDecimales: false,
      precioCosto: 48e3,
      precioVenta: 72e3,
      ivaPorcentaje: 19,
      stock: 9,
      stockMinimo: 3,
      ubicacion: "Vitrina H1"
    }
  ];
  return items.map((item, idx) => ({
    ...item,
    id: `elec-${idx + 1}`,
    activo: true,
    updatedAt: FECHA_BASE
  }));
}
var CLIENTES_INICIALES = [
  {
    id: "cli-consumidor-final",
    tipoDocumento: "CONSUMIDOR_FINAL",
    documento: "222222222222",
    nombre: "CONSUMIDOR FINAL",
    telefono: "3005550199",
    email: "ventas@electrovolt-demo.co",
    direccion: "Mostrador Principal",
    ciudad: "Medell\xEDn"
  }
];
function initDefaultUsuarios() {
  const adminCreds = hashPassword("Electro2026*");
  const cajeroCreds = hashPassword("Cajero2026*");
  return [
    {
      id: "usr-admin",
      username: "admin",
      nombre: "Administrador ElectroVolt",
      rol: "ADMIN",
      activo: true,
      passwordHash: adminCreds.hash,
      salt: adminCreds.salt
    },
    {
      id: "usr-cajero",
      username: "cajero",
      nombre: "Cajero Mostrador",
      rol: "CAJERO",
      activo: true,
      passwordHash: cajeroCreds.hash,
      salt: cajeroCreds.salt
    }
  ];
}
function buildCleanDemoSeed(preserveUsers, repopulateCatalog = false) {
  const productos = repopulateCatalog ? buildCatalogoElectricoInicial() : [];
  const kardex = repopulateCatalog ? productos.map((p) => ({
    id: `kar-init-${p.id}`,
    fecha: FECHA_BASE,
    productoId: p.id,
    productoNombre: p.nombre,
    tipo: "AJUSTE_INVENTARIO",
    cantidad: p.stock,
    stockAnterior: 0,
    stockNuevo: p.stock,
    referencia: "Inventario Inicial Almac\xE9n El\xE9ctrico",
    costoUnitario: p.precioCosto
  })) : [];
  return {
    productos,
    clientes: [...CLIENTES_INICIALES],
    ventas: [],
    cotizaciones: [],
    kardex,
    config: { ...DEFAULT_CONFIG },
    cajasDiarias: [],
    usuarios: preserveUsers && preserveUsers.length > 0 ? preserveUsers : initDefaultUsuarios(),
    notasCredito: []
  };
}
function normalizeDb(parsed) {
  if (!parsed.cajasDiarias) parsed.cajasDiarias = [];
  if (!parsed.notasCredito) parsed.notasCredito = [];
  if (!parsed.cotizaciones) parsed.cotizaciones = [];
  if (!parsed.ventas) parsed.ventas = [];
  if (!parsed.kardex) parsed.kardex = [];
  if (!parsed.productos) {
    parsed.productos = [];
  }
  if (!parsed.clientes || parsed.clientes.length === 0) {
    parsed.clientes = [...CLIENTES_INICIALES];
  }
  if (!parsed.config) {
    parsed.config = { ...DEFAULT_CONFIG };
  } else {
    parsed.config = { ...DEFAULT_CONFIG, ...parsed.config };
  }
  if (!parsed.usuarios || parsed.usuarios.length === 0) {
    parsed.usuarios = initDefaultUsuarios();
  }
  return parsed;
}
function getSupabaseHeaders(extra) {
  const headers = {
    apikey: SUPABASE_KEY,
    "Content-Type": "application/json",
    ...extra
  };
  if (!SUPABASE_KEY.startsWith("sb_secret_") && SUPABASE_KEY.split(".").length === 3) {
    headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return headers;
}
function getLocalDbPath() {
  return process.env.VERCEL ? "/tmp/electrovolt-demo-db.json" : DB_FILE;
}
async function readDb() {
  if (isSupabaseEnabled()) {
    const url = `${SUPABASE_URL}/rest/v1/ferreteria_store?id=eq.${DEMO_STORE_ROW_ID}&select=data`;
    const res = await fetch(url, {
      method: "GET",
      headers: getSupabaseHeaders(),
      cache: "no-store"
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Error leyendo almacenamiento Demo (${res.status}): ${errText}`);
    }
    const rows = await res.json();
    if (rows && rows.length > 0 && rows[0].data) {
      return normalizeDb(rows[0].data);
    }
    const seed = buildCleanDemoSeed();
    await writeDb(seed);
    return seed;
  }
  const targetFile = getLocalDbPath();
  if (!fs.existsSync(targetFile)) {
    const seed = fs.existsSync(DB_FILE) ? normalizeDb(JSON.parse(fs.readFileSync(DB_FILE, "utf8"))) : buildCleanDemoSeed();
    fs.writeFileSync(targetFile, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
  const raw = fs.readFileSync(targetFile, "utf8");
  const parsed = JSON.parse(raw);
  return normalizeDb(parsed);
}
async function writeDb(data) {
  if (isSupabaseEnabled()) {
    const url = `${SUPABASE_URL}/rest/v1/ferreteria_store?on_conflict=id`;
    const res = await fetch(url, {
      method: "POST",
      headers: getSupabaseHeaders({
        Prefer: "resolution=merge-duplicates,return=minimal"
      }),
      body: JSON.stringify({
        id: DEMO_STORE_ROW_ID,
        data,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      })
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Error guardando almacenamiento Demo (${res.status}): ${errText}`);
    }
    return;
  }
  const targetFile = getLocalDbPath();
  fs.writeFileSync(targetFile, JSON.stringify(data, null, 2), "utf8");
}
async function resetDemoDb(repopulateCatalog = false) {
  const current = await readDb();
  const clean = buildCleanDemoSeed(current.usuarios, repopulateCatalog);
  clean.config = {
    ...current.config,
    consecutivoVentaActual: 1001,
    consecutivoCotizacionActual: 1,
    consecutivoNotaCreditoActual: 1
  };
  await writeDb(clean);
  return clean;
}

// src/types.ts
var MOTIVOS_NOTA_CREDITO = {
  "1": "Devoluci\xF3n de mercanc\xEDa por el cliente",
  "2": "Anulaci\xF3n total de comprobante de venta",
  "3": "Cambio o garant\xEDa de material el\xE9ctrico",
  "4": "Ajuste de precio o metraje facturado",
  "5": "Descuento comercial acordado"
};

// server/index.ts
var __dirname2 = path2.dirname(fileURLToPath2(import.meta.url));
var PROJECT_ROOT2 = path2.resolve(__dirname2, "..");
function calcularDigitoVerificacionNit(nit) {
  const limpio = nit.replace(/\D/g, "");
  if (!limpio) return "0";
  const primos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  let suma = 0;
  const longitud = limpio.length;
  for (let i = 0; i < longitud && i < primos.length; i++) {
    const digito = parseInt(limpio[longitud - 1 - i], 10);
    suma += digito * primos[i];
  }
  const residuo = suma % 11;
  return residuo > 1 ? String(11 - residuo) : String(residuo);
}
function sanitizeConfigForUser(config, rol) {
  if (rol !== "ADMIN") {
    const { smtpPasswordApp: _omit, ...rest } = config;
    return { ...rest, smtpPasswordApp: "" };
  }
  return {
    ...config,
    smtpPasswordApp: config.smtpPasswordApp ? "********" : ""
  };
}
function createApp() {
  const app2 = express();
  app2.disable("x-powered-by");
  app2.set("trust proxy", 1);
  app2.use(httpsAndSecurityHeadersMiddleware);
  app2.use(express.json({ limit: "2mb" }));
  app2.use(inputSanitizerMiddleware);
  app2.use("/api", apiRateLimiterMiddleware);
  app2.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      app: "electrovolt-pos-demo",
      storage: isSupabaseEnabled() ? "SUPABASE_DEMO_ISOLATED" : "LOCAL_DEMO",
      entorno: process.env.VERCEL ? "VERCEL" : "LOCAL"
    });
  });
  app2.get("/api/public-brand", async (_req, res) => {
    const db = await readDb();
    res.json({
      nombreComercial: db.config.nombreComercial,
      regimen: db.config.regimen,
      ciudad: db.config.ciudad
    });
  });
  app2.post("/api/auth/login", loginRateLimiterMiddleware, async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const { username, password } = req.body;
    if (!username || !password || typeof username !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Debes ingresar usuario y contrase\xF1a" });
    }
    const db = await readDb();
    const userFound = db.usuarios.find(
      (u) => u.username.toLowerCase() === username.toLowerCase().trim() && u.activo
    );
    if (!userFound || !verifyPassword(password, userFound.passwordHash, userFound.salt)) {
      const status = registerFailedLogin(ip);
      return res.status(401).json({
        error: status.blocked ? "Cuenta bloqueada temporalmente por 15 minutos tras 5 intentos fallidos." : `Usuario o contrase\xF1a incorrectos. Intentos restantes: ${status.remaining}`
      });
    }
    clearFailedLogin(ip);
    userFound.ultimoAcceso = (/* @__PURE__ */ new Date()).toISOString();
    await writeDb(db);
    const usuarioPublico = {
      id: userFound.id,
      username: userFound.username,
      nombre: userFound.nombre,
      rol: userFound.rol,
      activo: userFound.activo,
      ultimoAcceso: userFound.ultimoAcceso
    };
    const session = createSession(usuarioPublico, ip);
    res.json({
      ok: true,
      token: session.token,
      expiraEn: session.expiraEn,
      usuario: usuarioPublico
    });
  });
  app2.post("/api/auth/logout", (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      revokeSession(authHeader.split(" ")[1]);
    }
    res.json({ ok: true });
  });
  app2.get("/api/auth/me", (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "No autorizado" });
    }
    const user = validateSession(authHeader.split(" ")[1]);
    if (!user) {
      return res.status(401).json({ error: "Sesi\xF3n expirada" });
    }
    res.json({ usuario: user });
  });
  app2.post(
    "/api/auth/change-password",
    authRequiredMiddleware,
    requireAdmin,
    async (req, res) => {
      const { passwordActual, nuevaPassword, targetUsername } = req.body;
      if (!passwordActual) {
        return res.status(400).json({ error: "Ingresa tu contrase\xF1a actual para confirmar" });
      }
      if (!nuevaPassword || typeof nuevaPassword !== "string" || nuevaPassword.length < 6) {
        return res.status(400).json({ error: "La nueva contrase\xF1a debe tener m\xEDnimo 6 caracteres" });
      }
      const db = await readDb();
      const usuarioActual = db.usuarios.find((u) => u.id === req.user?.id);
      if (!usuarioActual) {
        return res.status(404).json({ error: "Usuario no encontrado" });
      }
      if (!verifyPassword(passwordActual, usuarioActual.passwordHash, usuarioActual.salt)) {
        return res.status(400).json({ error: "La contrase\xF1a actual no coincide" });
      }
      let usuarioObjetivo = usuarioActual;
      if (targetUsername) {
        const encontrado = db.usuarios.find(
          (u) => u.username.toLowerCase() === String(targetUsername).toLowerCase().trim()
        );
        if (!encontrado) {
          return res.status(404).json({ error: "Usuario destino no encontrado" });
        }
        usuarioObjetivo = encontrado;
      }
      const nuevoHash = hashPassword(nuevaPassword);
      usuarioObjetivo.passwordHash = nuevoHash.hash;
      usuarioObjetivo.salt = nuevoHash.salt;
      await writeDb(db);
      res.json({
        ok: true,
        mensaje: `Contrase\xF1a de "${usuarioObjetivo.nombre}" (${usuarioObjetivo.username}) actualizada.`
      });
    }
  );
  app2.use("/api", authRequiredMiddleware);
  app2.get("/api/bootstrap", async (req, res) => {
    const db = await readDb();
    const usuariosPublicos = (db.usuarios || []).map((u) => ({
      id: u.id,
      username: u.username,
      nombre: u.nombre,
      rol: u.rol,
      activo: u.activo,
      ultimoAcceso: u.ultimoAcceso
    }));
    res.json({
      ...db,
      config: sanitizeConfigForUser(db.config, req.user?.rol),
      usuarios: usuariosPublicos
    });
  });
  app2.post("/api/products", async (req, res) => {
    const db = await readDb();
    const body = req.body;
    const precioVenta = Number(body.precioVenta);
    if (!Number.isFinite(precioVenta) || precioVenta < 0) {
      return res.status(400).json({ error: "El precio de venta debe ser un n\xFAmero v\xE1lido mayor o igual a 0" });
    }
    const codigoGenerado = body.codigo && body.codigo.trim() !== "" ? body.codigo.trim().toUpperCase() : `ELEC-${String(db.productos.length + 1).padStart(3, "0")}`;
    const unidad = body.unidad || "UND";
    const unidadesDecimales = ["METRO", "KILO", "LIBRA", "LITRO", "GALON"];
    const stockNum = Number.isFinite(Number(body.stock)) ? Number(body.stock) : 0;
    const costoNum = Number.isFinite(Number(body.precioCosto)) && Number(body.precioCosto) >= 0 ? Number(body.precioCosto) : 0;
    const nuevoProducto = {
      id: `elec-${Date.now()}`,
      codigo: codigoGenerado,
      nombre: (body.nombre || "Material El\xE9ctrico").trim(),
      categoria: body.categoria || "Cables y Conductores",
      unidad,
      PermiteDecimales: typeof body.PermiteDecimales === "boolean" ? body.PermiteDecimales : unidadesDecimales.includes(unidad),
      precioCosto: costoNum,
      precioVenta,
      ivaPorcentaje: Number.isFinite(Number(body.ivaPorcentaje)) ? Number(body.ivaPorcentaje) : 19,
      stock: stockNum,
      stockMinimo: Number.isFinite(Number(body.stockMinimo)) ? Number(body.stockMinimo) : 5,
      ubicacion: body.ubicacion ? body.ubicacion.trim() : void 0,
      activo: true,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.productos.unshift(nuevoProducto);
    db.kardex.unshift({
      id: `kar-${Date.now()}`,
      fecha: (/* @__PURE__ */ new Date()).toISOString(),
      productoId: nuevoProducto.id,
      productoNombre: nuevoProducto.nombre,
      tipo: "CREACION_RAPIDA",
      cantidad: nuevoProducto.stock,
      stockAnterior: 0,
      stockNuevo: nuevoProducto.stock,
      referencia: "Creaci\xF3n de referencia en cat\xE1logo",
      costoUnitario: nuevoProducto.precioCosto
    });
    await writeDb(db);
    res.json({ producto: nuevoProducto, kardex: db.kardex });
  });
  app2.put("/api/products/:id", async (req, res) => {
    const db = await readDb();
    const idx = db.productos.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: "Producto no encontrado" });
    }
    const anterior = db.productos[idx];
    const body = req.body;
    const nuevoStock = body.stock !== void 0 ? Number(body.stock) : anterior.stock;
    if (!Number.isFinite(nuevoStock)) {
      return res.status(400).json({ error: "Cantidad de stock inv\xE1lida" });
    }
    if (nuevoStock !== anterior.stock) {
      db.kardex.unshift({
        id: `kar-${Date.now()}`,
        fecha: (/* @__PURE__ */ new Date()).toISOString(),
        productoId: anterior.id,
        productoNombre: body.nombre || anterior.nombre,
        tipo: "AJUSTE_INVENTARIO",
        cantidad: Number((nuevoStock - anterior.stock).toFixed(2)),
        stockAnterior: anterior.stock,
        stockNuevo: nuevoStock,
        referencia: "Ajuste directo de inventario"
      });
    }
    db.productos[idx] = {
      ...anterior,
      ...body,
      precioCosto: body.precioCosto !== void 0 ? Math.max(0, Number(body.precioCosto) || 0) : anterior.precioCosto,
      precioVenta: body.precioVenta !== void 0 ? Math.max(0, Number(body.precioVenta) || 0) : anterior.precioVenta,
      stock: nuevoStock,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await writeDb(db);
    res.json({ producto: db.productos[idx], kardex: db.kardex });
  });
  app2.post("/api/inventory/entry", async (req, res) => {
    const db = await readDb();
    const { productoId, cantidad, nuevoCosto, nuevoPrecioVenta, referencia } = req.body;
    const prod = db.productos.find((p) => p.id === productoId);
    if (!prod) {
      return res.status(404).json({ error: "Producto no encontrado" });
    }
    const cant = Number(cantidad);
    if (!Number.isFinite(cant) || cant <= 0) {
      return res.status(400).json({ error: "La cantidad de entrada debe ser mayor a cero" });
    }
    const stockAnterior = prod.stock;
    prod.stock = Number((prod.stock + cant).toFixed(2));
    if (nuevoCosto && Number(nuevoCosto) > 0) prod.precioCosto = Number(nuevoCosto);
    if (nuevoPrecioVenta && Number(nuevoPrecioVenta) > 0) prod.precioVenta = Number(nuevoPrecioVenta);
    prod.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    db.kardex.unshift({
      id: `kar-${Date.now()}`,
      fecha: (/* @__PURE__ */ new Date()).toISOString(),
      productoId: prod.id,
      productoNombre: prod.nombre,
      tipo: "ENTRADA_COMPRA",
      cantidad: cant,
      stockAnterior,
      stockNuevo: prod.stock,
      referencia: referencia || "Entrada de almac\xE9n / Compra proveedor el\xE9ctrico",
      costoUnitario: prod.precioCosto
    });
    await writeDb(db);
    res.json({ producto: prod, kardex: db.kardex });
  });
  app2.post("/api/clients", async (req, res) => {
    const db = await readDb();
    const body = req.body;
    const docLimpio = (body.documento || "").trim();
    if (!docLimpio) {
      return res.status(400).json({ error: "El n\xFAmero de documento es obligatorio" });
    }
    const dv = body.tipoDocumento === "NIT" ? body.digitoVerificacion || calcularDigitoVerificacionNit(docLimpio) : void 0;
    const nuevoCliente = {
      id: body.id || `cli-${Date.now()}`,
      tipoDocumento: body.tipoDocumento || "CC",
      documento: docLimpio,
      digitoVerificacion: dv,
      nombre: (body.nombre || "Cliente Mostrador").trim(),
      telefono: (body.telefono || "").trim(),
      email: (body.email || "").trim(),
      direccion: (body.direccion || "Ciudad").trim(),
      ciudad: (body.ciudad || db.config.ciudad).trim()
    };
    const existingIdx = db.clientes.findIndex((c) => c.id === nuevoCliente.id);
    if (existingIdx >= 0) {
      db.clientes[existingIdx] = nuevoCliente;
    } else {
      db.clientes.push(nuevoCliente);
    }
    await writeDb(db);
    res.json({ cliente: nuevoCliente, clientes: db.clientes });
  });
  app2.post("/api/sales", async (req, res) => {
    const db = await readDb();
    const {
      clienteId,
      metodoPago,
      montoRecibido,
      items,
      notas
    } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "La venta debe incluir al menos un producto" });
    }
    for (const it of items) {
      const c = Number(it.cantidad);
      const p = Number(it.precioUnitario);
      if (!Number.isFinite(c) || c <= 0 || !Number.isFinite(p) || p < 0) {
        return res.status(400).json({ error: "Cantidad o precio inv\xE1lido en los productos del carrito" });
      }
    }
    const cliente = db.clientes.find((c) => c.id === clienteId) || db.clientes.find((c) => c.tipoDocumento === "CONSUMIDOR_FINAL") || db.clientes[0];
    const ahora = /* @__PURE__ */ new Date();
    const fecha = ahora.toISOString().split("T")[0];
    const hora = ahora.toTimeString().split(" ")[0];
    const prefijo = db.config.prefijoVenta || "POS";
    const consecutivo = db.config.consecutivoVentaActual || 1001;
    const numeroComprobante = `${prefijo}-${consecutivo}`;
    db.config.consecutivoVentaActual = consecutivo + 1;
    let subtotalBase = 0;
    let totalIva = 0;
    let totalDescuento = 0;
    let totalPagar = 0;
    let utilidadEstimada = 0;
    const itemsProcesados = items.map((itemReq) => {
      const prod = db.productos.find((p) => p.id === itemReq.productoId);
      const cantidad = Number(itemReq.cantidad);
      const precioUnitario = Number(itemReq.precioUnitario);
      const descuento = Math.max(0, Number(itemReq.descuento) || 0);
      const ivaPorcentaje = prod ? prod.ivaPorcentaje : 19;
      const costoUnitario = prod ? prod.precioCosto : 0;
      const totalItem = Math.max(0, cantidad * precioUnitario - descuento);
      const subtotalItemBase = ivaPorcentaje > 0 ? totalItem / (1 + ivaPorcentaje / 100) : totalItem;
      const valorIvaItem = totalItem - subtotalItemBase;
      subtotalBase += subtotalItemBase;
      totalIva += valorIvaItem;
      totalDescuento += descuento;
      totalPagar += totalItem;
      utilidadEstimada += totalItem - cantidad * costoUnitario;
      if (prod) {
        const stockAnterior = prod.stock;
        prod.stock = Number((prod.stock - cantidad).toFixed(2));
        prod.updatedAt = ahora.toISOString();
        db.kardex.unshift({
          id: `kar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fecha: ahora.toISOString(),
          productoId: prod.id,
          productoNombre: prod.nombre,
          tipo: "SALIDA_VENTA",
          cantidad: -cantidad,
          stockAnterior,
          stockNuevo: prod.stock,
          referencia: `Venta ${numeroComprobante}`,
          costoUnitario
        });
      }
      return {
        productoId: prod ? prod.id : itemReq.productoId,
        codigo: prod ? prod.codigo : "ELEC-GEN",
        nombre: prod ? prod.nombre : "Material El\xE9ctrico",
        unidad: prod ? prod.unidad : "UND",
        cantidad,
        precioUnitario,
        precioCostoUnitario: costoUnitario,
        descuento,
        ivaPorcentaje,
        subtotalBase: Number(subtotalItemBase.toFixed(2)),
        valorIva: Number(valorIvaItem.toFixed(2)),
        totalItem: Number(totalItem.toFixed(2))
      };
    });
    const metodoFinal = metodoPago === "TRANSFERENCIA" ? "TRANSFERENCIA" : "EFECTIVO";
    const recibido = metodoFinal === "EFECTIVO" ? Math.max(Number(montoRecibido) || totalPagar, totalPagar) : totalPagar;
    const cambio = metodoFinal === "EFECTIVO" ? Math.max(0, recibido - totalPagar) : 0;
    const docClienteDisplay = cliente.tipoDocumento === "NIT" && cliente.digitoVerificacion ? `${cliente.documento}-${cliente.digitoVerificacion}` : cliente.documento;
    const nuevaVenta = {
      id: `ven-${Date.now()}`,
      numero: numeroComprobante,
      fecha,
      hora,
      clienteId: cliente.id,
      clienteNombre: cliente.nombre,
      clienteDocumento: docClienteDisplay,
      clienteTipoDoc: cliente.tipoDocumento,
      clienteEmail: cliente.email,
      clienteTelefono: cliente.telefono,
      clienteDireccion: cliente.direccion,
      metodoPago: metodoFinal,
      montoRecibido: recibido,
      cambioDevuelta: cambio,
      items: itemsProcesados,
      subtotalBase: Number(subtotalBase.toFixed(2)),
      totalIva: Number(totalIva.toFixed(2)),
      totalDescuento: Number(totalDescuento.toFixed(2)),
      totalPagar: Number(totalPagar.toFixed(2)),
      utilidadEstimada: Number(utilidadEstimada.toFixed(2)),
      notas: notas || "",
      estado: "ACTIVA"
    };
    db.ventas.unshift(nuevaVenta);
    await writeDb(db);
    res.json({
      venta: nuevaVenta,
      productos: db.productos,
      kardex: db.kardex,
      config: sanitizeConfigForUser(db.config, req.user?.rol)
    });
  });
  app2.post("/api/sales/:id/send-email", async (req, res) => {
    const db = await readDb();
    const venta = db.ventas.find((v) => v.id === req.params.id);
    if (!venta) {
      return res.status(404).json({ error: "Comprobante no encontrado" });
    }
    const emailDestino = (req.body.email || venta.clienteEmail || "").trim();
    if (!emailDestino || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailDestino)) {
      return res.status(400).json({ error: "Ingresa un correo electr\xF3nico v\xE1lido" });
    }
    if (!db.config.smtpEmail || !db.config.smtpPasswordApp) {
      return res.json({
        ok: false,
        modo: "CONFIGURACION_PENDIENTE",
        error: "Para enviar correos directos con el PDF adjunto, configura el correo Gmail y su clave de aplicaci\xF3n de 16 letras en la pesta\xF1a Almac\xE9n."
      });
    }
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: db.config.smtpEmail,
          pass: db.config.smtpPasswordApp
        }
      });
      const attachments = [];
      if (req.body.pdfBase64 && typeof req.body.pdfBase64 === "string") {
        attachments.push({
          filename: `Comprobante_${venta.numero}.pdf`,
          content: Buffer.from(req.body.pdfBase64, "base64"),
          contentType: "application/pdf"
        });
      }
      const htmlCorreo = `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px 12px;background:#f0f9ff;font-family:Arial,sans-serif;color:#0f172a;">
  <table width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #bae6fd;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:#082f49;padding:22px 24px;color:#ffffff;">
        <h1 style="margin:0;font-size:18px;">${db.config.nombreComercial}</h1>
        <p style="margin:4px 0 0;color:#38bdf8;font-size:12px;">NIT: ${db.config.nit}-${db.config.digitoVerificacion} \u2022 Tel: ${db.config.telefono}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 14px;font-size:14px;">Hola <strong>${venta.clienteNombre}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;">Adjunto encontrar\xE1s el archivo PDF de tu <strong>Comprobante de Venta ${venta.numero}</strong> por valor de <strong>$${Math.round(venta.totalPagar).toLocaleString("es-CO")}</strong>.</p>
        <p style="margin:16px 0 0;font-size:12px;color:#64748b;">${db.config.mensajePieFactura}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
      await transporter.sendMail({
        from: `"${db.config.nombreComercial}" <${db.config.smtpEmail}>`,
        to: emailDestino,
        subject: `Comprobante de Venta ${venta.numero} - ${db.config.nombreComercial}`,
        html: htmlCorreo,
        attachments
      });
      res.json({
        ok: true,
        mensaje: `Comprobante PDF enviado correctamente a ${emailDestino}`
      });
    } catch (err) {
      res.status(500).json({
        error: `Error de env\xEDo SMTP: ${err.message}`
      });
    }
  });
  app2.get("/api/credit-notes", async (_req, res) => {
    const db = await readDb();
    res.json({ notasCredito: db.notasCredito || [] });
  });
  app2.post("/api/credit-notes", async (req, res) => {
    const db = await readDb();
    const {
      ventaId,
      tipoNota,
      motivoCodigo,
      motivoDescripcion,
      observaciones,
      destinoReembolso,
      items
    } = req.body;
    const venta = db.ventas.find((v) => v.id === ventaId);
    if (!venta) {
      return res.status(404).json({ error: "El comprobante de venta original no existe" });
    }
    if (venta.estado === "ANULADA_TOTAL") {
      return res.status(400).json({ error: "Este comprobante ya fue anulado en su totalidad" });
    }
    const ahora = /* @__PURE__ */ new Date();
    const fecha = ahora.toISOString().split("T")[0];
    const hora = ahora.toTimeString().split(" ")[0];
    const notasPrevias = (db.notasCredito || []).filter((nc) => nc.ventaId === venta.id);
    const yaDevueltoMap = {};
    for (const ncPrev of notasPrevias) {
      for (const itPrev of ncPrev.items) {
        yaDevueltoMap[itPrev.productoId] = (yaDevueltoMap[itPrev.productoId] || 0) + (Number(itPrev.cantidadDevuelta) || 0);
      }
    }
    const prefijo = db.config.prefijoNotaCredito || "NC";
    const consecutivo = db.config.consecutivoNotaCreditoActual || 1;
    const numeroNc = `${prefijo}-${String(consecutivo).padStart(3, "0")}`;
    let subtotalBaseNC = 0;
    let totalIvaNC = 0;
    let totalNotaNC = 0;
    let quedanUnidadesSinDevolver = false;
    const itemsProcesadosNC = [];
    for (const itemVenta of venta.items) {
      const yaDev = yaDevueltoMap[itemVenta.productoId] || 0;
      const disponible = Math.max(0, Number((itemVenta.cantidad - yaDev).toFixed(2)));
      const itemDev = items?.find((it) => it.productoId === itemVenta.productoId);
      const cantSolicitada = Number(itemDev?.cantidadDevuelta);
      const cantDev = tipoNota === "ANULACION_TOTAL" ? disponible : Math.min(disponible, Number.isFinite(cantSolicitada) ? Math.max(0, cantSolicitada) : 0);
      if (cantDev < disponible) {
        quedanUnidadesSinDevolver = true;
      }
      if (cantDev > 0) {
        const factor = itemVenta.cantidad > 0 ? cantDev / itemVenta.cantidad : 0;
        const subtotalItemBase = Number((itemVenta.subtotalBase * factor).toFixed(2));
        const valorIvaItem = Number((itemVenta.valorIva * factor).toFixed(2));
        const totalItem = Number((itemVenta.totalItem * factor).toFixed(2));
        subtotalBaseNC += subtotalItemBase;
        totalIvaNC += valorIvaItem;
        totalNotaNC += totalItem;
        const prod = db.productos.find((p) => p.id === itemVenta.productoId);
        if (prod) {
          const stockAnterior = prod.stock;
          prod.stock = Number((prod.stock + cantDev).toFixed(2));
          prod.updatedAt = ahora.toISOString();
          db.kardex.unshift({
            id: `kar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            fecha: ahora.toISOString(),
            productoId: prod.id,
            productoNombre: prod.nombre,
            tipo: "DEVOLUCION_NOTA_CREDITO",
            cantidad: cantDev,
            stockAnterior,
            stockNuevo: prod.stock,
            referencia: `Devoluci\xF3n ${numeroNc} (Ref. ${venta.numero})`,
            costoUnitario: itemVenta.precioCostoUnitario || prod.precioCosto
          });
        }
        itemsProcesadosNC.push({
          productoId: itemVenta.productoId,
          codigo: itemVenta.codigo,
          nombre: itemVenta.nombre,
          unidad: itemVenta.unidad,
          cantidadOriginal: itemVenta.cantidad,
          cantidadDevuelta: cantDev,
          precioUnitario: itemVenta.precioUnitario,
          precioCostoUnitario: itemVenta.precioCostoUnitario,
          descuento: Number((itemVenta.descuento * factor).toFixed(2)),
          ivaPorcentaje: itemVenta.ivaPorcentaje,
          subtotalBase: subtotalItemBase,
          valorIva: valorIvaItem,
          totalItem
        });
      }
    }
    if (itemsProcesadosNC.length === 0) {
      return res.status(400).json({
        error: "Selecciona al menos una unidad o metraje disponible para devolver"
      });
    }
    db.config.consecutivoNotaCreditoActual = consecutivo + 1;
    subtotalBaseNC = Number(subtotalBaseNC.toFixed(2));
    totalIvaNC = Number(totalIvaNC.toFixed(2));
    totalNotaNC = Number(totalNotaNC.toFixed(2));
    const codigoValido = motivoCodigo && MOTIVOS_NOTA_CREDITO[motivoCodigo] ? motivoCodigo : "1";
    const descFinal = motivoDescripcion || MOTIVOS_NOTA_CREDITO[codigoValido];
    const nuevaNotaCredito = {
      id: `nc-${Date.now()}`,
      numero: numeroNc,
      fecha,
      hora,
      ventaId: venta.id,
      ventaNumero: venta.numero,
      clienteId: venta.clienteId,
      clienteNombre: venta.clienteNombre,
      clienteDocumento: venta.clienteDocumento,
      clienteTelefono: venta.clienteTelefono,
      clienteEmail: venta.clienteEmail,
      tipoNota: tipoNota === "ANULACION_TOTAL" ? "ANULACION_TOTAL" : "DEVOLUCION_PARCIAL",
      motivoCodigo: codigoValido,
      motivoDescripcion: descFinal,
      observaciones: observaciones || "",
      items: itemsProcesadosNC,
      subtotalBase: subtotalBaseNC,
      totalIva: totalIvaNC,
      totalNota: totalNotaNC,
      destinoReembolso: destinoReembolso === "SALDO_A_FAVOR" || destinoReembolso === "ANULAR_CREDITO" ? destinoReembolso : "EFECTIVO_CAJA",
      creadoPor: req.user?.nombre || req.user?.username || "Cajero",
      createdAt: ahora.toISOString()
    };
    const nuevoTotalNotas = Number(((venta.montoNotaCreditoTotal || 0) + totalNotaNC).toFixed(2));
    venta.montoNotaCreditoTotal = nuevoTotalNotas;
    venta.notasCreditoIds = [...venta.notasCreditoIds || [], nuevaNotaCredito.id];
    if (tipoNota === "ANULACION_TOTAL" || !quedanUnidadesSinDevolver || nuevoTotalNotas >= venta.totalPagar - 0.5) {
      venta.estado = "ANULADA_TOTAL";
    } else {
      venta.estado = "ANULADA_PARCIAL";
    }
    db.notasCredito.unshift(nuevaNotaCredito);
    await writeDb(db);
    res.json({
      ok: true,
      notaCredito: nuevaNotaCredito,
      venta,
      productos: db.productos,
      kardex: db.kardex,
      config: sanitizeConfigForUser(db.config, req.user?.rol),
      notasCredito: db.notasCredito
    });
  });
  app2.post("/api/quotes", async (req, res) => {
    const db = await readDb();
    const { clienteId, validezDias, items, notas } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Agrega al menos un producto para cotizar" });
    }
    const cliente = db.clientes.find((c) => c.id === clienteId) || db.clientes[0];
    let subtotalBase = 0;
    let totalIva = 0;
    let totalPagar = 0;
    const itemsCot = items.map((itemReq) => {
      const prod = db.productos.find((p) => p.id === itemReq.productoId);
      const cantidad = Math.max(0.01, Number(itemReq.cantidad) || 1);
      const precioUnitario = Math.max(0, Number(itemReq.precioUnitario) || (prod ? prod.precioVenta : 0));
      const ivaPorcentaje = prod ? prod.ivaPorcentaje : 19;
      const totalItem = cantidad * precioUnitario;
      const base = ivaPorcentaje > 0 ? totalItem / (1 + ivaPorcentaje / 100) : totalItem;
      const iva = totalItem - base;
      subtotalBase += base;
      totalIva += iva;
      totalPagar += totalItem;
      return {
        productoId: prod ? prod.id : itemReq.productoId,
        codigo: prod ? prod.codigo : "ELEC-001",
        nombre: prod ? prod.nombre : "Material El\xE9ctrico",
        unidad: prod ? prod.unidad : "UND",
        cantidad,
        precioUnitario,
        precioCostoUnitario: prod ? prod.precioCosto : 0,
        descuento: 0,
        ivaPorcentaje,
        subtotalBase: Number(base.toFixed(2)),
        valorIva: Number(iva.toFixed(2)),
        totalItem: Number(totalItem.toFixed(2))
      };
    });
    const prefijoCot = db.config.prefijoCotizacion || "COT";
    const consCot = db.config.consecutivoCotizacionActual || 1;
    const numeroCot = `${prefijoCot}-${String(consCot).padStart(3, "0")}`;
    db.config.consecutivoCotizacionActual = consCot + 1;
    const nuevaCot = {
      id: `cot-${Date.now()}`,
      numero: numeroCot,
      fecha: (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
      validezDias: Number(validezDias) || 8,
      clienteId: cliente.id,
      clienteNombre: cliente.nombre,
      clienteDocumento: cliente.documento,
      clienteTelefono: cliente.telefono,
      clienteEmail: cliente.email,
      items: itemsCot,
      subtotalBase: Number(subtotalBase.toFixed(2)),
      totalIva: Number(totalIva.toFixed(2)),
      totalPagar: Number(totalPagar.toFixed(2)),
      notas: notas || "",
      estado: "ACTIVA"
    };
    db.cotizaciones.unshift(nuevaCot);
    await writeDb(db);
    res.json({ cotizacion: nuevaCot, cotizaciones: db.cotizaciones });
  });
  app2.post("/api/caja/abrir", async (req, res) => {
    const db = await readDb();
    const { fecha, baseInicial, observaciones } = req.body;
    const fechaDia = fecha || (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const horaActual = (/* @__PURE__ */ new Date()).toTimeString().split(" ")[0];
    const baseNum = Math.max(0, Number(baseInicial) || 0);
    const idx = db.cajasDiarias.findIndex((c) => c.fecha === fechaDia);
    if (idx >= 0) {
      db.cajasDiarias[idx] = {
        ...db.cajasDiarias[idx],
        estado: "ABIERTA",
        baseInicial: baseNum,
        observaciones: observaciones ?? db.cajasDiarias[idx].observaciones
      };
    } else {
      db.cajasDiarias.unshift({
        fecha: fechaDia,
        estado: "ABIERTA",
        horaApertura: horaActual,
        baseInicial: baseNum,
        ventasEfectivo: 0,
        ventasTransferencia: 0,
        totalVendido: 0,
        efectivoEsperadoEnCajon: baseNum,
        observaciones: observaciones || ""
      });
    }
    await writeDb(db);
    res.json({ cajasDiarias: db.cajasDiarias });
  });
  app2.post("/api/caja/cerrar", async (req, res) => {
    const db = await readDb();
    const { fecha, baseInicial, efectivoContadoCierre, observaciones } = req.body;
    const fechaDia = fecha || (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const horaActual = (/* @__PURE__ */ new Date()).toTimeString().split(" ")[0];
    const ventasDelDia = db.ventas.filter((v) => v.fecha === fechaDia);
    const ventasEfectivo = ventasDelDia.filter((v) => v.metodoPago === "EFECTIVO").reduce((acc, v) => acc + v.totalPagar, 0);
    const ventasTransferencia = ventasDelDia.filter((v) => v.metodoPago === "TRANSFERENCIA").reduce((acc, v) => acc + v.totalPagar, 0);
    const reembolsosEfectivo = (db.notasCredito || []).filter((nc) => nc.fecha === fechaDia && nc.destinoReembolso === "EFECTIVO_CAJA").reduce((acc, nc) => acc + nc.totalNota, 0);
    const totalNotasDia = (db.notasCredito || []).filter((nc) => nc.fecha === fechaDia).reduce((acc, nc) => acc + nc.totalNota, 0);
    const idx = db.cajasDiarias.findIndex((c) => c.fecha === fechaDia);
    const baseNum = baseInicial !== void 0 ? Math.max(0, Number(baseInicial) || 0) : idx >= 0 ? db.cajasDiarias[idx].baseInicial : 0;
    const esperado = Math.max(0, baseNum + ventasEfectivo - reembolsosEfectivo);
    const contado = efectivoContadoCierre !== void 0 && efectivoContadoCierre !== "" ? Math.max(0, Number(efectivoContadoCierre) || 0) : esperado;
    const registroCerrado = {
      fecha: fechaDia,
      estado: "CERRADA",
      horaApertura: idx >= 0 ? db.cajasDiarias[idx].horaApertura : "08:00:00",
      horaCierre: horaActual,
      baseInicial: baseNum,
      ventasEfectivo: Math.max(0, ventasEfectivo - reembolsosEfectivo),
      ventasTransferencia,
      totalVendido: Math.max(0, ventasEfectivo + ventasTransferencia - totalNotasDia),
      efectivoEsperadoEnCajon: esperado,
      efectivoContadoCierre: contado,
      diferenciaCierre: contado - esperado,
      observaciones: observaciones || ""
    };
    if (idx >= 0) {
      db.cajasDiarias[idx] = registroCerrado;
    } else {
      db.cajasDiarias.unshift(registroCerrado);
    }
    await writeDb(db);
    res.json({ cajasDiarias: db.cajasDiarias });
  });
  app2.post("/api/config", requireAdmin, async (req, res) => {
    const db = await readDb();
    const body = req.body;
    const nitLimpio = (body.nit || db.config.nit).replace(/\D/g, "");
    const nuevaClaveSmtp = body.smtpPasswordApp === "********" || body.smtpPasswordApp === void 0 ? db.config.smtpPasswordApp : body.smtpPasswordApp;
    db.config = {
      ...db.config,
      ...body,
      nit: nitLimpio,
      digitoVerificacion: calcularDigitoVerificacionNit(nitLimpio),
      smtpPasswordApp: nuevaClaveSmtp
    };
    await writeDb(db);
    res.json({ config: sanitizeConfigForUser(db.config, req.user?.rol) });
  });
  app2.post("/api/demo/reset", requireAdmin, async (req, res) => {
    const restaurarCatalogo = req.body && req.body.restaurarCatalogo === true;
    const clean = await resetDemoDb(restaurarCatalogo);
    res.json({
      ok: true,
      mensaje: restaurarCatalogo ? "Cat\xE1logo de demostraci\xF3n cargado con \xE9xito: 32 referencias el\xE9ctricas y stock inicial." : "Base de datos limpiada completamente: 0 productos en inventario y 0 transacciones.",
      productos: clean.productos,
      clientes: clean.clientes,
      ventas: clean.ventas,
      cotizaciones: clean.cotizaciones,
      kardex: clean.kardex,
      cajasDiarias: clean.cajasDiarias,
      notasCredito: clean.notasCredito,
      config: sanitizeConfigForUser(clean.config, req.user?.rol)
    });
  });
  app2.post("/api/demo/wipe", requireAdmin, async (req, res) => {
    const clean = await resetDemoDb(false);
    res.json({
      ok: true,
      mensaje: "Base de datos limpiada completamente: 0 productos en inventario y 0 transacciones.",
      productos: clean.productos,
      clientes: clean.clientes,
      ventas: clean.ventas,
      cotizaciones: clean.cotizaciones,
      kardex: clean.kardex,
      cajasDiarias: clean.cajasDiarias,
      notasCredito: clean.notasCredito,
      config: sanitizeConfigForUser(clean.config, req.user?.rol)
    });
  });
  return app2;
}
async function startServer() {
  const app2 = createApp();
  const PORT = Number(process.env.PORT) || 3050;
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      root: PROJECT_ROOT2,
      server: { middlewareMode: true },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  } else {
    const distPath = path2.join(PROJECT_ROOT2, "dist");
    app2.use(express.static(distPath));
    app2.get("*", (_req, res) => {
      res.sendFile(path2.join(distPath, "index.html"));
    });
  }
  app2.listen(PORT, "0.0.0.0", () => {
    console.log(`
=============================================================`);
    console.log(`\u26A1 ELECTROVOLT POS DEMO CORRIENDO EN: http://localhost:${PORT}`);
    console.log(`=============================================================
`);
  });
}
var isDirectRun = Boolean(process.argv[1]) && path2.resolve(process.argv[1]) === fileURLToPath2(import.meta.url);
if (isDirectRun && !process.env.VERCEL) {
  startServer();
}

// server/vercel-entry.ts
var app = createApp();
var vercel_entry_default = app;
export {
  vercel_entry_default as default
};
