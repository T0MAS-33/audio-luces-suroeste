import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { isSupabaseEnabled, readDb, resetDemoDb, writeDb } from './db.ts';
import {
  Cliente,
  ConfiguracionEmpresa,
  Cotizacion,
  ItemNotaCredito,
  ItemVenta,
  MOTIVOS_NOTA_CREDITO,
  MotivoNotaCredito,
  NotaCredito,
  Producto,
  Usuario,
  Venta,
} from '../src/types.ts';
import {
  httpsAndSecurityHeadersMiddleware,
  inputSanitizerMiddleware,
  apiRateLimiterMiddleware,
  loginRateLimiterMiddleware,
  authRequiredMiddleware,
  requireAdmin,
  verifyPassword,
  hashPassword,
  createSession,
  revokeSession,
  validateSession,
  registerFailedLogin,
  clearFailedLogin,
  AuthenticatedRequest,
} from './security.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

function calcularDigitoVerificacionNit(nit: string): string {
  const limpio = nit.replace(/\D/g, '');
  if (!limpio) return '0';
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

function sanitizeConfigForUser(config: ConfiguracionEmpresa, rol?: string): ConfiguracionEmpresa {
  if (rol !== 'ADMIN') {
    const { smtpPasswordApp: _omit, ...rest } = config;
    return { ...rest, smtpPasswordApp: '' };
  }
  return {
    ...config,
    smtpPasswordApp: config.smtpPasswordApp ? '********' : '',
  };
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(httpsAndSecurityHeadersMiddleware);
  app.use(express.json({ limit: '2mb' }));
  app.use(inputSanitizerMiddleware);
  app.use('/api', apiRateLimiterMiddleware);

  // Salud del servidor
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'electrovolt-pos-demo',
      storage: isSupabaseEnabled() ? 'SUPABASE_DEMO_ISOLATED' : 'LOCAL_DEMO',
      entorno: process.env.VERCEL ? 'VERCEL' : 'LOCAL',
    });
  });

  // Marca pública para pantalla de inicio de sesión
  app.get('/api/public-brand', async (_req, res) => {
    const db = await readDb();
    res.json({
      nombreComercial: db.config.nombreComercial,
      regimen: db.config.regimen,
      ciudad: db.config.ciudad,
    });
  });

  // Inicio de sesión
  app.post('/api/auth/login', loginRateLimiterMiddleware, async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const { username, password } = req.body;

    if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Debes ingresar usuario y contraseña' });
    }

    const db = await readDb();
    const userFound = db.usuarios.find(
      (u) => u.username.toLowerCase() === username.toLowerCase().trim() && u.activo
    );

    if (!userFound || !verifyPassword(password, userFound.passwordHash, userFound.salt)) {
      const status = registerFailedLogin(ip);
      return res.status(401).json({
        error: status.blocked
          ? 'Cuenta bloqueada temporalmente por 15 minutos tras 5 intentos fallidos.'
          : `Usuario o contraseña incorrectos. Intentos restantes: ${status.remaining}`,
      });
    }

    clearFailedLogin(ip);

    userFound.ultimoAcceso = new Date().toISOString();
    await writeDb(db);

    const usuarioPublico: Usuario = {
      id: userFound.id,
      username: userFound.username,
      nombre: userFound.nombre,
      rol: userFound.rol,
      activo: userFound.activo,
      ultimoAcceso: userFound.ultimoAcceso,
    };

    const session = createSession(usuarioPublico, ip);
    res.json({
      ok: true,
      token: session.token,
      expiraEn: session.expiraEn,
      usuario: usuarioPublico,
    });
  });

  // Cerrar sesión
  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      revokeSession(authHeader.split(' ')[1]);
    }
    res.json({ ok: true });
  });

  // Validar sesión activa
  app.get('/api/auth/me', (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No autorizado' });
    }
    const user = validateSession(authHeader.split(' ')[1]);
    if (!user) {
      return res.status(401).json({ error: 'Sesión expirada' });
    }
    res.json({ usuario: user });
  });

  // Cambiar contraseña (exclusivo ADMIN)
  app.post(
    '/api/auth/change-password',
    authRequiredMiddleware,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const { passwordActual, nuevaPassword, targetUsername } = req.body;
      if (!passwordActual) {
        return res.status(400).json({ error: 'Ingresa tu contraseña actual para confirmar' });
      }
      if (!nuevaPassword || typeof nuevaPassword !== 'string' || nuevaPassword.length < 6) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener mínimo 6 caracteres' });
      }

      const db = await readDb();
      const usuarioActual = db.usuarios.find((u) => u.id === req.user?.id);
      if (!usuarioActual) {
        return res.status(404).json({ error: 'Usuario no encontrado' });
      }

      if (!verifyPassword(passwordActual, usuarioActual.passwordHash, usuarioActual.salt)) {
        return res.status(400).json({ error: 'La contraseña actual no coincide' });
      }

      let usuarioObjetivo = usuarioActual;
      if (targetUsername) {
        const encontrado = db.usuarios.find(
          (u) => u.username.toLowerCase() === String(targetUsername).toLowerCase().trim()
        );
        if (!encontrado) {
          return res.status(404).json({ error: 'Usuario destino no encontrado' });
        }
        usuarioObjetivo = encontrado;
      }

      const nuevoHash = hashPassword(nuevaPassword);
      usuarioObjetivo.passwordHash = nuevoHash.hash;
      usuarioObjetivo.salt = nuevoHash.salt;
      await writeDb(db);

      res.json({
        ok: true,
        mensaje: `Contraseña de "${usuarioObjetivo.nombre}" (${usuarioObjetivo.username}) actualizada.`,
      });
    }
  );

  // Todas las rutas siguientes exigen autenticación válida
  app.use('/api', authRequiredMiddleware);

  // 1. Carga inicial segura (enmascarando credenciales sensibles)
  app.get('/api/bootstrap', async (req: AuthenticatedRequest, res) => {
    const db = await readDb();
    const usuariosPublicos: Usuario[] = (db.usuarios || []).map((u) => ({
      id: u.id,
      username: u.username,
      nombre: u.nombre,
      rol: u.rol,
      activo: u.activo,
      ultimoAcceso: u.ultimoAcceso,
    }));

    res.json({
      ...db,
      config: sanitizeConfigForUser(db.config, req.user?.rol),
      usuarios: usuariosPublicos,
    });
  });

  // 2. Crear producto eléctrico
  app.post('/api/products', async (req, res) => {
    const db = await readDb();
    const body = req.body as Partial<Producto>;

    const precioVenta = Number(body.precioVenta);
    if (!Number.isFinite(precioVenta) || precioVenta < 0) {
      return res.status(400).json({ error: 'El precio de venta debe ser un número válido mayor o igual a 0' });
    }

    const codigoGenerado =
      body.codigo && body.codigo.trim() !== ''
        ? body.codigo.trim().toUpperCase()
        : `ELEC-${String(db.productos.length + 1).padStart(3, '0')}`;

    const unidad = body.unidad || 'UND';
    const unidadesDecimales = ['METRO', 'KILO', 'LIBRA', 'LITRO', 'GALON'];
    const stockNum = Number.isFinite(Number(body.stock)) ? Number(body.stock) : 0;
    const costoNum = Number.isFinite(Number(body.precioCosto)) && Number(body.precioCosto) >= 0
      ? Number(body.precioCosto)
      : 0;

    const nuevoProducto: Producto = {
      id: `elec-${Date.now()}`,
      codigo: codigoGenerado,
      nombre: (body.nombre || 'Material Eléctrico').trim(),
      categoria: body.categoria || 'Cables y Conductores',
      unidad,
      PermiteDecimales:
        typeof body.PermiteDecimales === 'boolean'
          ? body.PermiteDecimales
          : unidadesDecimales.includes(unidad),
      precioCosto: costoNum,
      precioVenta,
      ivaPorcentaje: Number.isFinite(Number(body.ivaPorcentaje)) ? Number(body.ivaPorcentaje) : 19,
      stock: stockNum,
      stockMinimo: Number.isFinite(Number(body.stockMinimo)) ? Number(body.stockMinimo) : 5,
      ubicacion: body.ubicacion ? body.ubicacion.trim() : undefined,
      activo: true,
      updatedAt: new Date().toISOString(),
    };

    db.productos.unshift(nuevoProducto);

    db.kardex.unshift({
      id: `kar-${Date.now()}`,
      fecha: new Date().toISOString(),
      productoId: nuevoProducto.id,
      productoNombre: nuevoProducto.nombre,
      tipo: 'CREACION_RAPIDA',
      cantidad: nuevoProducto.stock,
      stockAnterior: 0,
      stockNuevo: nuevoProducto.stock,
      referencia: 'Creación de referencia en catálogo',
      costoUnitario: nuevoProducto.precioCosto,
    });

    await writeDb(db);
    res.json({ producto: nuevoProducto, kardex: db.kardex });
  });

  // 3. Actualizar producto
  app.put('/api/products/:id', async (req, res) => {
    const db = await readDb();
    const idx = db.productos.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    const anterior = db.productos[idx];
    const body = req.body as Partial<Producto>;
    const nuevoStock = body.stock !== undefined ? Number(body.stock) : anterior.stock;

    if (!Number.isFinite(nuevoStock)) {
      return res.status(400).json({ error: 'Cantidad de stock inválida' });
    }

    if (nuevoStock !== anterior.stock) {
      db.kardex.unshift({
        id: `kar-${Date.now()}`,
        fecha: new Date().toISOString(),
        productoId: anterior.id,
        productoNombre: body.nombre || anterior.nombre,
        tipo: 'AJUSTE_INVENTARIO',
        cantidad: Number((nuevoStock - anterior.stock).toFixed(2)),
        stockAnterior: anterior.stock,
        stockNuevo: nuevoStock,
        referencia: 'Ajuste directo de inventario',
      });
    }

    db.productos[idx] = {
      ...anterior,
      ...body,
      precioCosto: body.precioCosto !== undefined ? Math.max(0, Number(body.precioCosto) || 0) : anterior.precioCosto,
      precioVenta: body.precioVenta !== undefined ? Math.max(0, Number(body.precioVenta) || 0) : anterior.precioVenta,
      stock: nuevoStock,
      updatedAt: new Date().toISOString(),
    };

    await writeDb(db);
    res.json({ producto: db.productos[idx], kardex: db.kardex });
  });

  // 4. Entrada de mercancía (Compra a proveedor)
  app.post('/api/inventory/entry', async (req, res) => {
    const db = await readDb();
    const { productoId, cantidad, nuevoCosto, nuevoPrecioVenta, referencia } = req.body;
    const prod = db.productos.find((p) => p.id === productoId);
    if (!prod) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    const cant = Number(cantidad);
    if (!Number.isFinite(cant) || cant <= 0) {
      return res.status(400).json({ error: 'La cantidad de entrada debe ser mayor a cero' });
    }

    const stockAnterior = prod.stock;
    prod.stock = Number((prod.stock + cant).toFixed(2));
    if (nuevoCosto && Number(nuevoCosto) > 0) prod.precioCosto = Number(nuevoCosto);
    if (nuevoPrecioVenta && Number(nuevoPrecioVenta) > 0) prod.precioVenta = Number(nuevoPrecioVenta);
    prod.updatedAt = new Date().toISOString();

    db.kardex.unshift({
      id: `kar-${Date.now()}`,
      fecha: new Date().toISOString(),
      productoId: prod.id,
      productoNombre: prod.nombre,
      tipo: 'ENTRADA_COMPRA',
      cantidad: cant,
      stockAnterior,
      stockNuevo: prod.stock,
      referencia: referencia || 'Entrada de almacén / Compra proveedor eléctrico',
      costoUnitario: prod.precioCosto,
    });

    await writeDb(db);
    res.json({ producto: prod, kardex: db.kardex });
  });

  // 5. Crear o actualizar Cliente
  app.post('/api/clients', async (req, res) => {
    const db = await readDb();
    const body = req.body as Partial<Cliente>;
    const docLimpio = (body.documento || '').trim();
    if (!docLimpio) {
      return res.status(400).json({ error: 'El número de documento es obligatorio' });
    }

    const dv =
      body.tipoDocumento === 'NIT'
        ? body.digitoVerificacion || calcularDigitoVerificacionNit(docLimpio)
        : undefined;

    const nuevoCliente: Cliente = {
      id: body.id || `cli-${Date.now()}`,
      tipoDocumento: body.tipoDocumento || 'CC',
      documento: docLimpio,
      digitoVerificacion: dv,
      nombre: (body.nombre || 'Cliente Mostrador').trim(),
      telefono: (body.telefono || '').trim(),
      email: (body.email || '').trim(),
      direccion: (body.direccion || 'Ciudad').trim(),
      ciudad: (body.ciudad || db.config.ciudad).trim(),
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

  // 6. Registrar Venta POS
  app.post('/api/sales', async (req: AuthenticatedRequest, res) => {
    const db = await readDb();
    const {
      clienteId,
      metodoPago,
      montoRecibido,
      items,
      notas,
    }: {
      clienteId: string;
      metodoPago: 'EFECTIVO' | 'TRANSFERENCIA';
      montoRecibido?: number;
      items: {
        productoId: string;
        cantidad: number;
        precioUnitario: number;
        descuento?: number;
      }[];
      notas?: string;
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'La venta debe incluir al menos un producto' });
    }

    for (const it of items) {
      const c = Number(it.cantidad);
      const p = Number(it.precioUnitario);
      if (!Number.isFinite(c) || c <= 0 || !Number.isFinite(p) || p < 0) {
        return res.status(400).json({ error: 'Cantidad o precio inválido en los productos del carrito' });
      }
    }

    const cliente =
      db.clientes.find((c) => c.id === clienteId) ||
      db.clientes.find((c) => c.tipoDocumento === 'CONSUMIDOR_FINAL') ||
      db.clientes[0];

    const ahora = new Date();
    const fecha = ahora.toISOString().split('T')[0];
    const hora = ahora.toTimeString().split(' ')[0];

    const prefijo = db.config.prefijoVenta || 'POS';
    const consecutivo = db.config.consecutivoVentaActual || 1001;
    const numeroComprobante = `${prefijo}-${consecutivo}`;
    db.config.consecutivoVentaActual = consecutivo + 1;

    let subtotalBase = 0;
    let totalIva = 0;
    let totalDescuento = 0;
    let totalPagar = 0;
    let utilidadEstimada = 0;

    const itemsProcesados: ItemVenta[] = items.map((itemReq) => {
      const prod = db.productos.find((p) => p.id === itemReq.productoId);
      const cantidad = Number(itemReq.cantidad);
      const precioUnitario = Number(itemReq.precioUnitario);
      const descuento = Math.max(0, Number(itemReq.descuento) || 0);
      const ivaPorcentaje = prod ? prod.ivaPorcentaje : 19;
      const costoUnitario = prod ? prod.precioCosto : 0;

      const totalItem = Math.max(0, cantidad * precioUnitario - descuento);
      const subtotalItemBase =
        ivaPorcentaje > 0 ? totalItem / (1 + ivaPorcentaje / 100) : totalItem;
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
          tipo: 'SALIDA_VENTA',
          cantidad: -cantidad,
          stockAnterior,
          stockNuevo: prod.stock,
          referencia: `Venta ${numeroComprobante}`,
          costoUnitario,
        });
      }

      return {
        productoId: prod ? prod.id : itemReq.productoId,
        codigo: prod ? prod.codigo : 'ELEC-GEN',
        nombre: prod ? prod.nombre : 'Material Eléctrico',
        unidad: prod ? prod.unidad : 'UND',
        cantidad,
        precioUnitario,
        precioCostoUnitario: costoUnitario,
        descuento,
        ivaPorcentaje,
        subtotalBase: Number(subtotalItemBase.toFixed(2)),
        valorIva: Number(valorIvaItem.toFixed(2)),
        totalItem: Number(totalItem.toFixed(2)),
      };
    });

    const metodoFinal = metodoPago === 'TRANSFERENCIA' ? 'TRANSFERENCIA' : 'EFECTIVO';
    const recibido =
      metodoFinal === 'EFECTIVO'
        ? Math.max(Number(montoRecibido) || totalPagar, totalPagar)
        : totalPagar;
    const cambio = metodoFinal === 'EFECTIVO' ? Math.max(0, recibido - totalPagar) : 0;

    const docClienteDisplay =
      cliente.tipoDocumento === 'NIT' && cliente.digitoVerificacion
        ? `${cliente.documento}-${cliente.digitoVerificacion}`
        : cliente.documento;

    const nuevaVenta: Venta = {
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
      notas: notas || '',
      estado: 'ACTIVA',
    };

    db.ventas.unshift(nuevaVenta);
    await writeDb(db);

    res.json({
      venta: nuevaVenta,
      productos: db.productos,
      kardex: db.kardex,
      config: sanitizeConfigForUser(db.config, req.user?.rol),
    });
  });

  // 7. Enviar Comprobante PDF por Correo Electrónico
  app.post('/api/sales/:id/send-email', async (req, res) => {
    const db = await readDb();
    const venta = db.ventas.find((v) => v.id === req.params.id);
    if (!venta) {
      return res.status(404).json({ error: 'Comprobante no encontrado' });
    }

    const emailDestino = (req.body.email || venta.clienteEmail || '').trim();
    if (!emailDestino || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailDestino)) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido' });
    }

    if (!db.config.smtpEmail || !db.config.smtpPasswordApp) {
      return res.json({
        ok: false,
        modo: 'CONFIGURACION_PENDIENTE',
        error:
          'Para enviar correos directos con el PDF adjunto, configura el correo Gmail y su clave de aplicación de 16 letras en la pestaña Almacén.',
      });
    }

    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: db.config.smtpEmail,
          pass: db.config.smtpPasswordApp,
        },
      });

      const attachments: any[] = [];
      if (req.body.pdfBase64 && typeof req.body.pdfBase64 === 'string') {
        attachments.push({
          filename: `Comprobante_${venta.numero}.pdf`,
          content: Buffer.from(req.body.pdfBase64, 'base64'),
          contentType: 'application/pdf',
        });
      }

      const htmlCorreo = `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px 12px;background:#f0f9ff;font-family:Arial,sans-serif;color:#0f172a;">
  <table width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #bae6fd;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:#082f49;padding:22px 24px;color:#ffffff;">
        <h1 style="margin:0;font-size:18px;">${db.config.nombreComercial}</h1>
        <p style="margin:4px 0 0;color:#38bdf8;font-size:12px;">NIT: ${db.config.nit}-${db.config.digitoVerificacion} • Tel: ${db.config.telefono}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 14px;font-size:14px;">Hola <strong>${venta.clienteNombre}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;">Adjunto encontrarás el archivo PDF de tu <strong>Comprobante de Venta ${venta.numero}</strong> por valor de <strong>$${Math.round(venta.totalPagar).toLocaleString('es-CO')}</strong>.</p>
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
        attachments,
      });

      res.json({
        ok: true,
        mensaje: `Comprobante PDF enviado correctamente a ${emailDestino}`,
      });
    } catch (err: any) {
      res.status(500).json({
        error: `Error de envío SMTP: ${err.message}`,
      });
    }
  });

  // 8. Obtener Notas Crédito
  app.get('/api/credit-notes', async (_req, res) => {
    const db = await readDb();
    res.json({ notasCredito: db.notasCredito || [] });
  });

  // 9. Emitir Nota Crédito (Anulación total o devolución parcial con reingreso a stock)
  app.post('/api/credit-notes', async (req: AuthenticatedRequest, res) => {
    const db = await readDb();
    const {
      ventaId,
      tipoNota,
      motivoCodigo,
      motivoDescripcion,
      observaciones,
      destinoReembolso,
      items,
    }: {
      ventaId: string;
      tipoNota: 'ANULACION_TOTAL' | 'DEVOLUCION_PARCIAL';
      motivoCodigo: MotivoNotaCredito;
      motivoDescripcion?: string;
      observaciones?: string;
      destinoReembolso: 'EFECTIVO_CAJA' | 'SALDO_A_FAVOR' | 'ANULAR_CREDITO';
      items?: { productoId: string; cantidadDevuelta: number }[];
    } = req.body;

    const venta = db.ventas.find((v) => v.id === ventaId);
    if (!venta) {
      return res.status(404).json({ error: 'El comprobante de venta original no existe' });
    }

    if (venta.estado === 'ANULADA_TOTAL') {
      return res.status(400).json({ error: 'Este comprobante ya fue anulado en su totalidad' });
    }

    const ahora = new Date();
    const fecha = ahora.toISOString().split('T')[0];
    const hora = ahora.toTimeString().split(' ')[0];

    const notasPrevias = (db.notasCredito || []).filter((nc) => nc.ventaId === venta.id);
    const yaDevueltoMap: Record<string, number> = {};
    for (const ncPrev of notasPrevias) {
      for (const itPrev of ncPrev.items) {
        yaDevueltoMap[itPrev.productoId] =
          (yaDevueltoMap[itPrev.productoId] || 0) + (Number(itPrev.cantidadDevuelta) || 0);
      }
    }

    const prefijo = db.config.prefijoNotaCredito || 'NC';
    const consecutivo = db.config.consecutivoNotaCreditoActual || 1;
    const numeroNc = `${prefijo}-${String(consecutivo).padStart(3, '0')}`;

    let subtotalBaseNC = 0;
    let totalIvaNC = 0;
    let totalNotaNC = 0;
    let quedanUnidadesSinDevolver = false;

    const itemsProcesadosNC: ItemNotaCredito[] = [];

    for (const itemVenta of venta.items) {
      const yaDev = yaDevueltoMap[itemVenta.productoId] || 0;
      const disponible = Math.max(0, Number((itemVenta.cantidad - yaDev).toFixed(2)));
      const itemDev = items?.find((it) => it.productoId === itemVenta.productoId);
      const cantSolicitada = Number(itemDev?.cantidadDevuelta);
      const cantDev =
        tipoNota === 'ANULACION_TOTAL'
          ? disponible
          : Math.min(disponible, Number.isFinite(cantSolicitada) ? Math.max(0, cantSolicitada) : 0);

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
            tipo: 'DEVOLUCION_NOTA_CREDITO',
            cantidad: cantDev,
            stockAnterior,
            stockNuevo: prod.stock,
            referencia: `Devolución ${numeroNc} (Ref. ${venta.numero})`,
            costoUnitario: itemVenta.precioCostoUnitario || prod.precioCosto,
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
          totalItem,
        });
      }
    }

    if (itemsProcesadosNC.length === 0) {
      return res.status(400).json({
        error: 'Selecciona al menos una unidad o metraje disponible para devolver',
      });
    }

    db.config.consecutivoNotaCreditoActual = consecutivo + 1;

    subtotalBaseNC = Number(subtotalBaseNC.toFixed(2));
    totalIvaNC = Number(totalIvaNC.toFixed(2));
    totalNotaNC = Number(totalNotaNC.toFixed(2));

    const codigoValido: MotivoNotaCredito =
      motivoCodigo && MOTIVOS_NOTA_CREDITO[motivoCodigo] ? motivoCodigo : '1';
    const descFinal = motivoDescripcion || MOTIVOS_NOTA_CREDITO[codigoValido];

    const nuevaNotaCredito: NotaCredito = {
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
      tipoNota: tipoNota === 'ANULACION_TOTAL' ? 'ANULACION_TOTAL' : 'DEVOLUCION_PARCIAL',
      motivoCodigo: codigoValido,
      motivoDescripcion: descFinal,
      observaciones: observaciones || '',
      items: itemsProcesadosNC,
      subtotalBase: subtotalBaseNC,
      totalIva: totalIvaNC,
      totalNota: totalNotaNC,
      destinoReembolso:
        destinoReembolso === 'SALDO_A_FAVOR' || destinoReembolso === 'ANULAR_CREDITO'
          ? destinoReembolso
          : 'EFECTIVO_CAJA',
      creadoPor: req.user?.nombre || req.user?.username || 'Cajero',
      createdAt: ahora.toISOString(),
    };

    const nuevoTotalNotas = Number(((venta.montoNotaCreditoTotal || 0) + totalNotaNC).toFixed(2));
    venta.montoNotaCreditoTotal = nuevoTotalNotas;
    venta.notasCreditoIds = [...(venta.notasCreditoIds || []), nuevaNotaCredito.id];

    if (
      tipoNota === 'ANULACION_TOTAL' ||
      !quedanUnidadesSinDevolver ||
      nuevoTotalNotas >= venta.totalPagar - 0.5
    ) {
      venta.estado = 'ANULADA_TOTAL';
    } else {
      venta.estado = 'ANULADA_PARCIAL';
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
      notasCredito: db.notasCredito,
    });
  });

  // 10. Crear Cotización Comercial
  app.post('/api/quotes', async (req: AuthenticatedRequest, res) => {
    const db = await readDb();
    const { clienteId, validezDias, items, notas } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Agrega al menos un producto para cotizar' });
    }

    const cliente = db.clientes.find((c) => c.id === clienteId) || db.clientes[0];
    let subtotalBase = 0;
    let totalIva = 0;
    let totalPagar = 0;

    const itemsCot: ItemVenta[] = items.map((itemReq: any) => {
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
        codigo: prod ? prod.codigo : 'ELEC-001',
        nombre: prod ? prod.nombre : 'Material Eléctrico',
        unidad: prod ? prod.unidad : 'UND',
        cantidad,
        precioUnitario,
        precioCostoUnitario: prod ? prod.precioCosto : 0,
        descuento: 0,
        ivaPorcentaje,
        subtotalBase: Number(base.toFixed(2)),
        valorIva: Number(iva.toFixed(2)),
        totalItem: Number(totalItem.toFixed(2)),
      };
    });

    const prefijoCot = db.config.prefijoCotizacion || 'COT';
    const consCot = db.config.consecutivoCotizacionActual || 1;
    const numeroCot = `${prefijoCot}-${String(consCot).padStart(3, '0')}`;
    db.config.consecutivoCotizacionActual = consCot + 1;

    const nuevaCot: Cotizacion = {
      id: `cot-${Date.now()}`,
      numero: numeroCot,
      fecha: new Date().toISOString().split('T')[0],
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
      notas: notas || '',
      estado: 'ACTIVA',
    };

    db.cotizaciones.unshift(nuevaCot);
    await writeDb(db);
    res.json({ cotizacion: nuevaCot, cotizaciones: db.cotizaciones });
  });

  // 11. Abrir Caja Diaria
  app.post('/api/caja/abrir', async (req, res) => {
    const db = await readDb();
    const { fecha, baseInicial, observaciones } = req.body;
    const fechaDia = fecha || new Date().toISOString().split('T')[0];
    const horaActual = new Date().toTimeString().split(' ')[0];
    const baseNum = Math.max(0, Number(baseInicial) || 0);

    const idx = db.cajasDiarias.findIndex((c) => c.fecha === fechaDia);
    if (idx >= 0) {
      db.cajasDiarias[idx] = {
        ...db.cajasDiarias[idx],
        estado: 'ABIERTA',
        baseInicial: baseNum,
        observaciones: observaciones ?? db.cajasDiarias[idx].observaciones,
      };
    } else {
      db.cajasDiarias.unshift({
        fecha: fechaDia,
        estado: 'ABIERTA',
        horaApertura: horaActual,
        baseInicial: baseNum,
        ventasEfectivo: 0,
        ventasTransferencia: 0,
        totalVendido: 0,
        efectivoEsperadoEnCajon: baseNum,
        observaciones: observaciones || '',
      });
    }

    await writeDb(db);
    res.json({ cajasDiarias: db.cajasDiarias });
  });

  // 12. Cerrar Caja Diaria (descontando reembolsos en efectivo de Notas Crédito)
  app.post('/api/caja/cerrar', async (req, res) => {
    const db = await readDb();
    const { fecha, baseInicial, efectivoContadoCierre, observaciones } = req.body;
    const fechaDia = fecha || new Date().toISOString().split('T')[0];
    const horaActual = new Date().toTimeString().split(' ')[0];

    const ventasDelDia = db.ventas.filter((v) => v.fecha === fechaDia);
    const ventasEfectivo = ventasDelDia
      .filter((v) => v.metodoPago === 'EFECTIVO')
      .reduce((acc, v) => acc + v.totalPagar, 0);
    const ventasTransferencia = ventasDelDia
      .filter((v) => v.metodoPago === 'TRANSFERENCIA')
      .reduce((acc, v) => acc + v.totalPagar, 0);

    const reembolsosEfectivo = (db.notasCredito || [])
      .filter((nc) => nc.fecha === fechaDia && nc.destinoReembolso === 'EFECTIVO_CAJA')
      .reduce((acc, nc) => acc + nc.totalNota, 0);

    const totalNotasDia = (db.notasCredito || [])
      .filter((nc) => nc.fecha === fechaDia)
      .reduce((acc, nc) => acc + nc.totalNota, 0);

    const idx = db.cajasDiarias.findIndex((c) => c.fecha === fechaDia);
    const baseNum =
      baseInicial !== undefined
        ? Math.max(0, Number(baseInicial) || 0)
        : idx >= 0
        ? db.cajasDiarias[idx].baseInicial
        : 0;

    const esperado = Math.max(0, baseNum + ventasEfectivo - reembolsosEfectivo);
    const contado =
      efectivoContadoCierre !== undefined && efectivoContadoCierre !== ''
        ? Math.max(0, Number(efectivoContadoCierre) || 0)
        : esperado;

    const registroCerrado = {
      fecha: fechaDia,
      estado: 'CERRADA' as const,
      horaApertura: idx >= 0 ? db.cajasDiarias[idx].horaApertura : '08:00:00',
      horaCierre: horaActual,
      baseInicial: baseNum,
      ventasEfectivo: Math.max(0, ventasEfectivo - reembolsosEfectivo),
      ventasTransferencia,
      totalVendido: Math.max(0, ventasEfectivo + ventasTransferencia - totalNotasDia),
      efectivoEsperadoEnCajon: esperado,
      efectivoContadoCierre: contado,
      diferenciaCierre: contado - esperado,
      observaciones: observaciones || '',
    };

    if (idx >= 0) {
      db.cajasDiarias[idx] = registroCerrado;
    } else {
      db.cajasDiarias.unshift(registroCerrado);
    }

    await writeDb(db);
    res.json({ cajasDiarias: db.cajasDiarias });
  });

  // 13. Actualizar configuración del almacén (Exclusivo ADMIN)
  app.post('/api/config', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const db = await readDb();
    const body = req.body as Partial<ConfiguracionEmpresa>;
    const nitLimpio = (body.nit || db.config.nit).replace(/\D/g, '');

    const nuevaClaveSmtp =
      body.smtpPasswordApp === '********' || body.smtpPasswordApp === undefined
        ? db.config.smtpPasswordApp
        : body.smtpPasswordApp;

    db.config = {
      ...db.config,
      ...body,
      nit: nitLimpio,
      digitoVerificacion: calcularDigitoVerificacionNit(nitLimpio),
      smtpPasswordApp: nuevaClaveSmtp,
    };

    await writeDb(db);
    res.json({ config: sanitizeConfigForUser(db.config, req.user?.rol) });
  });

  // 14. Reiniciar o Vaciar Base de Datos (Exclusivo ADMIN)
  app.post('/api/demo/reset', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const restaurarCatalogo = req.body && req.body.restaurarCatalogo === true;
    const clean = await resetDemoDb(restaurarCatalogo);
    res.json({
      ok: true,
      mensaje: restaurarCatalogo
        ? 'Catálogo de demostración cargado con éxito: 32 referencias eléctricas y stock inicial.'
        : 'Base de datos limpiada completamente: 0 productos en inventario y 0 transacciones.',
      productos: clean.productos,
      clientes: clean.clientes,
      ventas: clean.ventas,
      cotizaciones: clean.cotizaciones,
      kardex: clean.kardex,
      cajasDiarias: clean.cajasDiarias,
      notasCredito: clean.notasCredito,
      config: sanitizeConfigForUser(clean.config, req.user?.rol),
    });
  });

  // 15. Vaciar completamente la base de datos (0 productos, 0 ventas)
  app.post('/api/demo/wipe', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const clean = await resetDemoDb(false);
    res.json({
      ok: true,
      mensaje: 'Base de datos limpiada completamente: 0 productos en inventario y 0 transacciones.',
      productos: clean.productos,
      clientes: clean.clientes,
      ventas: clean.ventas,
      cotizaciones: clean.cotizaciones,
      kardex: clean.kardex,
      cajasDiarias: clean.cajasDiarias,
      notasCredito: clean.notasCredito,
      config: sanitizeConfigForUser(clean.config, req.user?.rol),
    });
  });

  return app;
}

export async function startServer() {
  const app = createApp();
  const PORT = Number(process.env.PORT) || 3050;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: PROJECT_ROOT,
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(PROJECT_ROOT, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n=============================================================`);
    console.log(`⚡ ELECTROVOLT POS DEMO CORRIENDO EN: http://localhost:${PORT}`);
    console.log(`=============================================================\n`);
  });
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun && !process.env.VERCEL) {
  startServer();
}
