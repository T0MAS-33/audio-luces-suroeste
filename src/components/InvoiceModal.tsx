import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Mail,
  MessageCircle,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { ConfiguracionEmpresa, NotaCredito, Venta } from '../types';
import {
  descargarFacturaPdfCarta,
  descargarNotaCreditoPdfCarta,
  enviarFacturaPorWhatsApp,
  formatearPesos,
  generarFacturaPdfCartaBase64,
  imprimirNotaCreditoPosDirecto,
  imprimirTirillaPosDirecto,
} from '../utils/pdfAndShare';
import { NotaCreditoModal } from './NotaCreditoModal';
import { DEMO_TOKEN_KEY } from './LoginScreen';

interface InvoiceModalProps {
  venta: Venta;
  config: ConfiguracionEmpresa;
  notasCredito?: NotaCredito[];
  onClose: () => void;
  onNotaCreditoCreada?: (nc: NotaCredito) => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  venta,
  config,
  notasCredito = [],
  onClose,
  onNotaCreditoCreada,
}) => {
  const [telefonoWa, setTelefonoWa] = useState<string>('');
  const [emailDestino, setEmailDestino] = useState<string>('');
  const [enviandoCorreo, setEnviandoCorreo] = useState(false);
  const [mensajeEstado, setMensajeEstado] = useState<string | null>(null);
  const [mostrarModalNC, setMostrarModalNC] = useState(false);
  const [notasLocalesExtra, setNotasLocalesExtra] = useState<NotaCredito[]>([]);
  const [estadoLocal, setEstadoLocal] = useState<Venta['estado']>(venta.estado);
  const [montoNcLocal, setMontoNcLocal] = useState<number>(venta.montoNotaCreditoTotal || 0);

  const estadoEfectivo = estadoLocal || venta.estado;
  const montoNcEfectivo = Math.max(montoNcLocal, venta.montoNotaCreditoTotal || 0);

  const notasDeEstaVenta = useMemo(() => {
    const combinadas = [
      ...notasLocalesExtra,
      ...notasCredito.filter((nc) => nc.ventaId === venta.id),
    ];
    const vistas = new Set<string>();
    return combinadas.filter((nc) => {
      if (vistas.has(nc.id)) return false;
      vistas.add(nc.id);
      return true;
    });
  }, [notasCredito, notasLocalesExtra, venta.id]);

  useEffect(() => {
    setTelefonoWa('');
    setEmailDestino('');
    setEstadoLocal(venta.estado);
    setMontoNcLocal(venta.montoNotaCreditoTotal || 0);
    setNotasLocalesExtra([]);
  }, [venta]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mostrarModalNC) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, mostrarModalNC]);

  const handleEnviarWhatsApp = async () => {
    if (!telefonoWa.trim()) {
      setMensajeEstado('⚠️ Ingrese un número de WhatsApp para enviar el comprobante.');
      return;
    }
    setMensajeEstado('⏳ Preparando archivo PDF y abriendo WhatsApp...');
    try {
      const res = await enviarFacturaPorWhatsApp(venta, config, telefonoWa);
      if (res.metodo === 'share') {
        setMensajeEstado('✅ Comprobante PDF compartido exitosamente.');
      } else {
        setMensajeEstado(
          '📄 Archivo PDF descargado. Se abrió WhatsApp: arrastra el archivo al chat o dale a 📎 Adjuntar > Documento para enviárselo al cliente.'
        );
      }
    } catch {
      setMensajeEstado('❌ Error al preparar el envío por WhatsApp.');
    }
  };

  const handleEnviarCorreo = async () => {
    if (!emailDestino.trim()) {
      setMensajeEstado('⚠️ Escribe un correo electrónico para enviar el comprobante.');
      return;
    }
    setEnviandoCorreo(true);
    setMensajeEstado('⏳ Generando archivo PDF oficial y preparando envío...');
    try {
      const pdfBase64 = await generarFacturaPdfCartaBase64(venta, config);
      const token = localStorage.getItem(DEMO_TOKEN_KEY);
      const res = await fetch(`/api/sales/${venta.id}/send-email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ email: emailDestino, pdfBase64 }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        setMensajeEstado(`❌ ${data.error || 'No se pudo enviar el correo'}`);
      } else {
        setMensajeEstado(`✅ ${data.mensaje}`);
      }
    } catch {
      setMensajeEstado('❌ Error de conexión al enviar correo.');
    } finally {
      setEnviandoCorreo(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/70 backdrop-blur-xs p-4 overflow-y-auto cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-sky-200 max-w-3xl w-full overflow-hidden my-8 cursor-default"
      >
        {/* Cabecera */}
        <div className="px-6 py-4 flex items-center justify-between text-white bg-gradient-to-r from-sky-950 via-sky-900 to-cyan-900 border-b-2 border-orange-500">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-7 h-7 text-sky-400 shrink-0" />
            <div>
              <h3 className="font-extrabold text-lg">
                Comprobante de Venta <span className="font-mono text-sky-300">{venta.numero}</span>
              </h3>
              <p className="text-xs text-sky-200">
                Fecha: {venta.fecha} {venta.hora} • Pago: {venta.metodoPago}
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

        {/* Cuerpo y Acciones */}
        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {(estadoEfectivo === 'ANULADA_TOTAL' ||
            estadoEfectivo === 'ANULADA_PARCIAL' ||
            notasDeEstaVenta.length > 0) && (
            <div
              className={`p-3.5 rounded-xl border text-sm space-y-2.5 ${
                estadoEfectivo === 'ANULADA_TOTAL'
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-bold">
                <span className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  {estadoEfectivo === 'ANULADA_TOTAL'
                    ? 'Comprobante Anulado: Nota Crédito aplicada por el 100%.'
                    : 'Devolución Parcial registrada sobre este comprobante.'}
                </span>
                {montoNcEfectivo > 0 && (
                  <span className="text-xs font-extrabold font-mono bg-white/80 px-2.5 py-1 rounded-md border border-current/20 shrink-0">
                    Devuelto: {formatearPesos(montoNcEfectivo)}
                  </span>
                )}
              </div>

              {notasDeEstaVenta.length > 0 && (
                <div className="pt-2 border-t border-current/15 space-y-1.5">
                  {notasDeEstaVenta.map((nc) => (
                    <div
                      key={nc.id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white/90 rounded-lg px-3 py-2 text-xs text-slate-800 border border-slate-200"
                    >
                      <div>
                        <span className="font-extrabold font-mono text-rose-700">{nc.numero}</span>
                        <span className="text-slate-500 ml-2">
                          ({nc.fecha} {nc.hora}) • Devuelto:{' '}
                          <strong className="text-slate-900 font-mono">
                            {formatearPesos(nc.totalNota)}
                          </strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => imprimirNotaCreditoPosDirecto(nc, config)}
                          className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-extrabold flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Tirilla NC
                        </button>
                        <button
                          type="button"
                          onClick={() => descargarNotaCreditoPdfCarta(nc, config)}
                          className="px-2.5 py-1 rounded-lg bg-sky-950 hover:bg-sky-900 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-sky-400" />
                          PDF NC
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {mensajeEstado && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-sm font-medium">
              {mensajeEstado}
            </div>
          )}

          {/* 3 Botones Principales: Tirilla POS Directa, PDF Carta y Nota Crédito */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              onClick={() => imprimirTirillaPosDirecto(venta, config)}
              className="flex items-center justify-center gap-2 px-3.5 py-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-extrabold text-sm shadow-xs transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Imprimir Tirilla POS
            </button>

            <button
              onClick={() => descargarFacturaPdfCarta(venta, config)}
              className="flex items-center justify-center gap-2 px-3.5 py-3 rounded-xl bg-sky-950 hover:bg-sky-900 text-white font-semibold text-sm shadow-xs transition cursor-pointer"
            >
              <Download className="w-4 h-4 text-sky-400" />
              PDF (Carta)
            </button>

            <button
              onClick={() => setMostrarModalNC(true)}
              disabled={estadoEfectivo === 'ANULADA_TOTAL'}
              className={`flex items-center justify-center gap-2 px-3.5 py-3 rounded-xl font-bold text-sm border transition cursor-pointer ${
                estadoEfectivo === 'ANULADA_TOTAL'
                  ? 'bg-rose-50 text-rose-400 border-rose-200 cursor-not-allowed opacity-75'
                  : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300 shadow-xs'
              }`}
            >
              <RotateCcw className="w-4 h-4 text-rose-600" />
              {estadoEfectivo === 'ANULADA_TOTAL' ? 'Comprobante Anulado' : 'Nota Crédito'}
            </button>
          </div>

          {/* Envío directo por WhatsApp y Correo Electrónico */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-sky-50/50 p-4 rounded-xl border border-sky-200/80">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Enviar Comprobante por WhatsApp
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={telefonoWa}
                  onChange={(e) => setTelefonoWa(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleEnviarWhatsApp();
                    }
                  }}
                  placeholder="Ej: 3005550199"
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <button
                  type="button"
                  onClick={handleEnviarWhatsApp}
                  className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm shadow-xs transition cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Enviar PDF al Correo del Cliente
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={emailDestino}
                  onChange={(e) => setEmailDestino(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleEnviarCorreo();
                    }
                  }}
                  placeholder="cliente@correo.com"
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
                <button
                  type="button"
                  onClick={handleEnviarCorreo}
                  disabled={enviandoCorreo}
                  className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm shadow-xs transition cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Mail className="w-4 h-4" />
                  {enviandoCorreo ? 'Enviando...' : 'Correo'}
                </button>
              </div>
            </div>
          </div>

          {/* Vista previa limpia del comprobante */}
          <div className="border border-slate-200 rounded-xl p-5 bg-white space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-4 gap-3">
              <div className="flex items-center gap-3.5">
                <img
                  src="/logo-andes.png"
                  alt={config.nombreComercial}
                  className="w-16 h-16 rounded-xl object-cover border border-sky-300 bg-[#191e26] shadow-xs shrink-0"
                />
                <div>
                  <h4 className="font-black text-base text-sky-950 uppercase">
                    {config.nombreComercial}
                  </h4>
                  <p className="text-xs text-slate-600">
                    NIT: {config.nit}-{config.digitoVerificacion} • {config.regimen}
                  </p>
                  <p className="text-xs text-slate-500">
                    {config.direccion} - {config.ciudad} • Tel: {config.telefono}
                  </p>
                </div>
              </div>
              <div className="text-left sm:text-right">
                <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-900">
                  COMPROBANTE DE VENTA
                </span>
                <p className="font-black font-mono text-xl text-sky-950 mt-1">{venta.numero}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-lg">
              <div>
                <span className="font-bold text-slate-600">Cliente:</span>{' '}
                <span className="text-slate-900 font-semibold">{venta.clienteNombre}</span>
              </div>
              <div>
                <span className="font-bold text-slate-600">Doc/NIT:</span>{' '}
                <span className="text-slate-900 font-mono">{venta.clienteDocumento}</span>
              </div>
              <div>
                <span className="font-bold text-slate-600">Teléfono:</span>{' '}
                <span className="text-slate-900">
                  {venta.clienteTipoDoc === 'CONSUMIDOR_FINAL' || !venta.clienteTelefono
                    ? config.telefono
                    : venta.clienteTelefono}
                </span>
              </div>
              <div>
                <span className="font-bold text-slate-600">Medio de Pago:</span>{' '}
                <span className="text-slate-900 font-semibold">{venta.metodoPago}</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-sky-950 text-white">
                    <th className="py-2 px-3 rounded-tl-lg">Material Eléctrico</th>
                    <th className="py-2 px-3 text-center">Cant.</th>
                    <th className="py-2 px-3 text-right">Precio Unit.</th>
                    <th className="py-2 px-3 text-right rounded-tr-lg">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {venta.items.map((item, idx) => (
                    <tr key={idx} className="hover:bg-sky-50/40">
                      <td className="py-2 px-3 font-medium text-slate-900">{item.nombre}</td>
                      <td className="py-2 px-3 text-center font-mono text-slate-700">
                        {item.cantidad} {item.unidad}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-700">
                        {formatearPesos(item.precioUnitario)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold font-mono text-slate-900">
                        {formatearPesos(item.totalItem)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-200">
              <div className="w-full sm:w-64 space-y-1 text-sm bg-sky-50/70 p-3.5 rounded-xl border border-sky-200">
                <div className="flex justify-between text-slate-600 text-xs">
                  <span>Subtotal Base:</span>
                  <span className="font-mono">{formatearPesos(venta.subtotalBase)}</span>
                </div>
                <div className="flex justify-between text-slate-600 text-xs">
                  <span>IVA Incluido:</span>
                  <span className="font-mono">{formatearPesos(venta.totalIva)}</span>
                </div>
                <div className="flex justify-between font-black text-base text-sky-950 pt-1 border-t border-sky-200">
                  <span>TOTAL ({venta.metodoPago}):</span>
                  <span className="font-mono text-sky-700">{formatearPesos(venta.totalPagar)}</span>
                </div>
                {venta.metodoPago === 'EFECTIVO' && venta.montoRecibido && (
                  <div className="flex justify-between text-xs text-teal-700 font-semibold font-mono pt-1">
                    <span>Recibido: {formatearPesos(venta.montoRecibido)}</span>
                    <span>Cambio: {formatearPesos(venta.cambioDevuelta || 0)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {mostrarModalNC && (
        <NotaCreditoModal
          venta={venta}
          config={config}
          notasCreditoPrevias={notasDeEstaVenta}
          onClose={() => setMostrarModalNC(false)}
          onNotaCreditoCreada={(nc) => {
            const nuevoMonto = montoNcEfectivo + nc.totalNota;
            const nuevoEstado =
              nc.tipoNota === 'ANULACION_TOTAL' || nuevoMonto >= venta.totalPagar - 0.5
                ? 'ANULADA_TOTAL'
                : 'ANULADA_PARCIAL';
            setEstadoLocal(nuevoEstado);
            setMontoNcLocal(nuevoMonto);
            setNotasLocalesExtra((prev) => [nc, ...prev]);
            onNotaCreditoCreada?.(nc);
          }}
        />
      )}
    </div>
  );
};
