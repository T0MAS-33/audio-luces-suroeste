import React, { useEffect, useState } from 'react';
import { PackagePlus, Plus, X } from 'lucide-react';
import { Producto, UnidadMedida } from '../types';

interface QuickProductModalProps {
  nombreInicial?: string;
  productoEditar?: Producto | null;
  modoVentaDirecta?: boolean;
  onClose: () => void;
  onSave: (datosProducto: Partial<Producto>, cantidadVentaDirecta?: number) => Promise<void>;
}

const CATEGORIAS_ELECTRICAS_BASE = [
  'Cables y Conductores',
  'Protección y Tableros',
  'Iluminación LED',
  'Tomas e Interruptores',
  'Tubería y Canalización',
  'Accesorios y Herramienta',
];

const UNIDADES_BASE: { valor: string; label: string }[] = [
  { valor: 'UND', label: 'Unidad (UND)' },
  { valor: 'METRO', label: 'Metro (Permite decimales, ej. 15.5m)' },
  { valor: 'ROLLO', label: 'Rollo (100m)' },
  { valor: 'TRAMO', label: 'Tramo (2m / 3m)' },
  { valor: 'CAJA', label: 'Caja' },
  { valor: 'BOLSA', label: 'Bolsa' },
  { valor: 'KIT', label: 'Kit' },
  { valor: 'PAR', label: 'Par' },
];

const leerCategoriasCustom = (): string[] => {
  try {
    const raw = localStorage.getItem('electro_demo_categorias_custom');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const guardarCategoriasCustom = (lista: string[]) => {
  try {
    localStorage.setItem('electro_demo_categorias_custom', JSON.stringify(lista));
  } catch {}
};

const leerUnidadesCustom = (): { valor: string; label: string }[] => {
  try {
    const raw = localStorage.getItem('electro_demo_unidades_custom');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const guardarUnidadesCustom = (lista: { valor: string; label: string }[]) => {
  try {
    localStorage.setItem('electro_demo_unidades_custom', JSON.stringify(lista));
  } catch {}
};

const leerIvasCustom = (): number[] => {
  try {
    const raw = localStorage.getItem('electro_demo_ivas_custom');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const guardarIvasCustom = (lista: number[]) => {
  try {
    localStorage.setItem('electro_demo_ivas_custom', JSON.stringify(lista));
  } catch {}
};

export const QuickProductModal: React.FC<QuickProductModalProps> = ({
  nombreInicial = '',
  productoEditar = null,
  modoVentaDirecta = false,
  onClose,
  onSave,
}) => {
  const [codigo, setCodigo] = useState(productoEditar?.codigo || '');
  const [nombre, setNombre] = useState(productoEditar?.nombre || nombreInicial);
  const [categoria, setCategoria] = useState(
    productoEditar?.categoria || 'Cables y Conductores'
  );
  const [unidad, setUnidad] = useState<UnidadMedida>(productoEditar?.unidad || 'UND');
  const [precioCosto, setPrecioCosto] = useState<string>(
    productoEditar ? String(productoEditar.precioCosto) : ''
  );
  const [precioVenta, setPrecioVenta] = useState<string>(
    productoEditar ? String(productoEditar.precioVenta) : ''
  );
  const [ivaPorcentaje, setIvaPorcentaje] = useState<number>(
    productoEditar ? productoEditar.ivaPorcentaje : 19
  );
  const [stock, setStock] = useState<string>(
    productoEditar ? String(productoEditar.stock) : '25'
  );
  const [stockMinimo, setStockMinimo] = useState<string>(
    productoEditar ? String(productoEditar.stockMinimo) : '5'
  );
  const [ubicacion, setUbicacion] = useState(productoEditar?.ubicacion || '');
  const [cantidadParaVenderYa, setCantidadParaVenderYa] = useState<string>('1');
  const [guardando, setGuardando] = useState(false);

  const [listaCategorias, setListaCategorias] = useState<string[]>(() => {
    const custom = leerCategoriasCustom();
    const combinadas = Array.from(new Set([...CATEGORIAS_ELECTRICAS_BASE, ...custom]));
    if (productoEditar?.categoria && !combinadas.includes(productoEditar.categoria)) {
      combinadas.push(productoEditar.categoria);
    }
    return combinadas;
  });
  const [creandoNuevaCategoria, setCreandoNuevaCategoria] = useState(false);
  const [nuevaCategoriaTexto, setNuevaCategoriaTexto] = useState('');

  const [listaUnidades, setListaUnidades] = useState<{ valor: string; label: string }[]>(() => {
    const custom = leerUnidadesCustom();
    const map = new Map<string, { valor: string; label: string }>();
    UNIDADES_BASE.forEach((u) => map.set(u.valor.toUpperCase(), u));
    custom.forEach((u) => map.set(u.valor.toUpperCase(), u));
    if (productoEditar?.unidad && !map.has(productoEditar.unidad.toUpperCase())) {
      map.set(productoEditar.unidad.toUpperCase(), {
        valor: productoEditar.unidad.toUpperCase(),
        label: `${productoEditar.unidad.toUpperCase()} (Personalizada)`,
      });
    }
    return Array.from(map.values());
  });
  const [creandoNuevaUnidad, setCreandoNuevaUnidad] = useState(false);
  const [nuevaUnidadTexto, setNuevaUnidadTexto] = useState('');

  const [listaIvas, setListaIvas] = useState<number[]>(() => {
    const custom = leerIvasCustom();
    const set = new Set([19, 5, 0, ...custom]);
    if (productoEditar?.ivaPorcentaje !== undefined) {
      set.add(productoEditar.ivaPorcentaje);
    }
    return Array.from(set).sort((a, b) => b - a);
  });
  const [creandoNuevoIva, setCreandoNuevoIva] = useState(false);
  const [nuevoIvaTexto, setNuevoIvaTexto] = useState('');

  const handleConfirmarNuevaCategoria = () => {
    const limpio = nuevaCategoriaTexto.trim();
    if (!limpio) return;
    if (!listaCategorias.includes(limpio)) {
      const nuevaLista = [...listaCategorias, limpio];
      setListaCategorias(nuevaLista);
      guardarCategoriasCustom(Array.from(new Set([...leerCategoriasCustom(), limpio])));
    }
    setCategoria(limpio);
    setCreandoNuevaCategoria(false);
    setNuevaCategoriaTexto('');
  };

  const handleConfirmarNuevaUnidad = () => {
    const limpio = nuevaUnidadTexto.trim().toUpperCase();
    if (!limpio) return;
    if (!listaUnidades.find((u) => u.valor === limpio)) {
      const nuevoObj = { valor: limpio, label: `${limpio} (Personalizada)` };
      setListaUnidades([...listaUnidades, nuevoObj]);
      guardarUnidadesCustom([...leerUnidadesCustom().filter((u) => u.valor !== limpio), nuevoObj]);
    }
    setUnidad(limpio);
    setCreandoNuevaUnidad(false);
    setNuevaUnidadTexto('');
  };

  const handleConfirmarNuevoIva = () => {
    const num = parseFloat(nuevoIvaTexto);
    if (isNaN(num) || num < 0 || num > 100) return;
    if (!listaIvas.includes(num)) {
      const nuevaLista = Array.from(new Set([...listaIvas, num])).sort((a, b) => b - a);
      setListaIvas(nuevaLista);
      guardarIvasCustom(Array.from(new Set([...leerIvasCustom(), num])));
    }
    setIvaPorcentaje(num);
    setCreandoNuevoIva(false);
    setNuevoIvaTexto('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || !precioVenta) return;
    setGuardando(true);
    try {
      const cantVenta = modoVentaDirecta ? Number(cantidadParaVenderYa) || 1 : undefined;
      const stockInicialNum = Number(stock) || 0;
      const stockGuardar =
        modoVentaDirecta && stockInicialNum < (cantVenta || 1)
          ? (cantVenta || 1) + 10
          : stockInicialNum;

      let ivaFinal = ivaPorcentaje;
      if (creandoNuevoIva && nuevoIvaTexto.trim()) {
        const num = parseFloat(nuevoIvaTexto);
        if (!isNaN(num) && num >= 0 && num <= 100) {
          ivaFinal = num;
          guardarIvasCustom(Array.from(new Set([...leerIvasCustom(), num])));
        }
      }

      await onSave(
        {
          codigo: codigo.trim(),
          nombre: nombre.trim(),
          categoria: creandoNuevaCategoria && nuevaCategoriaTexto.trim() ? nuevaCategoriaTexto.trim() : categoria,
          unidad: creandoNuevaUnidad && nuevaUnidadTexto.trim() ? nuevaUnidadTexto.trim().toUpperCase() : unidad,
          precioCosto: Number(precioCosto) || Math.round((Number(precioVenta) || 0) * 0.68),
          precioVenta: Number(precioVenta) || 0,
          ivaPorcentaje: ivaFinal,
          stock: stockGuardar,
          stockMinimo: Number(stockMinimo) || 5,
          ubicacion: ubicacion.trim(),
        },
        cantVenta
      );
      onClose();
    } finally {
      setGuardando(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/65 backdrop-blur-xs p-4 cursor-pointer overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-sky-200 max-w-2xl w-full overflow-hidden cursor-default my-8"
      >
        <div className="bg-sky-950 text-white px-7 py-5 flex items-center justify-between border-b-2 border-orange-500">
          <div className="flex items-center gap-3">
            <PackagePlus className="w-6 h-6 text-sky-400 shrink-0" />
            <div>
              <h3 className="font-extrabold text-lg text-white">
                {productoEditar
                  ? 'Editar Material Eléctrico'
                  : modoVentaDirecta
                  ? 'Crear Material Rápido y Agregar al Carrito'
                  : 'Nueva Referencia Eléctrica'}
              </h3>
              <p className="text-xs text-sky-200">
                {modoVentaDirecta
                  ? 'Se guarda en catálogo y entra directo al comprobante actual'
                  : 'Completa las especificaciones del producto'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 sm:p-7 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Código / SKU (Opcional)
              </label>
              <input
                type="text"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder="Auto (Ej: ELEC-029)"
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Descripción del Material *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej: Breaker Bifásico 2x30A Riel DIN"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-600">Categoría</label>
                {!creandoNuevaCategoria && (
                  <button
                    type="button"
                    onClick={() => setCreandoNuevaCategoria(true)}
                    className="text-xs text-sky-600 hover:text-sky-700 font-bold flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Nueva
                  </button>
                )}
              </div>

              {creandoNuevaCategoria ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={nuevaCategoriaTexto}
                    onChange={(e) => setNuevaCategoriaTexto(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmarNuevaCategoria();
                      } else if (e.key === 'Escape') {
                        e.stopPropagation();
                        setCreandoNuevaCategoria(false);
                      }
                    }}
                    placeholder="Nueva categoría..."
                    className="flex-1 px-3 py-2 text-sm rounded-xl border-2 border-sky-500 bg-sky-50/40 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmarNuevaCategoria}
                    className="px-3 py-2 bg-sky-600 text-white font-bold text-xs rounded-xl cursor-pointer shrink-0"
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreandoNuevaCategoria(false);
                      setNuevaCategoriaTexto('');
                    }}
                    className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs rounded-xl cursor-pointer shrink-0"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <select
                  value={categoria}
                  onChange={(e) => {
                    if (e.target.value === '__NUEVA__') {
                      setCreandoNuevaCategoria(true);
                      setNuevaCategoriaTexto('');
                    } else {
                      setCategoria(e.target.value);
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-sky-600 cursor-pointer"
                >
                  {listaCategorias.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  <option value="__NUEVA__">+ Crear nueva categoría...</option>
                </select>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-600">Unidad de Medida</label>
                {!creandoNuevaUnidad && (
                  <button
                    type="button"
                    onClick={() => setCreandoNuevaUnidad(true)}
                    className="text-xs text-sky-600 hover:text-sky-700 font-bold flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Nueva
                  </button>
                )}
              </div>

              {creandoNuevaUnidad ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={nuevaUnidadTexto}
                    onChange={(e) => setNuevaUnidadTexto(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmarNuevaUnidad();
                      } else if (e.key === 'Escape') {
                        e.stopPropagation();
                        setCreandoNuevaUnidad(false);
                      }
                    }}
                    placeholder="Ej: CARRETE..."
                    className="flex-1 px-3 py-2 text-sm rounded-xl border-2 border-sky-500 bg-sky-50/40 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmarNuevaUnidad}
                    className="px-3 py-2 bg-sky-600 text-white font-bold text-xs rounded-xl cursor-pointer shrink-0"
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreandoNuevaUnidad(false);
                      setNuevaUnidadTexto('');
                    }}
                    className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs rounded-xl cursor-pointer shrink-0"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <select
                  value={unidad}
                  onChange={(e) => {
                    if (e.target.value === '__NUEVA__') {
                      setCreandoNuevaUnidad(true);
                      setNuevaUnidadTexto('');
                    } else {
                      setUnidad(e.target.value);
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-sky-600 cursor-pointer"
                >
                  {listaUnidades.map((u) => (
                    <option key={u.valor} value={u.valor}>
                      {u.label}
                    </option>
                  ))}
                  <option value="__NUEVA__">+ Crear nueva unidad...</option>
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Precio Venta (COP) *
              </label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={precioVenta}
                onChange={(e) => setPrecioVenta(e.target.value)}
                placeholder="Ej: 22000"
                className="w-full px-3.5 py-2.5 text-base font-bold font-mono rounded-xl border-2 border-sky-500 bg-sky-50/50 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Costo Compra
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={precioCosto}
                onChange={(e) => setPrecioCosto(e.target.value)}
                placeholder="Ej: 15000"
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 bg-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-600">IVA Incluido</label>
                {!creandoNuevoIva && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreandoNuevoIva(true);
                      setNuevoIvaTexto('');
                    }}
                    className="text-xs text-sky-600 hover:text-sky-700 font-bold flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Nuevo %
                  </button>
                )}
              </div>

              {creandoNuevoIva ? (
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max="100"
                      autoFocus
                      value={nuevoIvaTexto}
                      onChange={(e) => setNuevoIvaTexto(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmarNuevoIva();
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          setCreandoNuevoIva(false);
                        }
                      }}
                      placeholder="Ej: 8"
                      className="w-full px-3 py-2 pr-6 text-sm font-mono rounded-xl border-2 border-sky-500 bg-sky-50/40 focus:outline-none"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      %
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmarNuevoIva}
                    className="px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl cursor-pointer shrink-0"
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreandoNuevoIva(false);
                      setNuevoIvaTexto('');
                    }}
                    className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs rounded-xl cursor-pointer shrink-0"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <select
                  value={ivaPorcentaje}
                  onChange={(e) => {
                    if (e.target.value === '__OTRO__') {
                      setCreandoNuevoIva(true);
                      setNuevoIvaTexto('');
                    } else {
                      setIvaPorcentaje(Number(e.target.value));
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-sky-600 cursor-pointer"
                >
                  {listaIvas.map((tasa) => (
                    <option key={tasa} value={tasa}>
                      {tasa === 19
                        ? 'IVA 19% (General)'
                        : tasa === 5
                        ? 'IVA 5% (Especial)'
                        : tasa === 0
                        ? '0% (Exento / Excluido)'
                        : `IVA ${tasa}% (Personalizado)`}
                    </option>
                  ))}
                  <option value="__OTRO__">+ Crear nuevo % de IVA...</option>
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {modoVentaDirecta && (
              <div>
                <label className="block text-xs font-bold text-teal-700 mb-1.5">
                  Cantidad a Vender *
                </label>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  required
                  value={cantidadParaVenderYa}
                  onChange={(e) => setCantidadParaVenderYa(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base font-bold font-mono rounded-xl border border-teal-400 bg-teal-50/60 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Stock Disponible
              </label>
              <input
                type="number"
                step="any"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 bg-white"
              />
            </div>

            {!modoVentaDirecta && (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  Alerta Stock Mínimo
                </label>
                <input
                  type="number"
                  step="any"
                  value={stockMinimo}
                  onChange={(e) => setStockMinimo(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 bg-white"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Ubicación (Opcional)
              </label>
              <input
                type="text"
                value={ubicacion}
                onChange={(e) => setUbicacion(e.target.value)}
                placeholder="Ej: Carrete A1, Vitrina P2..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-100 transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-sm shadow-sm transition cursor-pointer"
            >
              {guardando
                ? 'Guardando...'
                : modoVentaDirecta
                ? 'Guardar y Agregar al Carrito'
                : 'Guardar Material'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
