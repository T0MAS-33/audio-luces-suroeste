import React, { useEffect, useMemo, useState } from 'react';
import {
  RotateCcw,
  X,
  AlertTriangle,
  CheckCircle2,
  Printer,
  Download,
  Package,
  Layers,
  ArrowRight,
  Minus,
  Plus,
} from 'lucide-react';
import {
  ConfiguracionEmpresa,
  MOTIVOS_NOTA_CREDITO,
  MotivoNotaCredito,
  NotaCredito,
  Venta,
} from '../types';
import {
  descargarNotaCreditoPdfCarta,
  formatearPesos,
  imprimirNotaCreditoPosDirecto,
} from '../utils/pdfAndShare';
import { DEMO_TOKEN_KEY } from './LoginScreen';

interface NotaCreditoModalProps {
  venta: Venta;
  config: ConfiguracionEmpresa;
  notasCreditoPrevias?: NotaCredito[];
  onClose: () => void;
  onNotaCreditoCreada: (nota: NotaCredito) => void;
}

export const NotaCreditoModal: React.FC<NotaCreditoModalProps> = ({
  venta,
  config,
  notasCreditoPrevias = [],
  onClose,
  onNotaCreditoCreada,
}) => {
  const [tipoNota, setTipoNota] = useState<'ANULACION_TOTAL' | 'DEVOLUCION_PARCIAL'>(
    'ANULACION_TOTAL'
  );
  const [motivoCodigo, setMotivoCodigo] = useState<MotivoNotaCredito>('2');
  const [observaciones, setObservaciones] = useState('');
  const [destinoReembolso, setDestinoReembolso] = useState<
    'EFECTIVO_CAJA' | 'SALDO_A_FAVOR' | 'ANULAR_CREDITO'
  >('EFECTIVO_CAJA');

  const yaDevueltoMap = useMemo(() => {
    const mapa: Record<string, number> = {};
    for (const nc of notasCreditoPrevias) {
      if (nc.ventaId === venta.id) {
        for (const it of nc.items) {
          mapa[it.productoId] = (mapa[it.productoId] || 0) + (Number(it.cantidadDevuelta) || 0);
        }
      }
    }
    return mapa;
  }, [notasCreditoPrevias, venta.id]);

  const [cantidadesDevueltas, setCantidadesDevueltas] = useState<Record<string, number>>(() => {
    const inicial: Record<string, number> = {};
    for (const item of venta.items) {
      const disp = Math.max(
        0,
        Number((item.cantidad - (yaDevueltoMap[item.productoId] || 0)).toFixed(2))
      );
      inicial[item.productoId] = disp;
    }
    return inicial;
  });

  const [confirmandoEmision, setConfirmandoEmision] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notaCreada, setNotaCreada] = useState<NotaCredito | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  const handleCambiarTipo = (nuevoTipo: 'ANULACION_TOTAL' | 'DEVOLUCION_PARCIAL') => {
    setTipoNota(nuevoTipo);
    setConfirmandoEmision(false);
    setErrorMsg(null);
    if (nuevoTipo === 'ANULACION_TOTAL') {
      setMotivoCodigo('2');
      const restablecidas: Record<string, number> = {};
      for (const item of venta.items) {
        restablecidas[item.productoId] = Math.max(
          0,
          Number((item.cantidad - (yaDevueltoMap[item.productoId] || 0)).toFixed(2))
        );
      }
      setCantidadesDevueltas(restablecidas);
    } else {
      setMotivoCodigo('1');
    }
  };

  const handleCantidadChange = (productoId: string, valorNum: number, max: number) => {
    const saneado = isNaN(valorNum) ? 0 : Math.max(0, Math.min(Number(valorNum.toFixed(2)), max));
    setConfirmandoEmision(false);
    setCantidadesDevueltas((prev) => ({
      ...prev,
      [productoId]: saneado,
    }));
  };

  let totalDevolver = 0;
  let itemsDevueltosCount = 0;

  for (const item of venta.items) {
    const disp = Math.max(
      0,
      Number((item.cantidad - (yaDevueltoMap[item.productoId] || 0)).toFixed(2))
    );
    const cant =
      tipoNota === 'ANULACION_TOTAL'
        ? disp
        : Math.min(disp, cantidadesDevueltas[item.productoId] ?? 0);
    if (cant > 0 && item.cantidad > 0) {
      totalDevolver += (item.totalItem / item.cantidad) * cant;
      itemsDevueltosCount = Number((itemsDevueltosCount + cant).toFixed(2));
    }
  }

  const handleEmitirNota = async () => {
    if (totalDevolver <= 0) {
      setErrorMsg('Selecciona al menos una unidad o metraje mayor a cero para devolver.');
      return;
    }

    if (!confirmandoEmision) {
      setConfirmandoEmision(true);
      setErrorMsg(null);
      return;
    }

    setProcesando(true);
    setErrorMsg(null);

    try {
      const itemsPayload = venta.items.map((it) => {
        const disp = Math.max(
          0,
          Number((it.cantidad - (yaDevueltoMap[it.productoId] || 0)).toFixed(2))
        );
        return {
          productoId: it.productoId,
          cantidadDevuelta:
            tipoNota === 'ANULACION_TOTAL'
              ? disp
              : Math.min(disp, cantidadesDevueltas[it.productoId] ?? 0),
        };
      });

      const token = localStorage.getItem(DEMO_TOKEN_KEY);
      const res = await fetch('/api/credit-notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ventaId: venta.id,
          tipoNota,
          motivoCodigo,
          motivoDescripcion: MOTIVOS_NOTA_CREDITO[motivoCodigo],
          observaciones,
          destinoReembolso,
          items: itemsPayload,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Error ${res.status} al emitir la Nota Crédito`);
      }

      setNotaCreada(data.notaCredito);
      onNotaCreditoCreada(data.notaCredito);
    } catch (err: any) {
      setErrorMsg(err.message || 'No se pudo emitir la Nota Crédito.');
      setConfirmandoEmision(false);
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-sky-950/75 backdrop-blur-xs cursor-pointer"
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-sky-200 overflow-hidden flex flex-col max-h-[92vh] cursor-default"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 bg-sky-950 text-white shrink-0 border-b-2 border-rose-500">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">
                {notaCreada ? `Nota Crédito ${notaCreada.numero} Emitida` : 'Emitir Nota Crédito'}
              </h2>
              <p className="text-xs text-sky-200">
                Aplica sobre Comprobante:{' '}
                <span className="font-bold font-mono text-orange-300">{venta.numero}</span> •{' '}
                {venta.clienteNombre}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-sky-300 hover:text-white rounded-lg hover:bg-sky-900 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {notaCreada ? (
          <div className="p-6 sm:p-8 text-center space-y-5 overflow-y-auto">
            <div className="w-16 h-16 mx-auto rounded-full bg-teal-100 text-teal-600 flex items-center justify-center">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div className="space-y-1">
              <h3 className="text-2xl font-black text-slate-900">
                ¡Nota Crédito {notaCreada.numero} Generada!
              </h3>
              <p className="text-sm text-slate-600">
                Se ajustó el comprobante <span className="font-bold">{venta.numero}</span> y el material devuelto reingresó al stock.
              </p>
            </div>

            <div className="p-4 bg-sky-50/70 rounded-xl border border-sky-200 max-w-md mx-auto text-left text-sm space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Valor Devuelto:</span>
                <span className="font-black font-mono text-rose-600">
                  {formatearPesos(notaCreada.totalNota)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Destino Reembolso:</span>
                <span className="font-semibold text-slate-800">
                  {notaCreada.destinoReembolso === 'EFECTIVO_CAJA'
                    ? 'Efectivo Devuelto en Caja'
                    : notaCreada.destinoReembolso === 'SALDO_A_FAVOR'
                    ? 'Saldo a Favor del Cliente'
                    : 'Anulación de Cuenta'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 shrink-0">Motivo:</span>
                <span className="font-semibold text-slate-800 text-right">
                  {notaCreada.motivoDescripcion}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={() => imprimirNotaCreditoPosDirecto(notaCreada, config)}
                className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-extrabold text-sm shadow-md transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Imprimir Tirilla POS
              </button>

              <button
                type="button"
                onClick={() => descargarNotaCreditoPdfCarta(notaCreada, config)}
                className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-sky-950 hover:bg-sky-900 text-white font-semibold text-sm shadow-md transition cursor-pointer"
              >
                <Download className="w-4 h-4 text-sky-400" />
                PDF (Carta)
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm border border-slate-300 transition cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2 font-medium">
                <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => handleCambiarTipo('ANULACION_TOTAL')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                  tipoNota === 'ANULACION_TOTAL'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Anulación Total
              </button>

              <button
                type="button"
                onClick={() => handleCambiarTipo('DEVOLUCION_PARCIAL')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                  tipoNota === 'DEVOLUCION_PARCIAL'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                Devolución Parcial de Material
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-sky-50/70 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-sky-600" />
                  Materiales del Comprobante
                </span>
                <span>Cantidad a devolver</span>
              </div>

              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {venta.items.map((item) => {
                  const yaDev = yaDevueltoMap[item.productoId] || 0;
                  const disponible = Math.max(0, Number((item.cantidad - yaDev).toFixed(2)));
                  const cantDevuelta =
                    tipoNota === 'ANULACION_TOTAL'
                      ? disponible
                      : Math.min(disponible, cantidadesDevueltas[item.productoId] ?? 0);
                  const valorDevuelto =
                    item.cantidad > 0 ? (item.totalItem / item.cantidad) * cantDevuelta : 0;

                  return (
                    <div
                      key={item.productoId}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.nombre}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.cantidad} {item.unidad} vendidos • Unitario:{' '}
                          <span className="font-mono">{formatearPesos(item.precioUnitario)}</span>
                          {yaDev > 0 && (
                            <span className="ml-1.5 text-orange-700 font-bold">
                              (Ya devueltos: {yaDev} • Disp: {disponible})
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center justify-end gap-3 shrink-0">
                        {tipoNota === 'ANULACION_TOTAL' ? (
                          <div className="text-right">
                            <span className="inline-block px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 font-bold font-mono text-xs border border-rose-200">
                              {disponible} {item.unidad}
                            </span>
                            <p className="text-xs font-bold font-mono text-slate-800 mt-0.5">
                              -{formatearPesos(valorDevuelto)}
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleCantidadChange(item.productoId, cantDevuelta - 1, disponible)
                              }
                              disabled={cantDevuelta <= 0}
                              className="w-7 h-7 rounded-lg border border-slate-300 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={disponible}
                              step={item.unidad === 'METRO' ? '0.5' : '1'}
                              value={cantDevuelta}
                              onChange={(e) =>
                                handleCantidadChange(
                                  item.productoId,
                                  Number(e.target.value),
                                  disponible
                                )
                              }
                              className="w-16 px-2 py-1 text-center font-bold font-mono text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-rose-500"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleCantidadChange(item.productoId, cantDevuelta + 1, disponible)
                              }
                              disabled={cantDevuelta >= disponible}
                              className="w-7 h-7 rounded-lg border border-slate-300 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs text-slate-500 w-11">{item.unidad}</span>
                            <span className="text-xs font-bold font-mono text-rose-700 w-20 text-right">
                              -{formatearPesos(valorDevuelto)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Motivo de la Devolución / Nota Crédito
                </label>
                <select
                  value={motivoCodigo}
                  onChange={(e) => setMotivoCodigo(e.target.value as MotivoNotaCredito)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  {Object.entries(MOTIVOS_NOTA_CREDITO).map(([key, desc]) => (
                    <option key={key} value={key}>
                      {key}. {desc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Destino del Dinero
                </label>
                <select
                  value={destinoReembolso}
                  onChange={(e) => setDestinoReembolso(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <option value="EFECTIVO_CAJA">Efectivo devuelto de Caja (Resta en arqueo)</option>
                  <option value="SALDO_A_FAVOR">Saldo a favor del cliente</option>
                  <option value="ANULAR_CREDITO">Anular cuenta pendiente</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Observación <span className="font-normal text-slate-400">(Opcional)</span>
              </label>
              <input
                type="text"
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Ej: Devolución de metraje sobrante o cambio de referencia"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="p-4 bg-rose-50/80 rounded-xl border border-rose-200 flex items-center justify-between">
              <div>
                <span className="text-xs font-extrabold text-rose-900 block">
                  Total a Devolver / Acreditar
                </span>
                <span className="text-xs text-rose-700">
                  {tipoNota === 'ANULACION_TOTAL'
                    ? 'Anula el saldo disponible y reingresa el material al stock'
                    : `Reingresa ${itemsDevueltosCount} unidades/metros al stock`}
                </span>
              </div>
              <div className="text-right">
                <span className="text-2xl font-black font-mono text-rose-700 block">
                  {formatearPesos(totalDevolver)}
                </span>
              </div>
            </div>

            {confirmandoEmision && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold">
                ¿Confirmas emitir la Nota Crédito por{' '}
                <strong>{formatearPesos(totalDevolver)}</strong> y reingresar el material al
                inventario?
              </div>
            )}

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (confirmandoEmision) setConfirmandoEmision(false);
                  else onClose();
                }}
                disabled={procesando}
                className="px-4 py-2.5 rounded-xl text-slate-600 hover:text-slate-800 text-sm font-semibold hover:bg-slate-100 transition cursor-pointer"
              >
                {confirmandoEmision ? 'Atrás' : 'Cancelar'}
              </button>

              <button
                type="button"
                onClick={handleEmitirNota}
                disabled={procesando || totalDevolver <= 0}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl disabled:opacity-50 text-white font-extrabold text-sm shadow-md transition cursor-pointer ${
                  confirmandoEmision
                    ? 'bg-teal-600 hover:bg-teal-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {procesando ? (
                  <span>Emitiendo...</span>
                ) : confirmandoEmision ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Sí, Confirmar y Emitir</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4" />
                    <span>Emitir Nota Crédito</span>
                    <ArrowRight className="w-4 h-4 ml-0.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
