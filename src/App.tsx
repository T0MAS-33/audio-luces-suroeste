import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  BarChart3,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  History,
  KeyRound,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  Package,
  PackagePlus,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShoppingCart,
  Trash2,
  UserPlus,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  Cliente,
  ConfiguracionEmpresa,
  Cotizacion,
  MetodoPago,
  MovimientoKardex,
  NotaCredito,
  Producto,
  RegistroCajaDiaria,
  Usuario,
  Venta,
} from './types';
import {
  descargarCotizacionPdf,
  descargarFacturaPdfCarta,
  descargarNotaCreditoPdfCarta,
  enviarCotizacionPorWhatsApp,
  enviarFacturaPorWhatsApp,
  formatearPesos,
  imprimirNotaCreditoPosDirecto,
  imprimirTirillaPosDirecto,
} from './utils/pdfAndShare';
import { InvoiceModal } from './components/InvoiceModal';
import { QuickProductModal } from './components/QuickProductModal';
import { ClientModal } from './components/ClientModal';
import { DEMO_TOKEN_KEY, DEMO_USER_KEY, LoginScreen } from './components/LoginScreen';
import { ChangePasswordModal } from './components/ChangePasswordModal';

type PestanaActiva = 'FACTURAR' | 'INVENTARIO' | 'HISTORIAL' | 'REPORTES' | 'CONFIG';

interface ItemCarrito {
  producto: Producto;
  cantidad: number | string;
  precioUnitario: number | string;
}

const ETIQUETAS_KARDEX: Record<MovimientoKardex['tipo'], string> = {
  ENTRADA_COMPRA: 'Entrada Compra',
  SALIDA_VENTA: 'Salida Venta',
  AJUSTE_INVENTARIO: 'Ajuste Stock',
  CREACION_RAPIDA: 'Referencia Nueva',
  DEVOLUCION_NOTA_CREDITO: 'Devolución NC',
};

export default function App() {
  const [pestana, setPestana] = useState<PestanaActiva>('FACTURAR');
  const [cargando, setCargando] = useState(true);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [cotizaciones, setCotizaciones] = useState<Cotizacion[]>([]);
  const [kardex, setKardex] = useState<MovimientoKardex[]>([]);
  const [cajasDiarias, setCajasDiarias] = useState<RegistroCajaDiaria[]>([]);
  const [config, setConfig] = useState<ConfiguracionEmpresa | null>(null);
  const [notasCredito, setNotasCredito] = useState<NotaCredito[]>([]);

  // Caja Diaria
  const hoyIso = new Date().toISOString().split('T')[0];
  const [fechaReporte, setFechaReporte] = useState<string>(hoyIso);
  const [baseCajaInput, setBaseCajaInput] = useState<string>('100000');
  const [efectivoContadoInput, setEfectivoContadoInput] = useState<string>('');
  const [observacionesCajaInput, setObservacionesCajaInput] = useState<string>('');

  // Punto de Venta
  const [busquedaVenta, setBusquedaVenta] = useState('');
  const [categoriaVenta, setCategoriaVenta] = useState('TODAS');
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [clienteSeleccionadoId, setClienteSeleccionadoId] = useState('cli-consumidor-final');
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [montoRecibido, setMontoRecibido] = useState<string>('');
  const [notasVenta, setNotasVenta] = useState('');
  const [procesandoVenta, setProcesandoVenta] = useState(false);

  // Inventario
  const [busquedaInventario, setBusquedaInventario] = useState('');
  const [categoriaInventario, setCategoriaInventario] = useState('TODAS');
  const [soloStockBajo, setSoloStockBajo] = useState(false);
  const [modalEntradaStock, setModalEntradaStock] = useState<{
    producto: Producto;
    cantidad: string;
    nuevoCosto: string;
    nuevoPrecio: string;
    referencia: string;
  } | null>(null);

  // Historial
  const [busquedaHistorial, setBusquedaHistorial] = useState('');
  const [filtroHistorial, setFiltroHistorial] = useState<
    'TODAS' | 'VENTAS' | 'NOTAS_CREDITO' | 'COTIZACIONES'
  >('TODAS');

  // Modales y Sesión
  const [ventaSeleccionadaModal, setVentaSeleccionadaModal] = useState<Venta | null>(null);
  const [modalCrearProducto, setModalCrearProducto] = useState<{
    abierto: boolean;
    nombreInicial: string;
    modoVentaDirecta: boolean;
    productoEditar: Producto | null;
  }>({
    abierto: false,
    nombreInicial: '',
    modoVentaDirecta: false,
    productoEditar: null,
  });
  const [modalClienteAbierto, setModalClienteAbierto] = useState(false);
  const [modalCambiarClaveAbierto, setModalCambiarClaveAbierto] = useState(false);
  const [modalLimpiarDbAbierto, setModalLimpiarDbAbierto] = useState(false);
  const [claveLimpiezaDb, setClaveLimpiezaDb] = useState('');
  const [verClaveLimpieza, setVerClaveLimpieza] = useState(false);
  const [errorLimpiezaDb, setErrorLimpiezaDb] = useState<string | null>(null);
  const [vaciandoDb, setVaciandoDb] = useState(false);
  const [avisoSistema, setAvisoSistema] = useState<string | null>(null);
  const [modoNoche, setModoNoche] = useState<boolean>(() => {
    try {
      return localStorage.getItem('electro_demo_dark_mode') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (modoNoche) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('electro_demo_dark_mode', String(modoNoche));
    } catch {}
  }, [modoNoche]);

  const [usuarioActual, setUsuarioActual] = useState<Usuario | null>(() => {
    try {
      const saved = localStorage.getItem(DEMO_USER_KEY);
      const token = localStorage.getItem(DEMO_TOKEN_KEY);
      return saved && token ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const mostrarAviso = (texto: string) => {
    setAvisoSistema(texto);
    setTimeout(() => setAvisoSistema(null), 4200);
  };

  const handleCerrarSesion = async () => {
    try {
      const token = localStorage.getItem(DEMO_TOKEN_KEY);
      if (token) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      // Ignorar error de red al cerrar sesión
    } finally {
      localStorage.removeItem(DEMO_TOKEN_KEY);
      localStorage.removeItem(DEMO_USER_KEY);
      setUsuarioActual(null);
    }
  };

  const authFetch = async (url: string, options: RequestInit = {}): Promise<Response> => {
    const token = localStorage.getItem(DEMO_TOKEN_KEY);
    const headers = new Headers(options.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      localStorage.removeItem(DEMO_TOKEN_KEY);
      localStorage.removeItem(DEMO_USER_KEY);
      setUsuarioActual(null);
    }
    return res;
  };

  const cargarDatos = async () => {
    if (!localStorage.getItem(DEMO_TOKEN_KEY)) {
      setCargando(false);
      return;
    }
    try {
      const res = await authFetch('/api/bootstrap');
      if (!res.ok) {
        setCargando(false);
        return;
      }
      const data = await res.json();
      setProductos(data.productos || []);
      setClientes(data.clientes || []);
      setVentas(data.ventas || []);
      setCotizaciones(data.cotizaciones || []);
      setKardex(data.kardex || []);
      setCajasDiarias(data.cajasDiarias || []);
      setConfig(data.config || null);
      setNotasCredito(data.notasCredito || []);
    } catch (err) {
      console.error('Error cargando datos:', err);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (usuarioActual) {
      cargarDatos();
    } else {
      setCargando(false);
    }
  }, [usuarioActual]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (modalEntradaStock) setModalEntradaStock(null);
        if (modalLimpiarDbAbierto) {
          setModalLimpiarDbAbierto(false);
          setClaveLimpiezaDb('');
          setErrorLimpiezaDb(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalEntradaStock, modalLimpiarDbAbierto]);

  const categoriasDisponibles = useMemo(() => {
    const cats = new Set<string>();
    productos.forEach((p) => {
      if (p.categoria) cats.add(p.categoria);
    });
    return ['TODAS', ...Array.from(cats)];
  }, [productos]);

  const productosFiltradosVenta = useMemo(() => {
    const q = busquedaVenta.trim().toLowerCase();
    return productos.filter((p) => {
      if (!p.activo) return false;
      if (categoriaVenta !== 'TODAS' && p.categoria !== categoriaVenta) return false;
      if (!q) return true;
      return (
        p.nombre.toLowerCase().includes(q) ||
        p.codigo.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q)
      );
    });
  }, [productos, busquedaVenta, categoriaVenta]);

  const productosFiltradosInventario = useMemo(() => {
    const q = busquedaInventario.trim().toLowerCase();
    return productos.filter((p) => {
      if (soloStockBajo && p.stock > p.stockMinimo) return false;
      if (categoriaInventario !== 'TODAS' && p.categoria !== categoriaInventario) return false;
      if (!q) return true;
      return (
        p.nombre.toLowerCase().includes(q) ||
        p.codigo.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q) ||
        (p.ubicacion && p.ubicacion.toLowerCase().includes(q))
      );
    });
  }, [productos, busquedaInventario, categoriaInventario, soloStockBajo]);

  // Carrito
  const agregarAlCarrito = (producto: Producto, cantidadAgregar = 1) => {
    setCarrito((prev) => {
      const existe = prev.find((item) => item.producto.id === producto.id);
      if (existe) {
        return prev.map((item) =>
          item.producto.id === producto.id
            ? {
                ...item,
                cantidad: Number(((Number(item.cantidad) || 0) + cantidadAgregar).toFixed(2)),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          producto,
          cantidad: cantidadAgregar,
          precioUnitario: producto.precioVenta,
        },
      ];
    });
  };

  const cambiarCantidadCarrito = (productoId: string, nuevaCantidad: number | string) => {
    setCarrito((prev) =>
      prev.map((item) =>
        item.producto.id === productoId ? { ...item, cantidad: nuevaCantidad } : item
      )
    );
  };

  const cambiarPrecioCarrito = (productoId: string, nuevoPrecio: number | string) => {
    setCarrito((prev) =>
      prev.map((item) =>
        item.producto.id === productoId ? { ...item, precioUnitario: nuevoPrecio } : item
      )
    );
  };

  const quitarDelCarrito = (productoId: string) => {
    setCarrito((prev) => prev.filter((item) => item.producto.id !== productoId));
  };

  const resumenCarrito = useMemo(() => {
    let subtotalBase = 0;
    let totalIva = 0;
    let totalPagar = 0;

    carrito.forEach((item) => {
      const cantNum = Math.max(0, Number(item.cantidad) || 0);
      const precioNum = Math.max(0, Number(item.precioUnitario) || 0);
      const totalItem = cantNum * precioNum;
      const base =
        item.producto.ivaPorcentaje > 0
          ? totalItem / (1 + item.producto.ivaPorcentaje / 100)
          : totalItem;
      subtotalBase += base;
      totalIva += totalItem - base;
      totalPagar += totalItem;
    });

    const recibidoNum = Number(montoRecibido) || 0;
    const cambio =
      metodoPago === 'EFECTIVO' && recibidoNum > totalPagar ? recibidoNum - totalPagar : 0;

    return { subtotalBase, totalIva, totalPagar, cambio };
  }, [carrito, montoRecibido, metodoPago]);

  const handleGuardarProducto = async (
    datosProducto: Partial<Producto>,
    cantidadVentaDirecta?: number
  ) => {
    if (modalCrearProducto.productoEditar) {
      const id = modalCrearProducto.productoEditar.id;
      const res = await authFetch(`/api/products/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datosProducto),
      });
      const data = await res.json();
      if (res.ok && data.producto) {
        setProductos((prev) => prev.map((p) => (p.id === id ? data.producto : p)));
        setKardex(data.kardex);
        mostrarAviso(`Material "${data.producto.nombre}" actualizado.`);
      }
      return;
    }

    const res = await authFetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datosProducto),
    });
    const data = await res.json();
    if (res.ok && data.producto) {
      setProductos((prev) => [data.producto, ...prev]);
      setKardex(data.kardex);
      if (cantidadVentaDirecta) {
        agregarAlCarrito(data.producto, cantidadVentaDirecta);
        setBusquedaVenta('');
        mostrarAviso(`"${data.producto.nombre}" creado y agregado al carrito.`);
      } else {
        mostrarAviso(`"${data.producto.nombre}" guardado en inventario.`);
      }
    }
  };

  const handleGuardarCliente = async (datosCliente: Partial<Cliente>) => {
    const res = await authFetch('/api/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datosCliente),
    });
    const data = await res.json();
    if (res.ok && data.cliente) {
      setClientes(data.clientes);
      setClienteSeleccionadoId(data.cliente.id);
      mostrarAviso(`Cliente "${data.cliente.nombre}" registrado y seleccionado.`);
    }
  };

  const handleCompletarVenta = async () => {
    if (carrito.length === 0) {
      mostrarAviso('Agrega al menos un material eléctrico al carrito.');
      return;
    }

    setProcesandoVenta(true);
    try {
      const res = await authFetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clienteId: clienteSeleccionadoId,
          metodoPago,
          montoRecibido:
            metodoPago === 'EFECTIVO'
              ? Number(montoRecibido) || resumenCarrito.totalPagar
              : resumenCarrito.totalPagar,
          items: carrito.map((i) => ({
            productoId: i.producto.id,
            cantidad: Math.max(0.01, Number(i.cantidad) || 1),
            precioUnitario: Math.max(0, Number(i.precioUnitario) || 0),
          })),
          notas: notasVenta,
        }),
      });

      const data = await res.json();
      if (res.ok && data.venta) {
        setVentas((prev) => [data.venta, ...prev]);
        setProductos(data.productos);
        setKardex(data.kardex);
        setConfig(data.config);
        setCarrito([]);
        setMontoRecibido('');
        setNotasVenta('');
        setVentaSeleccionadaModal(data.venta);
        mostrarAviso(`Comprobante ${data.venta.numero} registrado correctamente.`);
      } else {
        mostrarAviso(data.error || 'No se pudo procesar la venta.');
      }
    } finally {
      setProcesandoVenta(false);
    }
  };

  const handleGuardarCotizacion = async () => {
    if (carrito.length === 0 || !config) return;
    const res = await authFetch('/api/quotes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clienteId: clienteSeleccionadoId,
        validezDias: 8,
        notas: notasVenta,
        items: carrito.map((i) => ({
          productoId: i.producto.id,
          cantidad: Math.max(0.01, Number(i.cantidad) || 1),
          precioUnitario: Math.max(0, Number(i.precioUnitario) || 0),
        })),
      }),
    });
    const data = await res.json();
    if (res.ok && data.cotizacion) {
      setCotizaciones(data.cotizaciones);
      descargarCotizacionPdf(data.cotizacion, config);
      mostrarAviso(`Cotización ${data.cotizacion.numero} creada y descargada en PDF.`);
    }
  };

  const handleConfirmarEntradaMercancia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalEntradaStock) return;
    const res = await authFetch('/api/inventory/entry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productoId: modalEntradaStock.producto.id,
        cantidad: Number(modalEntradaStock.cantidad) || 0,
        nuevoCosto: Number(modalEntradaStock.nuevoCosto) || undefined,
        nuevoPrecioVenta: Number(modalEntradaStock.nuevoPrecio) || undefined,
        referencia: modalEntradaStock.referencia,
      }),
    });
    const data = await res.json();
    if (res.ok && data.producto) {
      setProductos((prev) =>
        prev.map((p) => (p.id === data.producto.id ? data.producto : p))
      );
      setKardex(data.kardex);
      setModalEntradaStock(null);
      mostrarAviso(`Stock actualizado para "${data.producto.nombre}".`);
    }
  };

  const estadisticas = useMemo(() => {
    const totalBruto = ventas.reduce((acc, v) => acc + v.totalPagar, 0);
    const totalDevuelto = notasCredito.reduce((acc, nc) => acc + nc.totalNota, 0);
    const totalNeto = Math.max(0, totalBruto - totalDevuelto);

    const utilidadDevuelta = notasCredito.reduce((acc, nc) => {
      return (
        acc +
        nc.items.reduce(
          (s, it) => s + (it.totalItem - it.cantidadDevuelta * (it.precioCostoUnitario || 0)),
          0
        )
      );
    }, 0);

    const utilidadReal = Math.max(
      0,
      ventas.reduce((acc, v) => acc + (v.utilidadEstimada || 0), 0) - utilidadDevuelta
    );

    const productosStockBajo = productos.filter((p) => p.stock <= p.stockMinimo).length;

    return {
      totalNeto,
      utilidadReal,
      productosStockBajo,
    };
  }, [ventas, productos, notasCredito]);

  const reporteDelDia = useMemo(() => {
    const ventasDia = ventas.filter((v) => v.fecha === fechaReporte);
    const notasDia = notasCredito.filter((nc) => nc.fecha === fechaReporte);

    const reembolsosEfectivoDia = notasDia
      .filter((nc) => nc.destinoReembolso === 'EFECTIVO_CAJA')
      .reduce((acc, nc) => acc + nc.totalNota, 0);

    const efectivoDiaBruto = ventasDia
      .filter((v) => v.metodoPago === 'EFECTIVO')
      .reduce((acc, v) => acc + v.totalPagar, 0);
    const efectivoDia = Math.max(0, efectivoDiaBruto - reembolsosEfectivoDia);

    const transferenciaDia = ventasDia
      .filter((v) => v.metodoPago === 'TRANSFERENCIA')
      .reduce((acc, v) => acc + v.totalPagar, 0);

    const totalNotasDia = notasDia.reduce((acc, nc) => acc + nc.totalNota, 0);
    const totalVendidoDia = Math.max(0, efectivoDiaBruto + transferenciaDia - totalNotasDia);

    const utilidadDevueltaDia = notasDia.reduce((acc, nc) => {
      return (
        acc +
        nc.items.reduce(
          (s, it) => s + (it.totalItem - it.cantidadDevuelta * (it.precioCostoUnitario || 0)),
          0
        )
      );
    }, 0);

    const utilidadDia = Math.max(
      0,
      ventasDia.reduce((acc, v) => acc + (v.utilidadEstimada || 0), 0) - utilidadDevueltaDia
    );

    const registroCaja = cajasDiarias.find((c) => c.fecha === fechaReporte) || null;
    const baseInicial = registroCaja ? registroCaja.baseInicial : Number(baseCajaInput) || 0;
    const efectivoTotalEnCajon = Math.max(
      0,
      baseInicial + efectivoDiaBruto - reembolsosEfectivoDia
    );

    return {
      ventasDia,
      notasDia,
      reembolsosEfectivoDia,
      cantidadVentasDia: ventasDia.length,
      efectivoDia,
      transferenciaDia,
      totalVendidoDia,
      utilidadDia,
      registroCaja,
      baseInicial,
      efectivoTotalEnCajon,
    };
  }, [ventas, fechaReporte, cajasDiarias, baseCajaInput, notasCredito]);

  useEffect(() => {
    const reg = cajasDiarias.find((c) => c.fecha === fechaReporte);
    if (reg) {
      setBaseCajaInput(String(reg.baseInicial));
      setEfectivoContadoInput(
        reg.efectivoContadoCierre !== undefined ? String(reg.efectivoContadoCierre) : ''
      );
      setObservacionesCajaInput(reg.observaciones || '');
    } else {
      setBaseCajaInput('100000');
      setEfectivoContadoInput('');
      setObservacionesCajaInput('');
    }
  }, [fechaReporte, cajasDiarias]);

  const handleAbrirCajaDia = async () => {
    const res = await authFetch('/api/caja/abrir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fecha: fechaReporte,
        baseInicial: Number(baseCajaInput) || 0,
        observaciones: observacionesCajaInput,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setCajasDiarias(data.cajasDiarias);
      mostrarAviso(
        `Caja del día ${fechaReporte} abierta con base de ${formatearPesos(
          Number(baseCajaInput) || 0
        )}.`
      );
    }
  };

  const handleCerrarCajaDia = async () => {
    const res = await authFetch('/api/caja/cerrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fecha: fechaReporte,
        baseInicial: Number(baseCajaInput) || 0,
        efectivoContadoCierre:
          efectivoContadoInput !== ''
            ? Number(efectivoContadoInput)
            : reporteDelDia.efectivoTotalEnCajon,
        observaciones: observacionesCajaInput,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setCajasDiarias(data.cajasDiarias);
      mostrarAviso(`Caja del día ${fechaReporte} cerrada y guardada.`);
    }
  };

  const ventasFiltradasHistorial = useMemo(() => {
    if (filtroHistorial === 'COTIZACIONES' || filtroHistorial === 'NOTAS_CREDITO') return [];
    const q = busquedaHistorial.trim().toLowerCase();
    return ventas.filter((v) => {
      if (!q) return true;
      return (
        v.numero.toLowerCase().includes(q) ||
        v.clienteNombre.toLowerCase().includes(q) ||
        v.clienteDocumento.toLowerCase().includes(q) ||
        v.items.some((i) => i.nombre.toLowerCase().includes(q))
      );
    });
  }, [ventas, busquedaHistorial, filtroHistorial]);

  const notasCreditoFiltradasHistorial = useMemo(() => {
    const q = busquedaHistorial.trim().toLowerCase();
    return notasCredito.filter((nc) => {
      if (!q) return true;
      return (
        nc.numero.toLowerCase().includes(q) ||
        nc.ventaNumero.toLowerCase().includes(q) ||
        nc.clienteNombre.toLowerCase().includes(q) ||
        nc.clienteDocumento.toLowerCase().includes(q) ||
        nc.items.some((i) => i.nombre.toLowerCase().includes(q))
      );
    });
  }, [notasCredito, busquedaHistorial]);

  const cotizacionesFiltradasHistorial = useMemo(() => {
    const q = busquedaHistorial.trim().toLowerCase();
    return cotizaciones.filter((c) => {
      if (!q) return true;
      return (
        c.numero.toLowerCase().includes(q) ||
        c.clienteNombre.toLowerCase().includes(q) ||
        c.clienteDocumento.toLowerCase().includes(q) ||
        c.items.some((i) => i.nombre.toLowerCase().includes(q))
      );
    });
  }, [cotizaciones, busquedaHistorial]);

  const handleCargarCotizacionAlCarrito = (cot: Cotizacion) => {
    const nuevosItems: ItemCarrito[] = [];
    cot.items.forEach((itemCot) => {
      const prodExistente = productos.find((p) => p.id === itemCot.productoId);
      if (prodExistente) {
        nuevosItems.push({
          producto: prodExistente,
          cantidad: itemCot.cantidad,
          precioUnitario: itemCot.precioUnitario,
        });
      }
    });
    if (nuevosItems.length > 0) {
      setCarrito(nuevosItems);
      setClienteSeleccionadoId(cot.clienteId || 'cli-consumidor-final');
      setPestana('FACTURAR');
      mostrarAviso(`Cotización ${cot.numero} cargada en caja lista para facturar.`);
    }
  };

  const handleGuardarConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    const correoLimpio =
      config.smtpEmail && config.smtpEmail.includes('@') ? config.smtpEmail.trim() : '';
    const payload = { ...config, smtpEmail: correoLimpio };
    const res = await authFetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok && data.config) {
      setConfig(data.config);
      document.title = `${data.config.nombreComercial} — POS e Inventario`;
      mostrarAviso('Datos del almacén actualizados correctamente.');
    } else {
      mostrarAviso(data.error || 'No tienes permisos para modificar la configuración.');
    }
  };

  const abrirModalLimpiarBaseDatos = () => {
    setClaveLimpiezaDb('');
    setVerClaveLimpieza(false);
    setErrorLimpiezaDb(null);
    setModalLimpiarDbAbierto(true);
  };

  const handleConfirmarVaciarBaseDatos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claveLimpiezaDb.trim()) {
      setErrorLimpiezaDb('Ingresa tu contraseña de administrador para confirmar.');
      return;
    }
    setVaciandoDb(true);
    setErrorLimpiezaDb(null);
    try {
      const res = await authFetch('/api/demo/wipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: claveLimpiezaDb }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setProductos(data.productos);
        setClientes(data.clientes);
        setVentas(data.ventas);
        setCotizaciones(data.cotizaciones);
        setKardex(data.kardex);
        setCajasDiarias(data.cajasDiarias);
        setNotasCredito(data.notasCredito);
        setConfig(data.config);
        setCarrito([]);
        setModalLimpiarDbAbierto(false);
        setClaveLimpiezaDb('');
        mostrarAviso(
          data.mensaje || 'Base de datos limpiada: 0 productos en inventario y 0 transacciones.'
        );
      } else {
        setErrorLimpiezaDb(data.error || 'Contraseña incorrecta. No se vació la base de datos.');
      }
    } catch {
      setErrorLimpiezaDb('Error de conexión con el servidor.');
    } finally {
      setVaciandoDb(false);
    }
  };

  if (!usuarioActual) {
    return (
      <LoginScreen
        onLoginSuccess={(usuario) => {
          setUsuarioActual(usuario);
          mostrarAviso(`Bienvenido, ${usuario.nombre}`);
        }}
      />
    );
  }

  if (cargando || !config) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-sky-950 text-white">
        <div className="text-center space-y-3">
          <img
            src="/logo-andes.png"
            alt="Logo Almacén"
            className="w-24 h-24 rounded-2xl object-cover bg-[#191e26] mx-auto shadow-xl border-2 border-sky-400/80"
          />
          <p className="text-base font-bold">Cargando Sistema POS...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Barra Superior Azul Tablero Industrial (2 filas fijas idénticas en Admin y Cajero) */}
      <header className="bg-sky-950 text-white shadow-lg sticky top-0 z-40 border-b-2 border-orange-500">
        <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-col gap-3">
          <div className="flex items-center gap-3.5">
            <img
              src="/logo-andes.png"
              alt={config.nombreComercial}
              className="w-14 h-14 rounded-xl object-cover bg-[#191e26] shadow-md border border-sky-400/80 shrink-0"
            />
            <div>
              <h1 className="font-extrabold text-base sm:text-lg tracking-tight text-white">
                {config.nombreComercial}
              </h1>
              <p className="text-xs text-sky-300">
                NIT: <span className="font-mono">{config.nit}-{config.digitoVerificacion}</span> • Tel:{' '}
                <span className="font-mono">{config.telefono}</span> • {config.ciudad}
              </p>
            </div>
          </div>

          <div className="w-full flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-sky-900/80">
            <nav className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setPestana('FACTURAR')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  pestana === 'FACTURAR'
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-sky-200 hover:bg-sky-900 hover:text-white'
                }`}
              >
                <Zap className="w-4 h-4 text-orange-300" />
                Vender
              </button>

              <button
                onClick={() => setPestana('INVENTARIO')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  pestana === 'INVENTARIO'
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-sky-200 hover:bg-sky-900 hover:text-white'
                }`}
              >
                <Package className="w-4 h-4" />
                Inventario
                {estadisticas.productosStockBajo > 0 && (
                  <span className="px-1.5 py-0.2 bg-orange-500 text-white rounded-full text-xs font-mono">
                    {estadisticas.productosStockBajo}
                  </span>
                )}
              </button>

              <button
                onClick={() => setPestana('HISTORIAL')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  pestana === 'HISTORIAL'
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-sky-200 hover:bg-sky-900 hover:text-white'
                }`}
              >
                <History className="w-4 h-4" />
                Ventas y Notas
              </button>

              <button
                onClick={() => setPestana('REPORTES')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  pestana === 'REPORTES'
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-sky-200 hover:bg-sky-900 hover:text-white'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                Caja
              </button>

              {usuarioActual.rol === 'ADMIN' && (
                <button
                  onClick={() => setPestana('CONFIG')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                    pestana === 'CONFIG'
                      ? 'bg-sky-500 text-white shadow-sm'
                      : 'text-sky-200 hover:bg-sky-900 hover:text-white'
                  }`}
                >
                  <Settings className="w-4 h-4" />
                  Almacén
                </button>
              )}
            </nav>

            <div className="flex items-center gap-2 pl-2 border-l border-sky-800">
              <div className="hidden md:block text-right">
                <p className="text-xs font-bold text-white leading-tight">{usuarioActual.nombre}</p>
                <p className="text-[11px] text-sky-300 font-semibold">{usuarioActual.rol}</p>
              </div>

              <button
                type="button"
                onClick={() => setModoNoche((prev) => !prev)}
                className={`flex items-center justify-center p-2 rounded-xl border transition cursor-pointer ${
                  modoNoche
                    ? 'bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 border-amber-400/60 shadow-sm'
                    : 'bg-sky-900 hover:bg-sky-800 text-sky-200 border-sky-700'
                }`}
                title={modoNoche ? 'Desactivar modo noche' : 'Activar modo noche'}
                aria-label={modoNoche ? 'Desactivar modo noche' : 'Activar modo noche'}
              >
                <Moon className={`w-4 h-4 ${modoNoche ? 'fill-amber-300 text-amber-300' : ''}`} />
              </button>

              {usuarioActual.rol === 'ADMIN' && (
                <button
                  onClick={() => setModalCambiarClaveAbierto(true)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-900 hover:bg-sky-800 text-sky-200 text-xs font-bold border border-sky-700 cursor-pointer"
                  title="Cambiar contraseñas"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Clave</span>
                </button>
              )}

              <button
                onClick={handleCerrarSesion}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
                title="Cerrar sesión"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Notificación flotante */}
      {avisoSistema && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-2xl bg-sky-950 text-white text-sm font-semibold shadow-xl border border-sky-400 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
          <span>{avisoSistema}</span>
        </div>
      )}

      {/* Contenido Principal */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5">
        {/* =================================================================
            PESTAÑA 1: VENDER / MOSTRADOR ELÉCTRICO
           ================================================================= */}
        {pestana === 'FACTURAR' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Catálogo Izquierdo */}
            <div className="lg:col-span-7 bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-sky-950">
                    Catálogo de Materiales Eléctricos
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cables por metro (con decimales), breakers, iluminación LED, tubería y aparatos
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setModalCrearProducto({
                      abierto: true,
                      nombreInicial: busquedaVenta,
                      modoVentaDirecta: true,
                      productoEditar: null,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Material Rápido
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-sky-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busquedaVenta}
                  onChange={(e) => setBusquedaVenta(e.target.value)}
                  placeholder="Buscar por código o nombre (ej. THHN 12, breaker, panel 18W, toma GFCI)..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              {/* Categorías */}
              <div className="flex flex-wrap gap-1.5">
                {categoriasDisponibles.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaVenta(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      categoriaVenta === cat
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-sky-50 text-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Lista de Materiales */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto pr-1">
                {productosFiltradosVenta.length === 0 ? (
                  <div className="sm:col-span-2 p-8 text-center rounded-xl border border-dashed border-slate-300 space-y-2">
                    <p className="text-sm font-semibold text-slate-600">
                      {productos.length === 0
                        ? 'El inventario está en cero. Registra el primer material para comenzar a facturar.'
                        : `No se encontró "${busquedaVenta}" en el catálogo.`}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setModalCrearProducto({
                          abierto: true,
                          nombreInicial: busquedaVenta,
                          modoVentaDirecta: true,
                          productoEditar: null,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <PackagePlus className="w-4 h-4" />
                      {productos.length === 0
                        ? 'Registrar Primer Material'
                        : 'Crearlo y agregarlo a esta venta'}
                    </button>
                  </div>
                ) : (
                  productosFiltradosVenta.map((prod) => {
                    const stockBajo = prod.stock <= prod.stockMinimo;
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => agregarAlCarrito(prod, 1)}
                        className="text-left p-3.5 rounded-xl border border-slate-200 hover:border-sky-500 hover:bg-sky-50/40 transition flex flex-col justify-between gap-2 cursor-pointer group"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded bg-sky-100 text-sky-900">
                              {prod.codigo}
                            </span>
                            <span
                              className={`text-[11px] font-bold font-mono px-2 py-0.5 rounded ${
                                stockBajo
                                  ? 'bg-orange-100 text-orange-800'
                                  : 'bg-teal-50 text-teal-800'
                              }`}
                            >
                              Stock: {prod.stock} {prod.unidad}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-slate-900 group-hover:text-sky-800 leading-snug">
                            {prod.nombre}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                          <span className="text-xs text-slate-500">{prod.categoria}</span>
                          <span className="text-sm font-black font-mono text-sky-700">
                            {formatearPesos(prod.precioVenta)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Panel Derecho: Carrito y Cobro */}
            <div className="lg:col-span-5 bg-white rounded-2xl p-4 sm:p-5 shadow-md border border-sky-200/80 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-5 h-5 text-sky-600" />
                  <h2 className="text-base font-extrabold text-sky-950">Comprobante Actual</h2>
                </div>
                {carrito.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCarrito([])}
                    className="text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    Vaciar carrito
                  </button>
                )}
              </div>

              {/* Cliente */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-600">Cliente / Electricista</label>
                  <button
                    type="button"
                    onClick={() => setModalClienteAbierto(true)}
                    className="text-xs font-bold text-sky-600 hover:text-sky-800 flex items-center gap-1 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Nuevo cliente
                  </button>
                </div>
                <select
                  value={clienteSeleccionadoId}
                  onChange={(e) => setClienteSeleccionadoId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-sky-600"
                >
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.documento})
                    </option>
                  ))}
                </select>
              </div>

              {/* Ítems del Carrito */}
              <div className="space-y-2 max-h-64 overflow-y-auto divide-y divide-slate-100">
                {carrito.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Haz clic en cualquier material eléctrico del catálogo para agregarlo aquí.
                  </div>
                ) : (
                  carrito.map((item) => {
                    const subtotal =
                      (Number(item.cantidad) || 0) * (Number(item.precioUnitario) || 0);
                    return (
                      <div key={item.producto.id} className="pt-2.5 first:pt-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 leading-snug">
                            {item.producto.nombre}
                          </span>
                          <button
                            type="button"
                            onClick={() => quitarDelCarrito(item.producto.id)}
                            className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-4">
                            <label className="block text-[10px] text-slate-500">
                              Cant. ({item.producto.unidad})
                            </label>
                            <input
                              type="number"
                              min="0.1"
                              step={item.producto.PermiteDecimales ? '0.5' : '1'}
                              value={item.cantidad}
                              onChange={(e) =>
                                cambiarCantidadCarrito(item.producto.id, e.target.value)
                              }
                              className="w-full px-2 py-1 text-xs font-bold font-mono rounded-lg border border-slate-300 focus:ring-2 focus:ring-sky-600"
                            />
                          </div>

                          <div className="col-span-4">
                            <label className="block text-[10px] text-slate-500">Precio Unit.</label>
                            <input
                              type="number"
                              min="0"
                              step="100"
                              value={item.precioUnitario}
                              onChange={(e) =>
                                cambiarPrecioCarrito(item.producto.id, e.target.value)
                              }
                              className="w-full px-2 py-1 text-xs font-bold font-mono rounded-lg border border-slate-300 focus:ring-2 focus:ring-sky-600"
                            />
                          </div>

                          <div className="col-span-4 text-right pt-3">
                            <span className="text-xs font-black font-mono text-sky-900">
                              {formatearPesos(subtotal)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Método de Pago */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMetodoPago('EFECTIVO')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      metodoPago === 'EFECTIVO'
                        ? 'bg-sky-950 text-white border-sky-950'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Efectivo en Caja
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodoPago('TRANSFERENCIA')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      metodoPago === 'TRANSFERENCIA'
                        ? 'bg-sky-950 text-white border-sky-950'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Transferencia / Nequi
                  </button>
                </div>

                {metodoPago === 'EFECTIVO' && carrito.length > 0 && (
                  <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700">Efectivo recibido</label>
                      {resumenCarrito.cambio > 0 && (
                        <span className="text-xs font-extrabold font-mono text-teal-700">
                          Devuelta: {formatearPesos(resumenCarrito.cambio)}
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      min="0"
                      value={montoRecibido}
                      onChange={(e) => setMontoRecibido(e.target.value)}
                      placeholder={`Exacto: ${Math.round(resumenCarrito.totalPagar)}`}
                      className="w-full px-3 py-1.5 text-sm font-bold font-mono rounded-lg border border-slate-300 bg-white"
                    />
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {[10000, 20000, 50000, 100000].map((billete) => (
                        <button
                          key={billete}
                          type="button"
                          onClick={() => setMontoRecibido(String(billete))}
                          className="px-2 py-1 rounded-md bg-white hover:bg-sky-50 border border-slate-300 text-[11px] font-bold font-mono text-slate-700 cursor-pointer"
                        >
                          {formatearPesos(billete)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={notasVenta}
                  onChange={(e) => setNotasVenta(e.target.value)}
                  placeholder="Nota opcional (ej. Obra apto 302, garantía 1 año)..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                />

                {/* Totales */}
                <div className="p-3.5 rounded-xl bg-sky-950 text-white space-y-1">
                  <div className="flex justify-between text-xs text-sky-300">
                    <span>Subtotal antes de IVA</span>
                    <span className="font-mono">{formatearPesos(resumenCarrito.subtotalBase)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-sky-300">
                    <span>IVA incluido</span>
                    <span className="font-mono">{formatearPesos(resumenCarrito.totalIva)}</span>
                  </div>
                  <div className="flex justify-between items-baseline pt-1 border-t border-sky-800">
                    <span className="text-sm font-extrabold">TOTAL A COBRAR</span>
                    <span className="text-2xl font-black font-mono text-sky-300">
                      {formatearPesos(resumenCarrito.totalPagar)}
                    </span>
                  </div>
                </div>

                {/* Botones de Acción */}
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={procesandoVenta || carrito.length === 0}
                    onClick={handleCompletarVenta}
                    className="w-full py-3.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-extrabold text-sm shadow-md transition cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Zap className="w-4 h-4 text-orange-300" />
                    <span>
                      {procesandoVenta
                        ? 'Registrando venta...'
                        : 'Cobrar y Generar Comprobante'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={carrito.length === 0}
                    onClick={handleGuardarCotizacion}
                    className="w-full py-2.5 px-4 rounded-xl bg-orange-50 hover:bg-orange-100 disabled:opacity-50 text-orange-900 border border-orange-200 font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-4 h-4 text-orange-600" />
                    <span>Guardar y Descargar como Cotización PDF</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =================================================================
            PESTAÑA 2: INVENTARIO ELÉCTRICO Y KARDEX
           ================================================================= */}
        {pestana === 'INVENTARIO' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-sky-950">
                    Inventario de Materiales Eléctricos ({productos.length} referencias)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Control de rollos, metraje, costos, precios de venta y entradas de proveedor
                  </p>
                </div>

                <button
                  onClick={() =>
                    setModalCrearProducto({
                      abierto: true,
                      nombreInicial: '',
                      modoVentaDirecta: false,
                      productoEditar: null,
                    })
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold shadow-xs cursor-pointer"
                >
                  <PackagePlus className="w-4 h-4" />
                  Nueva Referencia
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-5 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={busquedaInventario}
                    onChange={(e) => setBusquedaInventario(e.target.value)}
                    placeholder="Buscar por código, descripción o ubicación..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                <div className="md:col-span-4">
                  <select
                    value={categoriaInventario}
                    onChange={(e) => setCategoriaInventario(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-600 cursor-pointer"
                  >
                    {categoriasDisponibles.map((c) => (
                      <option key={c} value={c}>
                        {c === 'TODAS' ? 'Todas las categorías' : c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <button
                    type="button"
                    onClick={() => setSoloStockBajo(!soloStockBajo)}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-extrabold border transition flex items-center justify-center gap-2 cursor-pointer ${
                      soloStockBajo
                        ? 'bg-orange-600 hover:bg-orange-700 text-white border-orange-600 shadow-sm'
                        : estadisticas.productosStockBajo > 0
                        ? 'bg-orange-50 hover:bg-orange-100 text-orange-900 border-orange-300'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Stock bajo ({estadisticas.productosStockBajo})</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-sky-950 text-white text-xs uppercase">
                    <tr>
                      <th className="py-3 px-4">Código</th>
                      <th className="py-3 px-4">Material Eléctrico</th>
                      <th className="py-3 px-4">Categoría</th>
                      <th className="py-3 px-4 text-right">Costo</th>
                      <th className="py-3 px-4 text-right">Precio Venta</th>
                      <th className="py-3 px-4 text-center">Stock</th>
                      <th className="py-3 px-4 text-left">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {productosFiltradosInventario.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-500 text-xs">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <PackagePlus className="w-8 h-8 text-sky-400 stroke-1" />
                            <p className="font-bold text-sm text-slate-700">
                              {productos.length === 0
                                ? 'Inventario completamente vacío (0 referencias)'
                                : 'No se encontraron referencias con los filtros actuales'}
                            </p>
                            <p className="text-slate-500 max-w-sm">
                              {productos.length === 0
                                ? 'Haz clic en "Nueva Referencia" para comenzar a ingresar los materiales y productos de tu almacén eléctrico.'
                                : 'Prueba cambiando el término de búsqueda o seleccionando otra categoría.'}
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      productosFiltradosInventario.map((p) => {
                      const bajo = p.stock <= p.stockMinimo;
                      return (
                        <tr key={p.id} className="hover:bg-sky-50/40">
                          <td className="py-2.5 px-4 font-bold font-mono text-xs text-sky-900">
                            {p.codigo}
                          </td>
                          <td className="py-2.5 px-4">
                            <span className="font-bold text-slate-900 block">{p.nombre}</span>
                            {p.ubicacion && (
                              <span className="text-xs text-slate-500">Ubicación: {p.ubicacion}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600">{p.categoria}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-600">
                            {formatearPesos(p.precioCosto)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold font-mono text-sky-900">
                            {formatearPesos(p.precioVenta)}
                          </td>
                          <td className="py-2.5 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold font-mono ${
                                bajo
                                  ? 'bg-orange-100 text-orange-800 border border-orange-300'
                                  : 'bg-teal-50 text-teal-800'
                              }`}
                            >
                              {bajo && <AlertTriangle className="w-3 h-3" />}
                              {p.stock} {p.unidad}
                            </span>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() =>
                                  setModalEntradaStock({
                                    producto: p,
                                    cantidad: '10',
                                    nuevoCosto: String(p.precioCosto),
                                    nuevoPrecio: String(p.precioVenta),
                                    referencia: 'Compra distribuidor eléctrico',
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <ArrowDownCircle className="w-3.5 h-3.5" />
                                Entrada
                              </button>

                              <button
                                onClick={() =>
                                  setModalCrearProducto({
                                    abierto: true,
                                    nombreInicial: '',
                                    modoVentaDirecta: false,
                                    productoEditar: p,
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Editar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Kardex */}
            <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
              <h3 className="font-extrabold text-sm text-sky-950">
                Últimos Movimientos de Inventario (Kardex)
              </h3>
              <div className="overflow-x-auto max-h-64 border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="py-2.5 px-3">Fecha</th>
                      <th className="py-2.5 px-3">Material</th>
                      <th className="py-2.5 px-3">Movimiento</th>
                      <th className="py-2.5 px-3 text-center">Cantidad</th>
                      <th className="py-2.5 px-3 text-center">Nuevo Stock</th>
                      <th className="py-2.5 px-3">Referencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {kardex.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                          Sin movimientos de kardex registrados. Al agregar stock o registrar ventas aparecerá aquí el historial.
                        </td>
                      </tr>
                    ) : (
                      kardex.slice(0, 25).map((mov) => (
                      <tr key={mov.id}>
                        <td className="py-2 px-3 text-slate-500">
                          {new Date(mov.fecha).toLocaleString('es-CO')}
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-800">{mov.productoNombre}</td>
                        <td className="py-2 px-3 font-semibold text-sky-800">
                          {ETIQUETAS_KARDEX[mov.tipo] || mov.tipo}
                        </td>
                        <td
                          className={`py-2 px-3 text-center font-bold font-mono ${
                            mov.cantidad >= 0 ? 'text-teal-700' : 'text-rose-600'
                          }`}
                        >
                          {mov.cantidad > 0 ? `+${mov.cantidad}` : mov.cantidad}
                        </td>
                        <td className="py-2 px-3 text-center font-bold font-mono">
                          {mov.stockNuevo}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{mov.referencia}</td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =================================================================
            PESTAÑA 3: HISTORIAL DE COMPROBANTES, NOTAS CRÉDITO Y COTIZACIONES
           ================================================================= */}
        {pestana === 'HISTORIAL' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-sky-950">
                    Comprobantes de Venta, Notas Crédito y Cotizaciones
                  </h2>
                  <p className="text-xs text-slate-500">
                    Imprime en tirilla térmica POS 72mm, descarga PDF Carta o comparte por WhatsApp y Correo
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setFiltroHistorial('TODAS')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      filtroHistorial === 'TODAS'
                        ? 'bg-sky-950 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Todos
                  </button>
                  <button
                    onClick={() => setFiltroHistorial('VENTAS')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      filtroHistorial === 'VENTAS'
                        ? 'bg-sky-600 text-white'
                        : 'bg-sky-50 text-sky-900 border border-sky-200'
                    }`}
                  >
                    Comprobantes ({ventas.length})
                  </button>
                  <button
                    onClick={() => setFiltroHistorial('NOTAS_CREDITO')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      filtroHistorial === 'NOTAS_CREDITO'
                        ? 'bg-rose-600 text-white'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                  >
                    Notas Crédito ({notasCredito.length})
                  </button>
                  <button
                    onClick={() => setFiltroHistorial('COTIZACIONES')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      filtroHistorial === 'COTIZACIONES'
                        ? 'bg-orange-600 text-white'
                        : 'bg-orange-50 text-orange-900 border border-orange-200'
                    }`}
                  >
                    Cotizaciones ({cotizaciones.length})
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busquedaHistorial}
                  onChange={(e) => setBusquedaHistorial(e.target.value)}
                  placeholder="Buscar por número, cliente, NIT o material eléctrico..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              {/* Tabla de Comprobantes */}
              {(filtroHistorial === 'TODAS' || filtroHistorial === 'VENTAS') && (
                <div className="space-y-2">
                  {ventasFiltradasHistorial.length === 0 ? (
                    <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                      Aún no hay comprobantes de venta registrados. Realiza una venta en la pestaña "Vender" para verla aquí.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-sky-950 text-white text-xs uppercase">
                          <tr>
                            <th className="py-3 px-4">No. Comprobante</th>
                            <th className="py-3 px-4">Estado</th>
                            <th className="py-3 px-4">Fecha</th>
                            <th className="py-3 px-4">Cliente</th>
                            <th className="py-3 px-4">Pago</th>
                            <th className="py-3 px-4">Total</th>
                            <th className="py-3 px-4">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {ventasFiltradasHistorial.map((v) => (
                            <tr key={v.id} className="hover:bg-sky-50/40">
                              <td className="py-3 px-4 font-extrabold font-mono text-sky-950 whitespace-nowrap">
                                <span
                                  className={
                                    v.estado === 'ANULADA_TOTAL'
                                      ? 'line-through text-slate-400'
                                      : ''
                                  }
                                >
                                  {v.numero}
                                </span>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {v.estado === 'ANULADA_TOTAL' ? (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                                    Anulado Total
                                  </span>
                                ) : v.estado === 'ANULADA_PARCIAL' ? (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                                    NC Parcial
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-50 text-teal-800">
                                    Activa
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                                {v.fecha} {v.hora}
                              </td>
                              <td className="py-3 px-4">
                                <span className="font-semibold text-slate-900 block">
                                  {v.clienteNombre}
                                </span>
                                <span className="text-xs font-mono text-slate-500">
                                  {v.clienteDocumento}
                                </span>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {v.metodoPago}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-black font-mono text-slate-900 whitespace-nowrap">
                                {formatearPesos(v.totalPagar)}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    onClick={() => imprimirTirillaPosDirecto(v, config)}
                                    className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    POS
                                  </button>
                                  <button
                                    onClick={() => descargarFacturaPdfCarta(v, config)}
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-950 hover:bg-sky-900 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5 text-sky-400" />
                                    PDF
                                  </button>
                                  <button
                                    onClick={async () => {
                                      const res = await enviarFacturaPorWhatsApp(v, config);
                                      if (res.metodo !== 'share') {
                                        mostrarAviso(
                                          `📄 PDF descargado (Comprobante_${v.numero}.pdf). Arrástralo al chat de WhatsApp o usa 📎 Documento.`
                                        );
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    WhatsApp
                                  </button>
                                  <button
                                    onClick={() => setVentaSeleccionadaModal(v)}
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    Ver / NC
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tabla de Notas Crédito */}
              {(filtroHistorial === 'NOTAS_CREDITO' ||
                (filtroHistorial === 'TODAS' && notasCredito.length > 0)) && (
                <div className="space-y-2 pt-2">
                  <h3 className="text-sm font-extrabold text-rose-900 flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-rose-600" />
                    Notas Crédito y Devoluciones ({notasCreditoFiltradasHistorial.length})
                  </h3>

                  {notasCreditoFiltradasHistorial.length === 0 ? (
                    <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                      No hay Notas Crédito registradas. Puedes emitir una abriendo cualquier comprobante en "Ver / NC".
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-rose-200 rounded-xl">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-rose-900 text-white text-xs uppercase">
                          <tr>
                            <th className="py-3 px-4">Nota Crédito</th>
                            <th className="py-3 px-4">Comprobante</th>
                            <th className="py-3 px-4">Fecha</th>
                            <th className="py-3 px-4">Cliente</th>
                            <th className="py-3 px-4">Motivo</th>
                            <th className="py-3 px-4">Total Devuelto</th>
                            <th className="py-3 px-4">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rose-100">
                          {notasCreditoFiltradasHistorial.map((nc) => (
                            <tr key={nc.id} className="hover:bg-rose-50/40">
                              <td className="py-3 px-4 font-extrabold font-mono text-rose-800">
                                {nc.numero}
                              </td>
                              <td className="py-3 px-4 font-bold font-mono text-slate-800">
                                {nc.ventaNumero}
                              </td>
                              <td className="py-3 px-4 text-xs font-mono text-slate-600">
                                {nc.fecha} {nc.hora}
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-900">
                                {nc.clienteNombre}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-700">
                                {nc.motivoDescripcion}
                              </td>
                              <td className="py-3 px-4 font-black font-mono text-rose-700">
                                -{formatearPesos(nc.totalNota)}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    onClick={() => imprimirNotaCreditoPosDirecto(nc, config)}
                                    className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    Tirilla POS
                                  </button>
                                  <button
                                    onClick={() => descargarNotaCreditoPdfCarta(nc, config)}
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-950 hover:bg-sky-900 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5 text-sky-400" />
                                    PDF Carta
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tabla de Cotizaciones */}
              {(filtroHistorial === 'COTIZACIONES' ||
                (filtroHistorial === 'TODAS' && cotizaciones.length > 0)) && (
                <div className="space-y-2 pt-2">
                  <h3 className="text-sm font-extrabold text-sky-950 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-orange-600" />
                    Cotizaciones Guardadas ({cotizacionesFiltradasHistorial.length})
                  </h3>

                  {cotizacionesFiltradasHistorial.length === 0 ? (
                    <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                      No hay cotizaciones registradas aún.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-slate-800 text-white text-xs uppercase">
                          <tr>
                            <th className="py-3 px-4">No. Cotización</th>
                            <th className="py-3 px-4">Fecha / Validez</th>
                            <th className="py-3 px-4">Cliente</th>
                            <th className="py-3 px-4">Total Cotizado</th>
                            <th className="py-3 px-4">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {cotizacionesFiltradasHistorial.map((cot) => (
                            <tr key={cot.id} className="hover:bg-slate-50">
                              <td className="py-3 px-4 font-extrabold font-mono text-sky-900">
                                {cot.numero}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-600">
                                {cot.fecha} ({cot.validezDias} días)
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-900">
                                {cot.clienteNombre}
                              </td>
                              <td className="py-3 px-4 font-black font-mono text-slate-900">
                                {formatearPesos(cot.totalPagar)}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    onClick={() => handleCargarCotizacionAlCarrito(cot)}
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <ShoppingCart className="w-3.5 h-3.5" />
                                    Pasar a Caja
                                  </button>
                                  <button
                                    onClick={() => descargarCotizacionPdf(cot, config)}
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-950 hover:bg-sky-900 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5 text-sky-400" />
                                    PDF
                                  </button>
                                  <button
                                    onClick={async () => {
                                      const res = await enviarCotizacionPorWhatsApp(cot, config);
                                      if (res.metodo !== 'share') {
                                        mostrarAviso(
                                          `📄 PDF descargado (Cotizacion_${cot.numero}.pdf). Arrástralo al chat de WhatsApp o usa 📎 Documento.`
                                        );
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    WhatsApp
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* =================================================================
            PESTAÑA 4: CAJA DIARIA Y REPORTES DE UTILIDAD
           ================================================================= */}
        {pestana === 'REPORTES' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-sky-950">
                    Arqueo de Caja Diaria y Utilidad Neta
                  </h2>
                  <p className="text-xs text-slate-500">
                    Descuenta automáticamente las devoluciones de Notas Crédito reembolsadas en efectivo
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-600">Fecha:</label>
                  <input
                    type="date"
                    value={fechaReporte}
                    onChange={(e) => setFechaReporte(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-2xl bg-sky-950 text-white">
                  <span className="text-xs text-sky-300 font-semibold">Ventas Netas del Día</span>
                  <p className="text-2xl font-black font-mono mt-1">
                    {formatearPesos(reporteDelDia.totalVendidoDia)}
                  </p>
                  <span className="text-[11px] text-sky-300">
                    {reporteDelDia.cantidadVentasDia} comprobante(s)
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200">
                  <span className="text-xs text-sky-900 font-bold">Efectivo Neto Recibido</span>
                  <p className="text-2xl font-black font-mono text-sky-950 mt-1">
                    {formatearPesos(reporteDelDia.efectivoDia)}
                  </p>
                  {reporteDelDia.reembolsosEfectivoDia > 0 && (
                    <span className="text-[11px] text-rose-700 font-bold">
                      -{formatearPesos(reporteDelDia.reembolsosEfectivoDia)} por NC
                    </span>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-600 font-bold">Transferencias / Nequi</span>
                  <p className="text-2xl font-black font-mono text-slate-900 mt-1">
                    {formatearPesos(reporteDelDia.transferenciaDia)}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-teal-50 border border-teal-200">
                  <span className="text-xs text-teal-900 font-bold">Utilidad Estimada Neta</span>
                  <p className="text-2xl font-black font-mono text-teal-800 mt-1">
                    {formatearPesos(reporteDelDia.utilidadDia)}
                  </p>
                </div>
              </div>

              {/* Control de Apertura y Cierre */}
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-sm text-sky-950 flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-sky-600" />
                    Cuadre de Efectivo en Cajón ({fechaReporte})
                  </h3>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      reporteDelDia.registroCaja?.estado === 'CERRADA'
                        ? 'bg-slate-200 text-slate-800'
                        : 'bg-teal-100 text-teal-800'
                    }`}
                  >
                    {reporteDelDia.registroCaja?.estado === 'CERRADA'
                      ? 'CAJA CERRADA'
                      : 'CAJA ABIERTA'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Base Inicial de Monedas/Billetes
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={baseCajaInput}
                      onChange={(e) => setBaseCajaInput(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white font-bold font-mono text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Efectivo Esperado en Cajón
                    </label>
                    <div className="px-3.5 py-2 rounded-xl bg-sky-100/70 border border-sky-200 font-black font-mono text-sm text-sky-950">
                      {formatearPesos(reporteDelDia.efectivoTotalEnCajon)}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Efectivo Físico Contado al Cerrar
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={efectivoContadoInput}
                      onChange={(e) => setEfectivoContadoInput(e.target.value)}
                      placeholder={String(Math.round(reporteDelDia.efectivoTotalEnCajon))}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white font-bold font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 justify-end">
                  <button
                    type="button"
                    onClick={handleAbrirCajaDia}
                    className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Guardar Apertura / Base
                  </button>
                  <button
                    type="button"
                    onClick={handleCerrarCajaDia}
                    className="px-5 py-2.5 rounded-xl bg-sky-950 hover:bg-sky-900 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Cerrar Caja del Día
                  </button>
                </div>
              </div>
            </div>

            {cajasDiarias.length > 0 && (
              <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
                <h3 className="font-extrabold text-sm text-sky-950">
                  Historial de Arqueos Guardados
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-sky-950 text-white uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Fecha</th>
                        <th className="py-2.5 px-3">Estado</th>
                        <th className="py-2.5 px-3 text-right">Base</th>
                        <th className="py-2.5 px-3 text-right">Esperado</th>
                        <th className="py-2.5 px-3 text-right">Contado</th>
                        <th className="py-2.5 px-3 text-right">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cajasDiarias.map((c) => (
                        <tr key={c.fecha}>
                          <td className="py-2 px-3 font-bold font-mono">{c.fecha}</td>
                          <td className="py-2 px-3 font-bold">{c.estado}</td>
                          <td className="py-2 px-3 text-right font-mono">
                            {formatearPesos(c.baseInicial)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold">
                            {formatearPesos(c.efectivoEsperadoEnCajon)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {c.efectivoContadoCierre !== undefined
                              ? formatearPesos(c.efectivoContadoCierre)
                              : '-'}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono font-bold ${
                              (c.diferenciaCierre || 0) < 0 ? 'text-rose-600' : 'text-teal-700'
                            }`}
                          >
                            {c.diferenciaCierre !== undefined
                              ? formatearPesos(c.diferenciaCierre)
                              : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* =================================================================
            PESTAÑA 5: CONFIGURACIÓN DEL ALMACÉN Y REINICIO DE DEMO (ADMIN)
           ================================================================= */}
        {pestana === 'CONFIG' && usuarioActual.rol === 'ADMIN' && (
          <div className="space-y-6">
            <form
              onSubmit={handleGuardarConfig}
              className="bg-white rounded-2xl p-6 shadow-xs border border-slate-200 space-y-5"
            >
              <div className="flex items-center gap-3.5 border-b border-slate-200 pb-3.5">
                <img
                  src="/logo-andes.png"
                  alt={config.nombreComercial}
                  className="w-14 h-14 rounded-xl object-cover bg-[#191e26] border border-sky-300 shadow-xs shrink-0"
                />
                <div>
                  <h2 className="text-lg font-extrabold text-sky-950">
                    Datos del Almacén Eléctrico (Personalizable para el Cliente)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Estos datos y el logo institucional aparecen en el cabezote, tirillas POS 72mm, PDFs Carta y mensajes de WhatsApp
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Nombre Comercial
                  </label>
                  <input
                    type="text"
                    value={config.nombreComercial}
                    onChange={(e) => setConfig({ ...config, nombreComercial: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Razón Social</label>
                  <input
                    type="text"
                    value={config.razonSocial}
                    onChange={(e) => setConfig({ ...config, razonSocial: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    NIT (sin dígito de verificación)
                  </label>
                  <input
                    type="text"
                    value={config.nit}
                    onChange={(e) => setConfig({ ...config, nit: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Teléfono / WhatsApp del Almacén
                  </label>
                  <input
                    type="text"
                    value={config.telefono}
                    onChange={(e) => setConfig({ ...config, telefono: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Dirección</label>
                  <input
                    type="text"
                    value={config.direccion}
                    onChange={(e) => setConfig({ ...config, direccion: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Ciudad</label>
                  <input
                    type="text"
                    value={config.ciudad}
                    onChange={(e) => setConfig({ ...config, ciudad: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Prefijo de Comprobantes
                  </label>
                  <input
                    type="text"
                    value={config.prefijoVenta}
                    onChange={(e) => setConfig({ ...config, prefijoVenta: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Correo Gmail Remitente (Opcional)
                  </label>
                  <input
                    type="text"
                    name="smtp_sender_custom"
                    autoComplete="off"
                    value={config.smtpEmail || ''}
                    onChange={(e) => setConfig({ ...config, smtpEmail: e.target.value })}
                    placeholder="almacen@gmail.com"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Clave de Aplicación Gmail (16 letras)
                  </label>
                  <input
                    type="password"
                    name="smtp_app_key_custom"
                    autoComplete="new-password"
                    value={config.smtpPasswordApp || ''}
                    onChange={(e) => setConfig({ ...config, smtpPasswordApp: e.target.value })}
                    placeholder="xxxx xxxx xxxx xxxx"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Mensaje al pie del Comprobante y Tirilla POS
                  </label>
                  <input
                    type="text"
                    value={config.mensajePieFactura}
                    onChange={(e) => setConfig({ ...config, mensajePieFactura: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-sm shadow-sm cursor-pointer"
                >
                  Guardar Datos del Almacén
                </button>
              </div>
            </form>

            {/* Tarjeta Única: Limpiar Base de Datos Completa (Protegida con Contraseña) */}
            <div className="bg-white rounded-2xl p-6 shadow-xs border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-rose-600" />
                  Limpiar Base de Datos Completa
                </h3>
                <p className="text-xs text-slate-600 max-w-2xl">
                  Deja el sistema completamente en blanco: <strong>0 productos en inventario</strong>, 0 ventas, 0 cotizaciones, 0 notas crédito y 0 movimientos. Exige confirmación con tu contraseña de Administrador.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={abrirModalLimpiarBaseDatos}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm cursor-pointer transition flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Vaciar Inventario y Base de Datos
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modal de Comprobante */}
      {ventaSeleccionadaModal && (
        <InvoiceModal
          venta={ventaSeleccionadaModal}
          config={config}
          notasCredito={notasCredito}
          onClose={() => setVentaSeleccionadaModal(null)}
          onNotaCreditoCreada={(nc) => {
            setNotasCredito((prev) => [nc, ...prev.filter((x) => x.id !== nc.id)]);
            cargarDatos();
            mostrarAviso(`Nota Crédito ${nc.numero} emitida y stock actualizado.`);
          }}
        />
      )}

      {/* Modal de Material */}
      {modalCrearProducto.abierto && (
        <QuickProductModal
          nombreInicial={modalCrearProducto.nombreInicial}
          productoEditar={modalCrearProducto.productoEditar}
          modoVentaDirecta={modalCrearProducto.modoVentaDirecta}
          onClose={() =>
            setModalCrearProducto({
              abierto: false,
              nombreInicial: '',
              modoVentaDirecta: false,
              productoEditar: null,
            })
          }
          onSave={handleGuardarProducto}
        />
      )}

      {/* Modal de Cliente */}
      {modalClienteAbierto && (
        <ClientModal onClose={() => setModalClienteAbierto(false)} onSave={handleGuardarCliente} />
      )}

      {/* Modal Cambiar Clave */}
      {modalCambiarClaveAbierto && usuarioActual && (
        <ChangePasswordModal
          usuarioActual={usuarioActual}
          authFetch={authFetch}
          onClose={() => setModalCambiarClaveAbierto(false)}
          onSuccess={(msg) => mostrarAviso(msg)}
        />
      )}

      {/* Modal Entrada de Mercancía */}
      {modalEntradaStock && (
        <div
          onClick={() => setModalEntradaStock(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/65 backdrop-blur-xs p-4 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-sky-200 overflow-hidden cursor-default"
          >
            <div className="bg-sky-950 text-white px-6 py-4 flex items-center justify-between border-b-2 border-teal-500">
              <div>
                <h3 className="font-extrabold text-base">Entrada de Mercancía a Bodega</h3>
                <p className="text-xs text-sky-200">{modalEntradaStock.producto.nombre}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalEntradaStock(null)}
                className="text-sky-300 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmarEntradaMercancia} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Cantidad que ingresa ({modalEntradaStock.producto.unidad}) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  autoFocus
                  value={modalEntradaStock.cantidad}
                  onChange={(e) =>
                    setModalEntradaStock({ ...modalEntradaStock, cantidad: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-teal-500 bg-teal-50/40 font-bold font-mono text-base"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Nuevo Costo Unit.
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={modalEntradaStock.nuevoCosto}
                    onChange={(e) =>
                      setModalEntradaStock({ ...modalEntradaStock, nuevoCosto: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Nuevo Precio Venta
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={modalEntradaStock.nuevoPrecio}
                    onChange={(e) =>
                      setModalEntradaStock({ ...modalEntradaStock, nuevoPrecio: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Referencia / Proveedor
                </label>
                <input
                  type="text"
                  value={modalEntradaStock.referencia}
                  onChange={(e) =>
                    setModalEntradaStock({ ...modalEntradaStock, referencia: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalEntradaStock(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  Registrar Entrada
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmación con Contraseña para Limpiar Base de Datos */}
      {modalLimpiarDbAbierto && (
        <div
          onClick={() => {
            if (!vaciandoDb) {
              setModalLimpiarDbAbierto(false);
              setClaveLimpiezaDb('');
              setErrorLimpiezaDb(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/70 backdrop-blur-xs p-4 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-rose-200 overflow-hidden cursor-default"
          >
            <div className="bg-rose-900 text-white px-6 py-4 flex items-center justify-between border-b-2 border-rose-500">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 text-rose-200 flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base">Confirmar Limpieza Total</h3>
                  <p className="text-xs text-rose-200">Autorización de Administrador requerida</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalLimpiarDbAbierto(false);
                  setClaveLimpiezaDb('');
                  setErrorLimpiezaDb(null);
                }}
                className="p-1.5 rounded-xl hover:bg-white/15 text-rose-200 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmarVaciarBaseDatos} className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                <p className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  Atención: Esta acción borrará todos los registros
                </p>
                <p>
                  Se eliminarán todos los productos del inventario, ventas, cotizaciones, notas crédito y cierres de caja (se conservarán únicamente los usuarios y datos del almacén).
                </p>
              </div>

              {errorLimpiezaDb && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 text-xs font-bold">
                  {errorLimpiezaDb}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Ingresa tu contraseña de Administrador ({usuarioActual.username}) *
                </label>
                <div className="relative">
                  <input
                    type={verClaveLimpieza ? 'text' : 'password'}
                    name="confirm_wipe_admin_pwd"
                    autoComplete="new-password"
                    autoFocus
                    required
                    value={claveLimpiezaDb}
                    onChange={(e) => {
                      setClaveLimpiezaDb(e.target.value);
                      if (errorLimpiezaDb) setErrorLimpiezaDb(null);
                    }}
                    placeholder="Contraseña de administrador"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => setVerClaveLimpieza((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    tabIndex={-1}
                  >
                    {verClaveLimpieza ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={vaciandoDb}
                  onClick={() => {
                    setModalLimpiarDbAbierto(false);
                    setClaveLimpiezaDb('');
                    setErrorLimpiezaDb(null);
                  }}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={vaciandoDb}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-extrabold shadow-sm cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {vaciandoDb ? 'Vaciando...' : 'Vaciar Base de Datos'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
