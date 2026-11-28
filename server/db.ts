import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  Cliente,
  ConfiguracionEmpresa,
  Cotizacion,
  MovimientoKardex,
  NotaCredito,
  Producto,
  RegistroCajaDiaria,
  UsuarioConPassword,
  Venta,
} from '../src/types.ts';
import { hashPassword } from './security.ts';

export interface DatabaseSchema {
  productos: Producto[];
  clientes: Cliente[];
  ventas: Venta[];
  cotizaciones: Cotizacion[];
  kardex: MovimientoKardex[];
  config: ConfiguracionEmpresa;
  cajasDiarias: RegistroCajaDiaria[];
  usuarios: UsuarioConPassword[];
  notasCredito: NotaCredito[];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// AISLAMIENTO ESTRICTO: Solo usa Supabase si se configuran DEMO_SUPABASE_URL y DEMO_SUPABASE_KEY,
// y SIEMPRE escribe únicamente en la fila id='demo_electricos_store' (jamás toca 'main').
const DEMO_STORE_ROW_ID = 'demo_electricos_store';
const SUPABASE_URL = (process.env.DEMO_SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY = process.env.DEMO_SUPABASE_KEY || '';

export function isSupabaseEnabled(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

function ensureLocalDirs(): void {
  if (isSupabaseEnabled() || process.env.VERCEL) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Entorno serverless de solo lectura
  }
}

ensureLocalDirs();

export const DEFAULT_CONFIG: ConfiguracionEmpresa = {
  nombreComercial: 'ELECTROVOLT MATERIALES ELÉCTRICOS',
  razonSocial: 'ELECTROVOLT SUMINISTROS ELÉCTRICOS S.A.S.',
  nit: '901482310',
  digitoVerificacion: '4',
  regimen: 'Comercio de Materiales Eléctricos e Iluminación',
  direccion: 'Cra 15 #22-14 Local 102',
  ciudad: 'Medellín',
  departamento: 'Antioquia',
  telefono: '300 555 0199',
  emailEmpresa: 'ventas@electrovolt-demo.co',
  prefijoVenta: 'POS',
  consecutivoVentaActual: 1001,
  prefijoCotizacion: 'COT',
  consecutivoCotizacionActual: 1,
  prefijoNotaCredito: 'NC',
  consecutivoNotaCreditoActual: 1,
  smtpEmail: '',
  smtpPasswordApp: '',
  mensajePieFactura:
    'Gracias por comprar en ElectroVolt. Conserve su comprobante para cambios y garantías eléctricas.',
};

const FECHA_BASE = '2026-11-25T12:00:00.000Z';

export function buildCatalogoElectricoInicial(): Producto[] {
  const items: Omit<Producto, 'id' | 'activo' | 'updatedAt'>[] = [
    // 1. Cables y Conductores (Por METRO con decimales y por ROLLO)
    {
      codigo: 'CAB-001',
      nombre: 'Cable THHN #12 AWG Cobre Centelsa (Por Metro)',
      categoria: 'Cables y Conductores',
      unidad: 'METRO',
      PermiteDecimales: true,
      precioCosto: 2650,
      precioVenta: 3800,
      ivaPorcentaje: 19,
      stock: 300,
      stockMinimo: 50,
      ubicacion: 'Carrete A1',
    },
    {
      codigo: 'CAB-002',
      nombre: 'Cable THHN #14 AWG Cobre Centelsa (Por Metro)',
      categoria: 'Cables y Conductores',
      unidad: 'METRO',
      PermiteDecimales: true,
      precioCosto: 1850,
      precioVenta: 2700,
      ivaPorcentaje: 19,
      stock: 400,
      stockMinimo: 60,
      ubicacion: 'Carrete A2',
    },
    {
      codigo: 'CAB-003',
      nombre: 'Cable Encauchetado 3x12 AWG Pesado (Por Metro)',
      categoria: 'Cables y Conductores',
      unidad: 'METRO',
      PermiteDecimales: true,
      precioCosto: 8200,
      precioVenta: 11500,
      ivaPorcentaje: 19,
      stock: 120,
      stockMinimo: 25,
      ubicacion: 'Carrete A3',
    },
    {
      codigo: 'CAB-004',
      nombre: 'Cable Dúplex #14 AWG Blanco Flexible (Por Metro)',
      categoria: 'Cables y Conductores',
      unidad: 'METRO',
      PermiteDecimales: true,
      precioCosto: 2400,
      precioVenta: 3500,
      ivaPorcentaje: 19,
      stock: 200,
      stockMinimo: 40,
      ubicacion: 'Carrete A4',
    },
    {
      codigo: 'CAB-005',
      nombre: 'Rollo Cable THHN #12 AWG x 100m Sellado',
      categoria: 'Cables y Conductores',
      unidad: 'ROLLO',
      PermiteDecimales: false,
      precioCosto: 252000,
      precioVenta: 345000,
      ivaPorcentaje: 19,
      stock: 8,
      stockMinimo: 3,
      ubicacion: 'Estante B1',
    },
    {
      codigo: 'CAB-006',
      nombre: 'Cable UTP Categoría 6 Cobre Interior (Por Metro)',
      categoria: 'Cables y Conductores',
      unidad: 'METRO',
      PermiteDecimales: true,
      precioCosto: 1450,
      precioVenta: 2200,
      ivaPorcentaje: 19,
      stock: 305,
      stockMinimo: 50,
      ubicacion: 'Caja Red A5',
    },

    // 2. Protección y Tableros
    {
      codigo: 'BRK-001',
      nombre: 'Breaker Enchufable Monopolar 1x20A Luminex',
      categoria: 'Protección y Tableros',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 14800,
      precioVenta: 22000,
      ivaPorcentaje: 19,
      stock: 45,
      stockMinimo: 10,
      ubicacion: 'Vitrina P1',
    },
    {
      codigo: 'BRK-002',
      nombre: 'Breaker Enchufable Monopolar 1x30A Luminex',
      categoria: 'Protección y Tableros',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 15200,
      precioVenta: 23000,
      ivaPorcentaje: 19,
      stock: 35,
      stockMinimo: 10,
      ubicacion: 'Vitrina P1',
    },
    {
      codigo: 'BRK-003',
      nombre: 'Breaker Enchufable Bifásico 2x40A Ducha/Estufa',
      categoria: 'Protección y Tableros',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 34500,
      precioVenta: 49000,
      ivaPorcentaje: 19,
      stock: 22,
      stockMinimo: 6,
      ubicacion: 'Vitrina P2',
    },
    {
      codigo: 'BRK-004',
      nombre: 'Tablero Bifásico 8 Circuitos con Puerta Metálica',
      categoria: 'Protección y Tableros',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 68000,
      precioVenta: 96000,
      ivaPorcentaje: 19,
      stock: 12,
      stockMinimo: 4,
      ubicacion: 'Estante P3',
    },
    {
      codigo: 'BRK-005',
      nombre: 'Tablero Monofásico 4 Circuitos Sobreponer',
      categoria: 'Protección y Tableros',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 39000,
      precioVenta: 56000,
      ivaPorcentaje: 19,
      stock: 15,
      stockMinimo: 4,
      ubicacion: 'Estante P3',
    },
    {
      codigo: 'BRK-006',
      nombre: 'Protector Sobretensión DPS Riel DIN 1P 40kA',
      categoria: 'Protección y Tableros',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 54000,
      precioVenta: 78000,
      ivaPorcentaje: 19,
      stock: 10,
      stockMinimo: 3,
      ubicacion: 'Vitrina P2',
    },

    // 3. Iluminación LED
    {
      codigo: 'LED-001',
      nombre: 'Bombillo LED 9W E27 Luz Blanca 6500K Sylvania',
      categoria: 'Iluminación LED',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 3900,
      precioVenta: 6500,
      ivaPorcentaje: 19,
      stock: 80,
      stockMinimo: 20,
      ubicacion: 'Estante L1',
    },
    {
      codigo: 'LED-002',
      nombre: 'Bombillo LED 15W Alta Potencia Luz Fría',
      categoria: 'Iluminación LED',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 6800,
      precioVenta: 10500,
      ivaPorcentaje: 19,
      stock: 50,
      stockMinimo: 15,
      ubicacion: 'Estante L1',
    },
    {
      codigo: 'LED-003',
      nombre: 'Panel LED Incrustar Redondo 18W 6500K Multivoltaje',
      categoria: 'Iluminación LED',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 11500,
      precioVenta: 17900,
      ivaPorcentaje: 19,
      stock: 40,
      stockMinimo: 10,
      ubicacion: 'Estante L2',
    },
    {
      codigo: 'LED-004',
      nombre: 'Panel LED Sobreponer Cuadrado 24W Luz Blanca',
      categoria: 'Iluminación LED',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 18500,
      precioVenta: 27500,
      ivaPorcentaje: 19,
      stock: 28,
      stockMinimo: 8,
      ubicacion: 'Estante L2',
    },
    {
      codigo: 'LED-005',
      nombre: 'Reflector LED Exterior IP66 50W Luz Blanca',
      categoria: 'Iluminación LED',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 29000,
      precioVenta: 44000,
      ivaPorcentaje: 19,
      stock: 16,
      stockMinimo: 5,
      ubicacion: 'Estante L3',
    },
    {
      codigo: 'LED-006',
      nombre: 'Tubo LED T8 18W 1.20m Vidrio Conexión 1 Extremo',
      categoria: 'Iluminación LED',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 7200,
      precioVenta: 11500,
      ivaPorcentaje: 19,
      stock: 36,
      stockMinimo: 12,
      ubicacion: 'Rack Tubos L4',
    },

    // 4. Tomas, Interruptores y Aparatos
    {
      codigo: 'TOM-001',
      nombre: 'Toma Doble con Polo a Tierra 15A Línea Blanca',
      categoria: 'Tomas e Interruptores',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 6400,
      precioVenta: 9800,
      ivaPorcentaje: 19,
      stock: 60,
      stockMinimo: 15,
      ubicacion: 'Góndola T1',
    },
    {
      codigo: 'TOM-002',
      nombre: 'Interruptor Sencillo Conmutable Línea Blanca',
      categoria: 'Tomas e Interruptores',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 5600,
      precioVenta: 8500,
      ivaPorcentaje: 19,
      stock: 55,
      stockMinimo: 15,
      ubicacion: 'Góndola T1',
    },
    {
      codigo: 'TOM-003',
      nombre: 'Interruptor Doble Conmutable Línea Blanca',
      categoria: 'Tomas e Interruptores',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 7900,
      precioVenta: 12000,
      ivaPorcentaje: 19,
      stock: 42,
      stockMinimo: 12,
      ubicacion: 'Góndola T2',
    },
    {
      codigo: 'TOM-004',
      nombre: 'Toma GFCI Cortacircuito Zonas Húmedas 15A Certificada',
      categoria: 'Tomas e Interruptores',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 29500,
      precioVenta: 43000,
      ivaPorcentaje: 19,
      stock: 18,
      stockMinimo: 5,
      ubicacion: 'Góndola T3',
    },
    {
      codigo: 'TOM-005',
      nombre: 'Plafón Roseta Redonda PVC E27 Blanca',
      categoria: 'Tomas e Interruptores',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 2100,
      precioVenta: 3800,
      ivaPorcentaje: 19,
      stock: 70,
      stockMinimo: 20,
      ubicacion: 'Góndola T4',
    },

    // 5. Tubería Conduit y Canalización
    {
      codigo: 'TUB-001',
      nombre: 'Tubo Conduit PVC 1/2" x 3m Verde Eléctrico',
      categoria: 'Tubería y Canalización',
      unidad: 'TRAMO',
      PermiteDecimales: false,
      precioCosto: 4300,
      precioVenta: 6800,
      ivaPorcentaje: 19,
      stock: 90,
      stockMinimo: 20,
      ubicacion: 'Bodega Tubos C1',
    },
    {
      codigo: 'TUB-002',
      nombre: 'Tubo Conduit PVC 3/4" x 3m Verde Eléctrico',
      categoria: 'Tubería y Canalización',
      unidad: 'TRAMO',
      PermiteDecimales: false,
      precioCosto: 6200,
      precioVenta: 9500,
      ivaPorcentaje: 19,
      stock: 65,
      stockMinimo: 15,
      ubicacion: 'Bodega Tubos C2',
    },
    {
      codigo: 'TUB-003',
      nombre: 'Canaleta Adhesiva PVC 20x12mm x 2m Blanca',
      categoria: 'Tubería y Canalización',
      unidad: 'TRAMO',
      PermiteDecimales: false,
      precioCosto: 4800,
      precioVenta: 7900,
      ivaPorcentaje: 19,
      stock: 50,
      stockMinimo: 12,
      ubicacion: 'Bodega Tubos C3',
    },
    {
      codigo: 'TUB-004',
      nombre: 'Caja Rectangular PVC 2x4" Pesada',
      categoria: 'Tubería y Canalización',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 950,
      precioVenta: 1800,
      ivaPorcentaje: 19,
      stock: 120,
      stockMinimo: 30,
      ubicacion: 'Gaveta C4',
    },
    {
      codigo: 'TUB-005',
      nombre: 'Caja Octagonal PVC 4" para Plafón/Luminaria',
      categoria: 'Tubería y Canalización',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 1100,
      precioVenta: 2000,
      ivaPorcentaje: 19,
      stock: 100,
      stockMinimo: 25,
      ubicacion: 'Gaveta C5',
    },

    // 6. Accesorios y Herramienta Eléctrica
    {
      codigo: 'ACC-001',
      nombre: 'Cinta Aislante Eléctrica Super 33+ 3M 18m',
      categoria: 'Accesorios y Herramienta',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 16500,
      precioVenta: 24500,
      ivaPorcentaje: 19,
      stock: 30,
      stockMinimo: 8,
      ubicacion: 'Mostrador M1',
    },
    {
      codigo: 'ACC-002',
      nombre: 'Cinta Aislante PVC Económica 10m Negra',
      categoria: 'Accesorios y Herramienta',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 2200,
      precioVenta: 3900,
      ivaPorcentaje: 19,
      stock: 65,
      stockMinimo: 15,
      ubicacion: 'Mostrador M1',
    },
    {
      codigo: 'ACC-003',
      nombre: 'Bolsa Amarres Plásticos 20cm x 100 Unidades',
      categoria: 'Accesorios y Herramienta',
      unidad: 'BOLSA',
      PermiteDecimales: false,
      precioCosto: 4900,
      precioVenta: 8200,
      ivaPorcentaje: 19,
      stock: 40,
      stockMinimo: 10,
      ubicacion: 'Mostrador M2',
    },
    {
      codigo: 'ACC-004',
      nombre: 'Multímetro Digital Autorango 600V con Puntas',
      categoria: 'Accesorios y Herramienta',
      unidad: 'UND',
      PermiteDecimales: false,
      precioCosto: 48000,
      precioVenta: 72000,
      ivaPorcentaje: 19,
      stock: 9,
      stockMinimo: 3,
      ubicacion: 'Vitrina H1',
    },
  ];

  return items.map((item, idx) => ({
    ...item,
    id: `elec-${idx + 1}`,
    activo: true,
    updatedAt: FECHA_BASE,
  }));
}

const CLIENTES_INICIALES: Cliente[] = [
  {
    id: 'cli-consumidor-final',
    tipoDocumento: 'CONSUMIDOR_FINAL',
    documento: '222222222222',
    nombre: 'CONSUMIDOR FINAL',
    telefono: '3005550199',
    email: 'ventas@electrovolt-demo.co',
    direccion: 'Mostrador Principal',
    ciudad: 'Medellín',
  },
];

function initDefaultUsuarios(): UsuarioConPassword[] {
  const adminCreds = hashPassword('Electro2026*');
  const cajeroCreds = hashPassword('Cajero2026*');

  return [
    {
      id: 'usr-admin',
      username: 'admin',
      nombre: 'Administrador ElectroVolt',
      rol: 'ADMIN',
      activo: true,
      passwordHash: adminCreds.hash,
      salt: adminCreds.salt,
    },
    {
      id: 'usr-cajero',
      username: 'cajero',
      nombre: 'Cajero Mostrador',
      rol: 'CAJERO',
      activo: true,
      passwordHash: cajeroCreds.hash,
      salt: cajeroCreds.salt,
    },
  ];
}

export function buildCleanDemoSeed(
  preserveUsers?: UsuarioConPassword[],
  repopulateCatalog: boolean = false
): DatabaseSchema {
  const productos = repopulateCatalog ? buildCatalogoElectricoInicial() : [];
  const kardex: MovimientoKardex[] = repopulateCatalog
    ? productos.map((p) => ({
        id: `kar-init-${p.id}`,
        fecha: FECHA_BASE,
        productoId: p.id,
        productoNombre: p.nombre,
        tipo: 'AJUSTE_INVENTARIO',
        cantidad: p.stock,
        stockAnterior: 0,
        stockNuevo: p.stock,
        referencia: 'Inventario Inicial Almacén Eléctrico',
        costoUnitario: p.precioCosto,
      }))
    : [];

  return {
    productos,
    clientes: [...CLIENTES_INICIALES],
    ventas: [],
    cotizaciones: [],
    kardex,
    config: { ...DEFAULT_CONFIG },
    cajasDiarias: [],
    usuarios: preserveUsers && preserveUsers.length > 0 ? preserveUsers : initDefaultUsuarios(),
    notasCredito: [],
  };
}

function normalizeDb(parsed: DatabaseSchema): DatabaseSchema {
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

function getSupabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_KEY,
    'Content-Type': 'application/json',
    ...extra,
  };
  if (!SUPABASE_KEY.startsWith('sb_secret_') && SUPABASE_KEY.split('.').length === 3) {
    headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return headers;
}

function getLocalDbPath(): string {
  return process.env.VERCEL ? '/tmp/electrovolt-demo-db.json' : DB_FILE;
}

export async function readDb(): Promise<DatabaseSchema> {
  if (isSupabaseEnabled()) {
    const url = `${SUPABASE_URL}/rest/v1/ferreteria_store?id=eq.${DEMO_STORE_ROW_ID}&select=data`;
    const res = await fetch(url, {
      method: 'GET',
      headers: getSupabaseHeaders(),
      cache: 'no-store',
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Error leyendo almacenamiento Demo (${res.status}): ${errText}`);
    }

    const rows = (await res.json()) as { data?: DatabaseSchema }[];
    if (rows && rows.length > 0 && rows[0].data) {
      return normalizeDb(rows[0].data);
    }

    const seed = buildCleanDemoSeed();
    await writeDb(seed);
    return seed;
  }

  const targetFile = getLocalDbPath();
  if (!fs.existsSync(targetFile)) {
    // En Vercel sin Supabase, copiar semilla de data/db.json si existe o generar limpia
    const seed = fs.existsSync(DB_FILE)
      ? normalizeDb(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')))
      : buildCleanDemoSeed();
    fs.writeFileSync(targetFile, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }

  const raw = fs.readFileSync(targetFile, 'utf8');
  const parsed = JSON.parse(raw) as DatabaseSchema;
  return normalizeDb(parsed);
}

export async function writeDb(data: DatabaseSchema): Promise<void> {
  if (isSupabaseEnabled()) {
    const url = `${SUPABASE_URL}/rest/v1/ferreteria_store?on_conflict=id`;
    const res = await fetch(url, {
      method: 'POST',
      headers: getSupabaseHeaders({
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify({
        id: DEMO_STORE_ROW_ID,
        data,
        updated_at: new Date().toISOString(),
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Error guardando almacenamiento Demo (${res.status}): ${errText}`);
    }
    return;
  }

  const targetFile = getLocalDbPath();
  fs.writeFileSync(targetFile, JSON.stringify(data, null, 2), 'utf8');
}

export async function resetDemoDb(repopulateCatalog: boolean = false): Promise<DatabaseSchema> {
  const current = await readDb();
  const clean = buildCleanDemoSeed(current.usuarios, repopulateCatalog);
  clean.config = {
    ...current.config,
    consecutivoVentaActual: 1001,
    consecutivoCotizacionActual: 1,
    consecutivoNotaCreditoActual: 1,
  };
  await writeDb(clean);
  return clean;
}

export async function wipeAllData(): Promise<DatabaseSchema> {
  return resetDemoDb(false);
}
