export type UnidadMedida =
  | 'UND'
  | 'METRO'
  | 'ROLLO'
  | 'CAJA'
  | 'PAR'
  | 'TRAMO'
  | 'KIT'
  | 'BOLSA'
  | (string & {});

export type MetodoPago = 'EFECTIVO' | 'TRANSFERENCIA';

export interface Producto {
  id: string;
  codigo: string;
  nombre: string;
  categoria: string;
  unidad: UnidadMedida;
  PermiteDecimales: boolean;
  precioCosto: number;
  precioVenta: number;
  ivaPorcentaje: number;
  stock: number;
  stockMinimo: number;
  ubicacion?: string;
  activo: boolean;
  updatedAt: string;
}

export interface Cliente {
  id: string;
  tipoDocumento: 'CC' | 'NIT' | 'CE' | 'TI' | 'CONSUMIDOR_FINAL';
  documento: string;
  digitoVerificacion?: string;
  nombre: string;
  telefono: string;
  email: string;
  direccion?: string;
  ciudad?: string;
}

export interface ItemVenta {
  productoId: string;
  codigo: string;
  nombre: string;
  unidad: UnidadMedida;
  cantidad: number;
  precioUnitario: number;
  precioCostoUnitario: number;
  descuento: number;
  ivaPorcentaje: number;
  subtotalBase: number;
  valorIva: number;
  totalItem: number;
}

export interface Venta {
  id: string;
  numero: string; // Ej: POS-1001
  fecha: string;
  hora: string;
  clienteId: string;
  clienteNombre: string;
  clienteDocumento: string;
  clienteTipoDoc: string;
  clienteEmail: string;
  clienteTelefono: string;
  clienteDireccion?: string;
  metodoPago: MetodoPago;
  montoRecibido?: number;
  cambioDevuelta?: number;
  items: ItemVenta[];
  subtotalBase: number;
  totalIva: number;
  totalDescuento: number;
  totalPagar: number;
  utilidadEstimada: number;
  notas?: string;
  estado?: 'ACTIVA' | 'ANULADA_TOTAL' | 'ANULADA_PARCIAL';
  notasCreditoIds?: string[];
  montoNotaCreditoTotal?: number;
}

export interface Cotizacion {
  id: string;
  numero: string;
  fecha: string;
  validezDias: number;
  clienteId: string;
  clienteNombre: string;
  clienteDocumento: string;
  clienteTelefono: string;
  clienteEmail: string;
  items: ItemVenta[];
  subtotalBase: number;
  totalIva: number;
  totalPagar: number;
  notas?: string;
  estado: 'ACTIVA' | 'CONVERTIDA_VENTA';
}

export interface MovimientoKardex {
  id: string;
  fecha: string;
  productoId: string;
  productoNombre: string;
  tipo: 'ENTRADA_COMPRA' | 'SALIDA_VENTA' | 'AJUSTE_INVENTARIO' | 'CREACION_RAPIDA' | 'DEVOLUCION_NOTA_CREDITO';
  cantidad: number;
  stockAnterior: number;
  stockNuevo: number;
  referencia: string;
  costoUnitario?: number;
}

export interface ConfiguracionEmpresa {
  nombreComercial: string;
  razonSocial: string;
  nit: string;
  digitoVerificacion: string;
  regimen: string;
  direccion: string;
  ciudad: string;
  departamento: string;
  telefono: string;
  emailEmpresa: string;
  prefijoVenta: string;
  consecutivoVentaActual: number;
  prefijoCotizacion: string;
  consecutivoCotizacionActual: number;
  prefijoNotaCredito: string;
  consecutivoNotaCreditoActual: number;
  smtpEmail?: string;
  smtpPasswordApp?: string;
  mensajePieFactura: string;
}

export interface RegistroCajaDiaria {
  fecha: string;
  estado: 'ABIERTA' | 'CERRADA';
  horaApertura: string;
  horaCierre?: string;
  baseInicial: number;
  ventasEfectivo: number;
  ventasTransferencia: number;
  totalVendido: number;
  efectivoEsperadoEnCajon: number;
  efectivoContadoCierre?: number;
  diferenciaCierre?: number;
  observaciones?: string;
}

export type RolUsuario = 'ADMIN' | 'CAJERO';

export interface Usuario {
  id: string;
  username: string;
  nombre: string;
  rol: RolUsuario;
  activo: boolean;
  ultimoAcceso?: string;
}

export interface UsuarioConPassword extends Usuario {
  passwordHash: string;
  salt: string;
}

export type MotivoNotaCredito = '1' | '2' | '3' | '4' | '5';

export const MOTIVOS_NOTA_CREDITO: Record<MotivoNotaCredito, string> = {
  '1': 'Devolución de mercancía por el cliente',
  '2': 'Anulación total de comprobante de venta',
  '3': 'Cambio o garantía de material eléctrico',
  '4': 'Ajuste de precio o metraje facturado',
  '5': 'Descuento comercial acordado',
};

export interface ItemNotaCredito {
  productoId: string;
  codigo: string;
  nombre: string;
  unidad: UnidadMedida;
  cantidadOriginal: number;
  cantidadDevuelta: number;
  precioUnitario: number;
  precioCostoUnitario?: number;
  descuento: number;
  ivaPorcentaje: number;
  subtotalBase: number;
  valorIva: number;
  totalItem: number;
}

export interface NotaCredito {
  id: string;
  numero: string; // Ej: NC-001
  fecha: string;
  hora: string;
  ventaId: string;
  ventaNumero: string;
  clienteId: string;
  clienteNombre: string;
  clienteDocumento: string;
  clienteTelefono?: string;
  clienteEmail?: string;
  tipoNota: 'ANULACION_TOTAL' | 'DEVOLUCION_PARCIAL';
  motivoCodigo: MotivoNotaCredito;
  motivoDescripcion: string;
  observaciones?: string;
  items: ItemNotaCredito[];
  subtotalBase: number;
  totalIva: number;
  totalNota: number;
  destinoReembolso: 'EFECTIVO_CAJA' | 'SALDO_A_FAVOR' | 'ANULAR_CREDITO';
  creadoPor?: string;
  createdAt: string;
}
